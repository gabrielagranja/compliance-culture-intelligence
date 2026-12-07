# Frontend React

Desde la raíz: `npm ci --prefix frontend/react` y `npm run dev --prefix frontend/react`.

`npm run build --prefix frontend/react` verifica TypeScript y genera dist. `npm test --prefix frontend/react` ejecuta las pruebas de la interfaz (Pulse, resultados, referencias, asistente y Dot).

Es la única interfaz del proyecto: sustituye al prototipo estático, ya retirado. Consulta docs/frontend/react-stages-1-3.md para contratos, límites de seguridad y decisiones abiertas.

Etapa 4: Resultados muestra participación, comparación con empresa y detalle por pregunta, con el vocabulario de fortalezas y oportunidades de mejora.

**Pulse v2: una sola fuente de verdad.** El recorrido y el panel leen [`shared/pulse/`](../../shared/pulse/), compartido con el backend Python (cambio OpenSpec `add-pulse-indicators`):

- `questionnaire-v2.json`: las 12 preguntas, las cuatro opciones de cada una y «No lo sé» aparte.
- `demo-areas.json`: las áreas ficticias y su plantilla.
- `demo-aggregated.json`: la salida agregada y ya protegida (reglas de `src/cci/privacy.py`: mínimo de publicación, protección por diferencia y alerta de áreas pequeñas, cuyos valores recibe la interfaz en el bloque `privacy`) que calcula el backend con respuestas simuladas. Se regenera desde la raíz con `uv run cci pulse --export shared/pulse/demo-aggregated.json`, y una prueba de Python comprueba que está sincronizada.

El navegador nunca recibe respuestas individuales ni conteos de grupos protegidos. `vite.config.ts` permite al servidor de desarrollo leer la raíz del repositorio para importar esos JSON.

**Fuentes de datos.** La vista lee [`shared/panel/`](../../shared/panel/), que genera `uv run cci export-panel`: indicadores agregados de Malasia y OSH Pulse con la ficha de cada fuente, y el resumen del modelo de factores asociados. Sin microdatos ni predicciones individuales.

## Consultoría (API)

La vista «Consultoría» (`#/consultoria`) carga la cartera y los resultados de campaña desde la API de consultoría (`uv run cci api`, puerto 8788), que Vite reenvía bajo `/api/v1` (se puede cambiar con `CCI_CONSULTANCY_API_TARGET`). La identidad se elige en un selector de demostración que no es autenticación; el servidor autoriza cada petición. El router es `wouter` con rutas hash; los enlaces antiguos (`#pulse`) siguen funcionando. Las pruebas usan `src/fixtures/campaign-results.json`.

## Consulta documental

Por defecto solo se pueden explorar ejemplos editoriales (sin red). El formulario libre permanece desactivado. Para integrar un servicio de desarrollo, servir la aplicación y la API bajo el mismo origen y compilar con VITE_DOCUMENTAL_API=enabled. Contrato propuesto: POST /api/policy-assistant, cuerpo {question:string}; salida {status:"answered",answer:string,citations:[{section:string,quote:string}]} o {status:"abstained",reason:string}. Una respuesta sin citas se descarta. El backend debe validar los pasajes literales contra el corpus, controlar alcance y acceso y evitar registrar preguntas sensibles.

**Servidor documental:** `uv run cci serve` (desde la raíz) implementa este contrato en `127.0.0.1:8787`, y `vite.config.ts` reenvía `/api` a esa dirección (se puede cambiar con `CCI_API_TARGET`). Con el servidor en marcha, arranca el frontend con `VITE_DOCUMENTAL_API=enabled` para activar el formulario. El modo por defecto del servidor es extractivo; con `--generator claude|openai|ollama` responde un modelo de lenguaje. Con modelos locales lentos, la respuesta puede superar los 15 segundos de espera del formulario.
