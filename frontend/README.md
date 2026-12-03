# Interfaz de Compliance Culture Intelligence

Prototipo estático y navegable para revisar la experiencia mientras se cierran las decisiones de producto. Incluye resumen, Pulse de prueba, resultados ficticios, fuentes de contexto y asistente pendiente de documentos y servicio.

Abre `index.html` en un navegador o, desde la raíz del repositorio:

```bash
python -m http.server 8000 --directory frontend
```

Después abre `http://localhost:8000/#pulse` o `http://localhost:8000/#resultados`. La interfaz no requiere dependencias adicionales ni servicios externos. Solo los enlaces explícitos de fuentes y marca abren otras páginas.

## Recorridos disponibles

- **Pulse:** área ficticia, tres bloques de cuatro preguntas, revisión, pregunta abierta opcional y confirmación de prueba. «Cargar un ejemplo» permite revisar el último paso rápidamente. Se conservan las respuestas al retroceder o cambiar de vista; finalizar o recargar las borra.
- **Resultados:** fixture determinista de 43 respuestas y 60 personas ficticias en cuatro áreas. Operaciones y Comercial tienen resultados; Dirección y Servicios se ocultan por supresión directa y complementaria. El selector de escenario permite revisar la ausencia de resultados.
- **Fuentes:** información de procedencia separada del Pulse. No se cargan microdatos ni archivos del usuario.
- **Asistente:** muestra los documentos y el servicio pendientes; su formulario permanece desactivado.

Las respuestas que se introducen no alimentan el fixture del panel, no se envían a ningún servicio y no se guardan en URL, cookies, localStorage ni sessionStorage. La maqueta no recoge empleados reales ni acredita el anonimato de una infraestructura futura. Su servidor estático puede registrar accesos; antes del piloto se deben verificar las garantías de todos los componentes.

## Decisiones provisionales

Preguntas: borrador propio de Ethical Strategists en [Información para Gabriela](https://app.notion.com/p/c9233f70b27d82f387ce81d6b12fb751), versión `client-draft-2026-12-03`, inspiradas en Kaptein. No se presentan como su escala validada.

Para revisar la presentación se usa 4–5 favorable, «No lo sé» fuera de la base favorable y mostrado aparte, y media de porcentajes por pregunta dentro de cada dimensión. Participación usa respuestas recibidas sobre plantilla ficticia. Estos criterios esperan confirmación del cliente. El clasificador de temas sigue pendiente y no se simulan predicciones.

La supresión del frontend solo demuestra el comportamiento con datos ficticios. El servicio real deberá filtrar los datos antes de enviarlos al navegador y controlar también cruces y deducciones por diferencia.

## Referencias de diseño

Blueprint de Ethical Strategists v0.2, aportado por la usuaria. `tokens.css` centraliza la paleta semántica y las variables compartidas. El PNG original se conserva sin alterar sus bytes en `assets/logos/wordmark-positive.png`; `assets/manifest.json` registra origen, dimensiones y hash. No se incorporan retratos, fuentes binarias ni sustituciones de Dot.

Montserrat y EB Garamond declaran fallbacks locales; no se usan fuentes remotas. Siguen pendientes los archivos autorizados de tipografía y el arte final de marca. La revisión de interfaz no acredita accesibilidad completa ni resultados analíticos reales.

## Comprobaciones

```bash
node --check frontend/app.js
node --check frontend/pulse.js
node --check frontend/pulse-ui.js
npm run test:frontend
OPENSPEC_TELEMETRY=0 npm run check
uv sync --locked
uv run pytest
```

Las pruebas con Node verifican navegación, contrato del borrador, reglas de cálculo del ejemplo y supresión. El harness opcional `tools/frontend-dom-qa.cjs` ejecuta el recorrido completo en un DOM simulado con jsdom 27.0.1, instalado fuera de las dependencias de la aplicación:

```bash
npm install --prefix /tmp/cci-dom-qa --no-save --ignore-scripts jsdom@27.0.1
CCI_QA_MODULES=/tmp/cci-dom-qa/node_modules node tools/frontend-dom-qa.cjs
```

El DOM simulado no ejecuta un motor de renderizado. La evidencia y los pendientes visuales se registran en [QA.md](QA.md).
