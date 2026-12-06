from dataclasses import dataclass, field
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime

import requests


def retry_after_seconds(value: str) -> float:
    if not value:
        return 0
    try:
        if value.isdecimal():
            return float(int(value))
        return max(0, (parsedate_to_datetime(value).astimezone(UTC) - datetime.now(UTC)).total_seconds())
    except (TypeError, ValueError, OverflowError):
        return 0


@dataclass
class SourceResult:
    jobs: list[dict] = field(default_factory=list)
    issue: str | None = None
    retry_after: float = 0
    http_status: int | None = None
    pending_contracts: int = 0

    def record_failure(self, error: requests.RequestException, *, contract_detail: bool = False) -> None:
        response = error.response
        code = response.status_code if response is not None else None
        blocked = code in {403, 429}
        if blocked or self.http_status is None:
            self.http_status = code
        if not contract_detail or not self.issue:
            if contract_detail:
                self.issue = "contracts"
            elif isinstance(error, requests.Timeout):
                self.issue = "timeout"
            else:
                self.issue = "access" if blocked else "unavailable"

        if blocked:
            self.retry_after = max(60, retry_after_seconds(response.headers.get("Retry-After", "")))
