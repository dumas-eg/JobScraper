"""Transporte de Gemini y política acotada de recuperación de fallos."""

import asyncio
import logging
import os
import re
from math import ceil
from time import monotonic

import httpx

from backend.scraper import retry_after_seconds

API_URL = "https://generativelanguage.googleapis.com/v1beta"
PREFERRED_CV_MODEL = "gemini-3.5-flash-lite"
logger = logging.getLogger("uvicorn.error")
STABLE_FLASH = re.compile(r"^gemini-(\d+(?:\.\d+)?)-flash(-lite)?$")
MODEL_ID = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9.-]{0,99}$")
RETRY_PAUSE = 0.8

BLOCKED = {"SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "RECITATION",
           "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT", "IMAGE_RECITATION", "ESCALATION"}
FINISH_REASONS = BLOCKED | {"STOP", "MAX_TOKENS", "FINISH_REASON_UNSPECIFIED", "OTHER", "LANGUAGE",
                            "MALFORMED_RESPONSE", "MALFORMED_FUNCTION_CALL", "UNEXPECTED_TOOL_CALL",
                            "TOO_MANY_TOOL_CALLS", "MISSING_THOUGHT_SIGNATURE", "NO_IMAGE", "IMAGE_OTHER"}

ERROR_MESSAGES = {
    "auth": (503, "Gemini rechazó la credencial o los permisos. Revisa GEMINI_API_KEY y el acceso al modelo."),
    "configuration": (503, "Gemini rechazó la configuración del modelo para esta solicitud."),
    "model": (503, "El modelo de Gemini no está disponible. Revisa el modelo configurado y vuelve a intentar."),
    "connection": (502, "No se pudo conectar con Gemini. Puedes reintentar sin perder la conversación."),
    "temporary": (502, "Gemini devolvió un error temporal. Puedes reintentar sin perder la conversación."),
    "timeout": (504, "Gemini tardó demasiado. Puedes reintentar el mensaje sin perder la conversación."),
    "incomplete": (502, "Gemini devolvió una respuesta incompleta o inválida. Puedes reintentar el mensaje."),
    "blocked": (422, "Gemini no pudo procesar el contenido. Prueba reformulando el mensaje."),
}


def safe_finish(value: object) -> str:
    if not isinstance(value, str) or not value:
        return "none"
    return value if value in FINISH_REASONS else "unrecognized"


def response_metrics(data: object) -> dict:
    body = data if isinstance(data, dict) else {}
    candidates = body.get("candidates")
    first = candidates[0] if isinstance(candidates, list) and candidates and isinstance(candidates[0], dict) else {}
    usage = body.get("usageMetadata")
    usage = usage if isinstance(usage, dict) else {}
    metrics = {"finishReason": safe_finish(first.get("finishReason"))}
    for name in ("promptTokenCount", "thoughtsTokenCount", "candidatesTokenCount", "totalTokenCount"):
        number = usage.get(name)
        metrics[name] = number if type(number) is int and 0 <= number < 10**9 else None
    return metrics


class GeminiFailure(Exception):
    def __init__(self, kind: str, *, status: int | None = None, retry_after: int = 0, reason: str = ""):
        super().__init__(kind)
        self.kind = kind
        self.status = status
        self.retry_after = retry_after
        self.reason = reason or kind

    def public_error(self):
        if self.kind == "quota":
            return 429, f"Gemini alcanzó su límite de uso. Espera al menos {self.retry_after} segundos antes de reintentar."
        return ERROR_MESSAGES.get(self.kind, ERROR_MESSAGES["configuration"])


