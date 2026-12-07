# JobMatch

JobMatch reúne ofertas de LinkedIn y Computrabajo Perú para estudiantes y recién egresados. Permite buscar, filtrar, comparar y adaptar un CV a la vacante cuyo enlace copia y pega el estudiante. El frontend usa React y Vite. FastAPI coordina la búsqueda y la integración con Gemini.

## Instalación en Windows 10 u 11

1. Instala Python 3.11. El instalador de Python debe habilitar el lanzador `py` o la opción **Add python.exe to PATH**. [Descargar Python 3.11.9](https://www.python.org/downloads/release/python-3119/)
2. Instala Node.js para Windows x64 o ARM64 con el componente npm. JobMatch requiere Node.js 20.19 o posterior dentro de la serie 20, o Node.js 22.12 o posterior, y npm 7 o posterior. [Descargar Node.js](https://nodejs.org/en/download/)
3. Descarga la rama `mejoras-entrega` como ZIP y extrae todos los archivos, o abre una copia existente del repositorio en esa rama. [Ver la rama mejoras-entrega](https://github.com/dumas-eg/JobScraper/tree/mejoras-entrega)
4. En la carpeta extraída, haz doble clic en **install.bat**. El instalador prepara las dependencias del proyecto y ofrece abrir `backend/.env` en el Bloc de notas. Elige **S** para configurar Gemini o **N** para continuar sin el asistente de CV.
5. Cuando termine la instalación, haz doble clic en **start.bat**. Abre [JobMatch en el navegador](http://127.0.0.1:5173/).

Puedes volver a ejecutar `install.bat` para reinstalar las dependencias. Conserva `backend/.env` y reutiliza un entorno virtual compatible. `start.bat` abre dos terminales. Usa `Ctrl+C` en cada una para detener los servicios. [Consultar el estado del backend](http://127.0.0.1:8000/health)

También puedes arrancar ambos servicios manualmente desde dos terminales en la raíz del repositorio.

```powershell
# Terminal 1
.\backend\.venv\Scripts\python.exe -m uvicorn backend.api.main:app --host 127.0.0.1 --port 8000

# Terminal 2
npm.cmd --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

El frontend utiliza `/api` en el mismo origen. Vite reenvía estas solicitudes a FastAPI en el puerto 8000. La búsqueda, la comparación, el registro local y las descargas SQL/Excel funcionan sin configurar Gemini ni PostgreSQL. El perfil se guarda en el navegador. El inicio de sesión es local al navegador y está diseñado para la demostración académica.

## Asistente de CV y Gemini

1. Abre `backend/.env` en el Bloc de notas y rellena `GEMINI_API_KEY`. `install.bat` crea el archivo cuando hace falta. Si instalaste las dependencias manualmente, puedes crearlo desde PowerShell conservando cualquier archivo existente.

   ```powershell
   if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
   notepad.exe backend\.env
   ```

2. Si antes usabas `VITE_GEMINI_API_KEY`, elimina la variable del entorno de Vite (por ejemplo, `frontend/.env` o `frontend/.env.local`) y coloca su valor exclusivamente en `GEMINI_API_KEY` de `backend/.env`. Si ya compilaste o distribuiste un frontend con esa clave, revócala y genera una nueva en Google AI Studio.
3. Con `GEMINI_CV_MODEL` vacío, la adaptación del CV prefiere `gemini-3.5-flash-lite` cuando está en el catálogo y usa otro Flash estable si hace falta. Con `GEMINI_CHAT_MODEL` vacío, el backend selecciona un Flash estable del catálogo para la conversación. Si defines un modelo explícito, el backend comprueba que figure en el catálogo y admita `generateContent`. En Gemini 3 Flash el asistente solicita un nivel de razonamiento bajo para dejar margen al texto del CV. El presupuesto de salida se ajusta al máximo declarado por el modelo. Si Gemini rechaza las opciones de formato o razonamiento, el segundo intento usa una configuración más simple.
4. Reinicia FastAPI y Vite después de migrar la configuración. Durante la conversación, Gemini recibe los datos y mensajes pertinentes. Para analizar la vacante usa los hechos confirmados, independientemente del CV editado. La clave se usa en el servidor y los archivos locales de entorno se excluyen de Git.

En **Mi perfil** puedes guardar un teléfono, un enlace de LinkedIn y una descripción en **Acerca de mí**. En el asistente, revisa los datos y escribe **CONFIRMO** o pulsa **Confirmar**. Copia un enlace directo de Computrabajo o LinkedIn desde Empleos y pégalo en el chat. JobMatch reutiliza la oferta de la caché cuando está disponible. Si el portal no aporta información suficiente, pega la descripción o los requisitos en un mensaje de hasta 40 000 caracteres.

Tras recibir la oferta, puedes contar qué hiciste en un proyecto relacionado o escribir **GENERAR CV**. Si la respuesta de Gemini no aporta suficiente personalización, JobMatch mantiene un borrador básico editable y ofrece regenerarlo. **Editar borrador** permite cambiar el documento sin alterar los datos de Mi perfil. En **Descargar PDF**, elige **Guardar como PDF**, selecciona A4 y desactiva los encabezados y pies de página del navegador si aparecen.

Al minimizar puedes volver con el botón flotante. La conversación y el borrador se conservan durante la navegación en la misma pestaña. Cerrar sesión, recargar la página o reiniciar el chat borra la conversación. Si Gemini devuelve un fallo temporal, puedes reintentar el último mensaje. El backend admite hasta dos peticiones de generación por turno y respeta la pausa indicada por el proveedor ante un límite de uso.

### Probar Gemini con datos ficticios

Desde la raíz del repositorio en PowerShell, con `GEMINI_API_KEY` ya configurada en `backend/.env`:

```powershell
.\backend\.venv\Scripts\python.exe -m backend.cv_smoke --model gemini-3.5-flash-lite
```

Puedes omitir `--model` para usar la configuración habitual del backend. La prueba envía el mismo perfil ficticio a dos vacantes, una de desarrollo Full Stack y otra de análisis de datos. Comprueba el proyecto priorizado, las habilidades esperadas y las diferencias en **Acerca de mí**. Funciona sin iniciar la aplicación ni consultar portales. Puede consumir cuota de Gemini. Los diagnósticos muestran el modelo, `finishReason`, el uso de tokens y el motivo de validación de cada intento. La clave y los datos personales quedan fuera de los diagnósticos.

Para probar el recorrido completo, inicia JobMatch con `start.bat`. Crea un perfil de prueba con React, Java, SQL, Power BI y Excel y agrega los proyectos «Plataforma de reservas de aulas» y «Dashboard empresarial». Guarda una descripción en **Acerca de mí**. En la misma conversación, pega una vacante Full Stack y luego una de análisis de datos. Comprueba que cambien el énfasis de la presentación, el proyecto principal y el orden de las habilidades. Revisa el PDF de las dos adaptaciones.

## PostgreSQL opcional

Solo se necesita para **Guardar en PostgreSQL** en `/dashboard` y para consultar `GET /api/jobs/saved`. Las descargas SQL y Excel de `/dashboard` se generan localmente con las ofertas filtradas.

1. Crea una base de datos y un usuario con permisos para crear y escribir la tabla de ofertas.
2. Instala el controlador opcional.

   ```powershell
   .\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements-postgres.txt
   ```

3. Configura `DATABASE_URL` en `backend/.env` según el formato del ejemplo y reinicia FastAPI. Si la contraseña contiene caracteres reservados de una URL, codifícalos en la cadena de conexión.

## Pruebas y comportamiento de búsqueda

```powershell
.\backend\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run lint
```

Las pruebas automatizadas de FastAPI usan respuestas controladas y no requieren una clave ni una base de datos externa. Para validar Gemini con tu configuración, confirma los datos del perfil, pega el enlace de una vacante, aporta sus requisitos, edita el CV y guárdalo como PDF.

La búsqueda consulta los dos portales en paralelo. Reutiliza la conexión de cada portal y verifica el tipo de contrato de Computrabajo en la ficha de cada oferta. Los tipos ya confirmados se reutilizan durante diez minutos. El filtro de contrato incluye las ofertas con un tipo confirmado y la búsqueda puede tardar más cuando hay muchas fichas por consultar. Las fuentes que completan la búsqueda se reutilizan durante cinco minutos. Si una fuente limita las consultas o falla, se muestran las ofertas disponibles y se indica qué información falta. Vuelve a consultar después de la pausa indicada por el portal o espera al menos un minuto si no da un plazo. La latencia depende de los portales y de cuántas ofertas requieran una consulta de detalle.


En el Explorador, **Buscar** orienta las consultas generales con un término de la facultad o carrera. Por ejemplo, «Prácticas» con Ingeniería de Sistemas se consulta como «practicas sistemas». Cuando solo se selecciona **Prácticas**, un puesto específico como «Desarrollo de software» se consulta como «practicas desarrollo de software». Los términos orientan los resultados porque los listados consultados no ofrecen filtros académicos fiables. El filtro de Computrabajo «Beca/Prácticas» corresponde a la jornada. Una ficha puede publicar un convenio de prácticas con jornada completa o parcial, por lo que el Explorador verifica el convenio directamente. Para un puesto específico se conserva el término elegido y la afinidad académica se comprueba con el título y los requisitos disponibles.

Puedes marcar varios contratos y ver ofertas con cualquiera de los tipos. En ese caso la consulta inicial mantiene el alcance general del puesto. El cambio del filtro se aplica de inmediato sobre las ofertas cargadas. Pulsa **Buscar** para recuperar ofertas con la selección actual. La caché guarda los resultados por consulta efectiva, localidad y páginas. El perfil se utiliza al calcular el puntaje de cada respuesta.