class GeminiModels:
    def __init__(self):
        self.lock = asyncio.Lock()
        self.catalog: tuple[str, ...] = ()
        self.output_limits: dict[str, int] = {}
        self.expires = 0.0
        self.quota_until = 0.0

    def check_quota(self):
        wait = ceil(self.quota_until - monotonic())
        if wait > 0:
            raise GeminiFailure("quota", status=429, retry_after=wait)

    def response_error(self, response: httpx.Response, *, structured: bool = False) -> GeminiFailure:
        code = response.status_code
        if code == 429:
            wait = max(20, ceil(retry_after_seconds(response.headers.get("Retry-After", ""))))
            try:
                details = response.json().get("error", {}).get("details", [])
                for item in details:
                    if isinstance(item, dict) and item.get("@type") == "type.googleapis.com/google.rpc.RetryInfo":
                        duration = re.fullmatch(r"(\d{1,9}(?:\.\d{1,9})?)s", str(item.get("retryDelay") or ""))
                        if duration:
                            wait = max(wait, ceil(float(duration[1])))
            except (AttributeError, TypeError, ValueError):
                pass
            self.quota_until = max(self.quota_until, monotonic() + wait)
            return GeminiFailure("quota", status=code, retry_after=wait)
        if code in {401, 403}:
            return GeminiFailure("auth", status=code)
        if code == 404:
            return GeminiFailure("model", status=code)
        if code >= 500 or code == 408:
            return GeminiFailure("temporary", status=code)
        if code == 400:
            # El proveedor puede indicar una clave inválida con HTTP 400.
            # Solo se clasifican marcas conocidas. El cuerpo jamás se registra.
            try:
                error = response.json().get("error", {})
                reasons = {item.get("reason") for item in error.get("details", []) if isinstance(item, dict)}
                message = re.sub(r"[^a-z]", "", str(error.get("message") or "").lower())
            except (AttributeError, TypeError, ValueError):
                reasons, message = set(), ""
            if {"API_KEY_INVALID", "API_KEY_SERVICE_BLOCKED"} & reasons or "apikeynotvalid" in message:
                return GeminiFailure("auth", status=code)
            if structured and any(token in message for token in (
                "responseschema", "responsemimetype", "responseformat", "responsejsonschema",
                "thinkinglevel", "thinkingconfig", "thinkingbudget",
            )):
                return GeminiFailure("format", status=code)
        return GeminiFailure("configuration", status=code)

    async def select(self, client, headers, final: bool, stale: str = "") -> str:
        async with self.lock:
            self.check_quota()
            if monotonic() >= self.expires or stale in self.catalog:
                candidates = []
                limits = {}
                params = {"pageSize": "100"}
                async with asyncio.timeout(12):
                    for _ in range(10):
                        response = await client.get(f"{API_URL}/models", headers=headers, params=params)
                        if not response.is_success:
                            raise self.response_error(response)
                        try:
                            page = response.json()
                            for item in page.get("models", []):
                                name = item["name"].removeprefix("models/")
                                if "generateContent" not in item.get("supportedGenerationMethods", []) or not MODEL_ID.fullmatch(name):
                                    continue
                                candidates.append(name)
                                limit = item.get("outputTokenLimit")
                                if type(limit) is int and limit > 0:
                                    limits[name] = limit
                            token = page.get("nextPageToken")
                        except (AttributeError, KeyError, TypeError, ValueError) as exc:
                            raise GeminiFailure("incomplete", reason="invalid_catalog") from exc
                        if not token:
                            break
                        params["pageToken"] = token
                self.catalog = tuple(candidates)
                self.output_limits = limits
                self.expires = monotonic() + 900

        configured = self.configured_model(final)
        if configured:
            if configured in self.catalog and configured != stale:
                return configured
            raise GeminiFailure("model", reason="configured_model_unavailable")

        model = self.preferred(stale, final=final)
        if not model:
            raise GeminiFailure("model", reason="no_compatible_model")
        return model

    @staticmethod
    def configured_model(final: bool) -> str:
        setting = "GEMINI_CV_MODEL" if final else "GEMINI_CHAT_MODEL"
        return os.getenv(setting, "").strip().removeprefix("models/")

    def preferred(self, exclude: str = "", *, final: bool = False) -> str:
        if final and PREFERRED_CV_MODEL != exclude and PREFERRED_CV_MODEL in self.catalog:
            return PREFERRED_CV_MODEL
        stable = [(model, STABLE_FLASH.fullmatch(model)) for model in self.catalog if model != exclude]
        ranked = [(model, match) for model, match in stable if match]
        if not ranked:
            return ""
        return max(ranked, key=lambda entry: (
            not entry[1][2], tuple(map(int, entry[1][1].split("."))),
        ))[0]

    async def generate(self, client, api_key, payload, schema, parse, *, final, request_id):
        headers = {"x-goog-api-key": api_key}
        model = ""
        stale = ""
        structured = True
        reasoning = True
        tokens = 16384 if final else 8192
        for attempt in (1, 2):
            started = monotonic()
            metrics = response_metrics(None)
            http_status = None
            budget = None
            try:
                self.check_quota()
                if not model:
                    model = await self.select(client, headers, final, stale)
                budget = min(tokens, self.output_limits.get(model, tokens))
                config = {"maxOutputTokens": budget}
                if structured:
                    config.update(responseMimeType="application/json", responseSchema=schema)
                if reasoning and STABLE_FLASH.fullmatch(model) and model.startswith(("gemini-3-", "gemini-3.")):
                    config["thinkingConfig"] = {"thinkingLevel": "LOW"}
                timeout = httpx.Timeout(100 if final else 65, connect=8)
                response = await client.post(
                    f"{API_URL}/models/{model}:generateContent",
                    headers=headers, json={**payload, "generationConfig": config}, timeout=timeout,
                )
                http_status = response.status_code
                if not response.is_success:
                    raise self.response_error(response, structured=structured or "thinkingConfig" in config)
                try:
                    data = response.json()
                except (ValueError, RecursionError) as exc:
                    raise GeminiFailure("incomplete", reason="invalid_provider_envelope") from exc
                metrics = response_metrics(data)
                answer = parse(data)
                self.log_attempt(request_id, model, attempt, "ok", answer.reason, http_status, budget, metrics, started)
                return answer
            except (TimeoutError, httpx.TimeoutException):
                failure = GeminiFailure("timeout", reason="provider_read_timeout" if model else "catalog_timeout")
            except httpx.RequestError:
                failure = GeminiFailure("connection", reason="provider_connection" if model else "catalog_connection")
            except GeminiFailure as exc:
                failure = exc

            self.log_attempt(request_id, model, attempt, failure.kind, failure.reason,
                             http_status if http_status is not None else failure.status, budget, metrics, started)
            if attempt == 2:
                raise failure
            if failure.kind == "model" and failure.status == 404 and model and not self.configured_model(final):
                stale, model = model, ""
            elif failure.kind == "format":
                structured, reasoning = False, False
            elif failure.kind == "incomplete" and model:
                tokens = 32768 if final else 16384
                # Un límite de tokens indica que el formato no causó el corte.
                # Para las demás respuestas inválidas, el segundo intento usa el
                # JSON indicado en el prompt sin imponer el esquema al proveedor.
                structured = metrics["finishReason"] == "MAX_TOKENS"
            elif failure.kind in {"connection", "temporary", "timeout", "incomplete"}:
                if model and not self.configured_model(final):
                    model = self.preferred(model, final=final) or model
                await asyncio.sleep(RETRY_PAUSE)
            else:
                raise failure

    @staticmethod
    def log_attempt(request_id, model, attempt, outcome, reason, http_status, budget, metrics, started):
        logger.info(
            "CV %s gemini model=%s attempt=%s outcome=%s reason=%s http=%s finishReason=%s "
            "prompt_tokens=%s thoughts_tokens=%s output_tokens=%s total_tokens=%s max_output_tokens=%s elapsed_ms=%s",
            request_id, model or "catalog", attempt, outcome, reason, http_status, metrics["finishReason"],
            metrics["promptTokenCount"], metrics["thoughtsTokenCount"], metrics["candidatesTokenCount"],
            metrics["totalTokenCount"], budget, int((monotonic() - started) * 1000),
        )
