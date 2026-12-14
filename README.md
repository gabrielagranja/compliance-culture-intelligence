# Compliance Culture Intelligence

Prototipo académico de inteligencia artificial para el ciclo de consultoría en cultura de cumplimiento: encuestas Pulse por campañas con resultados agregados y protegidos, hallazgos con revisión humana, portal para la empresa cliente, indicadores de encuestas públicas, un modelo de factores asociados al acoso y un asistente que cita sus fuentes. Funciona solo con datos públicos y sintéticos.

**Autora:** Gabriela Granja · **Evaluación académica:** Factoría F5 · **Cliente propuesto para validación:** Ethical Strategists

## Visión del proyecto

Los profesionales de compliance necesitan comprender el entorno en el que se aplican las políticas y encontrar información que respalde sus decisiones. El proyecto propone combinar datos públicos de encuestas con consultas a documentos de ejemplo, de manera que cada resultado pueda interpretarse en su contexto y rastrearse a su fuente.

La primera versión perseguía dos resultados: un panel con indicadores agregados reproducibles y un asistente capaz de responder preguntas sobre políticas con citas a los pasajes utilizados. El 6-12-2026 Ethical Strategists amplió el MVP al ciclo completo de su consultoría, que es lo que hoy muestra la aplicación.

## Estado actual

**Fase: MVP del ciclo de consultoría.** Las capacidades del prototipo están implementadas y verificadas. Ethical Strategists amplió el MVP al ciclo completo de su consultoría con datos sintéticos. Ese ciclo está implementado y verificado: qué entrega, cómo se verificó y qué queda fuera está en el [cierre del MVP](docs/product/cierre-mvp.md), y la trazabilidad en [requisitos del MVP](docs/product/requisitos-mvp.md).

| Área | Implementado y verificado | Parcial | Previsto o pendiente |
| --- | --- | --- | --- |
| Datos públicos (ETL) | Malasia y OSH Pulse 2025 aprobadas; carga inmutable con comprobación del SHA-256 del archivo evaluado (`add-source-integrity-check`), contrato, capa validada y 38 indicadores trazables (24 de Malasia y 14 ponderados de OSH) | — | Mínimo de grupo para los indicadores públicos (H20) y texto de participación de OSH (H21) |
| Análisis exploratorio | `cci eda` para las dos fuentes | Solo el EDA de Malasia llega al panel | — |
| Modelo | Clasificador de acoso: PR-AUC 0,255 frente a una línea base de 0,075; la interfaz muestra los avisos de calibración y de muestra insuficiente (`improve-model-evaluation-reporting`) | Probabilidades no calibradas (Brier peor que la referencia) y España con muestra insuficiente: limitaciones del modelo, avisadas pero no corregidas ([evaluación](docs/model/harassment-v1-evaluacion.md)) | — |
| Pulse | Cuestionario v2, indicadores, participación y reglas de privacidad centrales (`src/cci/privacy.py`, `harden-privacy-controls`): mínimo de 5, protección por diferencia con varios grupos, por pregunta y en los recuentos de comentarios, y alerta de áreas de menos de 10; campañas por empresa y respuesta anónima a la campaña abierta | Umbral definitivo de publicación pendiente de Ethical Strategists (REQ-08c) | Cruces demográficos, pendientes de ratificar las variables (REQ-06c) |
| Asistente documental | Modo extractivo con citas verificadas y abstención; API local; 16 de 18 casos (reservados 3 de 5) | Ollama local (`qwen2.5:7b-instruct`) con verificación de afirmaciones y respaldo extractivo; Copilot en el espacio de trabajo | Evaluación de Claude y GPT, pendiente de credenciales autorizadas |
| Interfaz React | Espacio de trabajo con identidad de demostración y tres experiencias (consultora, empresa cliente y persona empleada); páginas públicas del Pulse, referencias y modelo y asistente; rediseño «Human Culture» con WCAG 2.2 AA comprobada con axe-core en Edge a 320–1440 px ([cierre del MVP](docs/product/cierre-mvp.md)) | — | Prueba con un lector de pantalla real |
| Ciclo de consultoría | Base sintética multiempresa en SQLite (Empresa 1 con tres campañas y Empresa 2 mínima) y API con identidad de demo, roles y aislamiento entre empresas probado; resultados por campaña, evolución entre campañas (gráfico y tabla) y segmentación área × variable con supresión auditada, desactivada hasta ratificar las variables; hallazgos con estadística, evidencias verificables y prioridades; revisión profesional con versiones, aprobación y publicación separadas y registro de auditoría; ideas opcionales de un LLM en BETA, verificadas y añadidas una a una por la consultora como versión sin aprobar; planes de acción; informe PDF aprobado; portal corporativo de solo lectura; campañas preparadas en borrador, con vista previa y enlace anónimo para compartir (copiar, QR o correo); Copilot contextual | — | Filtros demográficos (REQ-06c) y autenticación real de la API (H22, ADR 0005) |

Decisiones abiertas: [gobernanza](docs/governance.md#decisiones-pendientes). Arquitectura: [ADR](docs/adr/README.md).

## Experiencias de usuario

La aplicación se abre en el inicio de sesión del espacio de trabajo. Se elige una identidad ficticia de demostración (no es autenticación) y cada rol ve una experiencia distinta. Las personas empleadas no inician sesión: responden desde el enlace o el QR de su campaña. Los datos y permisos los decide el servidor, no la interfaz.

| Experiencia | Identidades de demo | Qué puede hacer |
| --- | --- | --- |
| **Consultora** (Ethical Strategists) | Alejandro, responsable (Empresas 1 y 2); una colaboradora (Empresa 1) y un colaborador (Empresa 2) | Inicio con la visión operativa de la cartera; por empresa: resumen, campañas (editor con pasos y vista previa en vivo: personalizar todos los textos de la encuesta y añadir hasta 5 preguntas propias, revisar, abrir y compartir el enlace anónimo copiándolo, con QR o en un correo; cerrar y ver las preguntas propias protegidas), análisis de cada campaña cerrada, evolución, revisión de hallazgos, planes de acción, informes y publicación, vista previa del portal y Copilot. Solo Alejandro aprueba y publica; las colaboradoras proponen |
| **Empresa cliente** | Usuario corporativo de la Empresa 1 o de la Empresa 2 | «Portal de tu empresa», de solo lectura: lo que Alejandro haya publicado (resultados, conclusiones, recomendaciones y planes) y el informe aprobado; Copilot sobre lo publicado y las políticas |
| **Persona empleada** | Ninguna: no aparece en el acceso | Pulse de 12 preguntas que responde de forma anónima a la campaña abierta de su empresa desde el enlace o el QR que comparte la consultora; no inicia sesión ni ve ningún dato de la empresa |

Fuera del espacio de trabajo siguen disponibles las páginas públicas: `#/pulse` (Pulse de práctica, rotulado como tal: no pide ninguna campaña a la API ni envía ni registra respuestas, aunque haya una campaña abierta; solo el enlace o el QR de una campaña la responde), `#/fuentes` (referencias públicas y modelo) y `#/asistente` (asistente documental).

## Alcance del MVP

- **Datos y análisis:** evaluar una encuesta pública, documentar su procedencia y condiciones de uso, validar variables y realizar un análisis exploratorio.
- **Panel:** mostrar distribuciones e indicadores agregados con fuente, población, denominador y limitaciones.
- **Asistente documental:** consultar de dos a cinco políticas de ejemplo mediante recuperación documental, con citas y abstención cuando falte evidencia.
- **Bienvenida y Pulse:** mostrar un recorrido de demostración con un perfil ficticio y preguntas diferenciadas de percepción y aprendizaje.
- **Modelo:** clasificador de factores asociados al acoso con OSH Pulse 2025, usado solo en agregado.
- **Ciclo de consultoría (ampliación del 6-12-2026):** cartera de empresas, campañas Pulse sintéticas con evolución y segmentación protegida, hallazgos con revisión humana, portal corporativo, informe aprobado y Compliance Intelligence Copilot.

El proyecto se limita a un prototipo académico con datos públicos y sintéticos; no trata datos de empleados reales. Los tres dominios de datos (públicos, sintéticos y privados de clientes) conservan su origen y no se combinan en los cálculos ([ADR 0002](docs/adr/0002-dominios-de-datos.md)). El propósito, el público, las responsabilidades y los límites están recogidos en [la gobernanza del proyecto](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/governance.md).

## Datos

| Fuente | Aportación | Estado |
| --- | --- | --- |
| [Cultura ética en pymes de Malasia](https://data.mendeley.com/datasets/xrhfp865fh/1) | 181 respuestas válidas de gerentes-propietarios y contables sobre sistemas éticos y liderazgo | Aprobada (CC BY 4.0); base de los indicadores. F2, G5 e I4 se excluyen por probable sesgo de aquiescencia |
| [OSH Pulse 2025](https://doi.org/10.4232/1.14869) | Encuesta europea sobre condiciones de trabajo y riesgos psicosociales | Aprobada (GESIS ZA9142 v2.0.0, disponibilidad 0); contexto ponderado para España y la UE-27 y datos del modelo |
| [Comunicación laboral en Rumanía](https://zenodo.org/records/23503832) | 286 respuestas sobre comunicación y ambiente laboral | No evaluada; fuera del MVP |
| Empresa 1 y Empresa 2 (sintéticas) | Campañas Pulse de demostración | Generadas con `cci pilot` desde un escenario versionado (`synthetic-pilot-data`); solo verifican la plataforma |

Las muestras públicas describen a sus poblaciones y no permiten diagnosticar la cultura de una empresa concreta.

## Hoja de ruta

| Etapa | Estado |
| --- | --- |
| 1. Base del proyecto (gobernanza, entorno, CI) | Completada |
| 2. Selección de datos | Completada (Malasia y OSH Pulse aprobadas) |
| 3. Ingesta, EDA, indicadores y modelo | Completada; mejoras de integridad y calibración especificadas |
| 4. Prototipo (Pulse, panel, asistente, interfaz React) | Completado; revisado en navegador real salvo con lector de pantalla |
| 5. MVP del ciclo de consultoría | Implementado y verificado con datos sintéticos ([cierre del MVP](docs/product/cierre-mvp.md), [tareas](openspec/changes/add-consultancy-mvp/tasks.md)) |
| 6. Evaluación y validación con el cliente y la rúbrica | Pendiente |

Microsoft Foundry y Azure son roadmap posterior al MVP ([ADR 0003](docs/adr/0003-ejecucion-incremental-sin-congelacion.md)).

## Cómo revisar el proyecto

La rama predeterminada `main` presenta esta visión general. La documentación de trabajo, las especificaciones y el entorno de comprobación se encuentran en [`dev`](https://github.com/gabrielagranja/compliance-culture-intelligence/tree/dev).

Para revisar la base técnica desde un clon con acceso al repositorio:

```bash
git switch dev
npm ci
npm run check                                  # OpenSpec en modo estricto y prueba del entorno
uv sync --locked
uv run pytest                                  # backend: ETL, modelo, Pulse, asistente y API
npm ci --prefix frontend/react
npm test --prefix frontend/react               # pruebas de la interfaz
npm run build --prefix frontend/react          # TypeScript y compilación
```

Las tres verificaciones (OpenSpec, backend y frontend) son obligatorias antes de abrir una pull request. `openspec validate` solo comprueba el formato de las especificaciones; el cumplimiento lo demuestran las pruebas.

`npm run check` necesita Node.js `22.20.0` o posterior y ejecuta la validación estricta de OpenSpec y una prueba mínima del entorno. `uv run pytest` necesita Python `3.11` o posterior y [uv](https://docs.astral.sh/uv/), e instala las dependencias fijadas en `uv.lock` antes de ejecutar las pruebas del backend con datos sintéticos. Ninguna de las tres comprobaciones requiere credenciales de IA ni descargar microdatos.

### Demo local con datos sintéticos

Para ejecutar la demo en contenedores con SQLite persistente, consulta [Demo local con Docker Compose](docs/development/docker-demo.md). Compose crea la base sintética solo si aún no existe y publica únicamente la interfaz en `127.0.0.1:8080`.

Requiere lo mismo que las verificaciones y ninguna credencial. Cada servidor va en su propia terminal:

```bash
uv sync --locked
npm ci --prefix frontend/react
uv run cci pilot                     # solo si no existe la base (ver el aviso)
uv run cci api                       # terminal 1: API de consultoría en 127.0.0.1:8788
uv run cci serve                     # terminal 2 (opcional): asistente documental en 127.0.0.1:8787
VITE_DOCUMENTAL_API=enabled npm run dev --prefix frontend/react   # terminal 3 (PowerShell: $env:VITE_DOCUMENTAL_API="enabled")
```

Abre <http://localhost:5173/> y elige una identidad. Recorrido sugerido como Alejandro: «Inicio» → «Empresas» → Empresa 1 → «Campañas Pulse» → campaña abierta («Enlace y QR»: vista previa, enlace, QR y correo) → «Análisis» de la campaña de noviembre → «Hallazgos», «Planes de acción» e «Informes» → «Portal del cliente» (vista previa). Para ver el portal como lo ve la empresa, cambia a «Usuario corporativo de la Empresa 1» en el menú de usuario.

- **Aviso: `cci pilot` borra y regenera la base** (`data/pulse_simulated/pilot/`, fuera de Git). Se pierde todo lo hecho en demos anteriores: campañas abiertas, respuestas, revisiones y publicaciones. Para conservarla, copia antes el archivo `.sqlite` o arranca la API con `--db <copia>`.
- **Base recién generada:** no tiene nada publicado, así que el portal de la empresa está vacío hasta que Alejandro publique desde «Informes» de una campaña cerrada.
- **Copilot:** por defecto responde en modo extractivo, sin modelo. Para usar el modelo local, `uv run cci api --copilot-generator ollama` con Ollama y `qwen2.5:7b-instruct` instalados.
- Más detalle de la API y del escenario en [Piloto de consultoría](#piloto-de-consultoría-datos-sintéticos).

### Limitaciones conocidas

- **Sin autenticación real.** La identidad de demostración viaja en la cabecera `X-Demo-User`; no apta para datos reales (H22, pendiente de especificar). La pestaña recuerda la identidad elegida para que recargar no devuelva al acceso; se olvida al cerrar la pestaña o la sesión y no protege nada: quien use esa pestaña actúa con esa identidad. Una pestaña abierta desde otra puede empezar con una copia (al duplicarla o con `window.open` sin `noopener`); desde entonces cada una guarda la suya, así que cerrar sesión en una no la cierra en la copia.
- **Datos sintéticos.** Las tendencias de la Empresa 1 son un escenario diseñado: demuestran la plataforma, no describen ninguna empresa.
- **Decisiones del cliente pendientes.** Filtros demográficos desactivados hasta ratificar las variables (REQ-06c); umbrales sin cambios (mínimo de 5 respuestas válidas y alerta de áreas de menos de 10) hasta decidir el definitivo (REQ-08c).
- **Campañas.** Se editan todos los textos (nombre, bienvenida, introducción, pregunta abierta, mensaje final y fecha prevista de cierre), pero no las 12 preguntas oficiales (v2), iguales en todas para que sean comparables, ni los avisos de anonimato y del canal ético. Se pueden añadir hasta 5 preguntas propias: no cuentan en indicadores, evolución ni hallazgos, sus resultados solo se ven para toda la empresa con 5 o más respuestas válidas y, de las abiertas, solo cuántas personas respondieron (sin textos). Editar las preguntas oficiales está especificado (`add-campaign-questionnaire-editing`) y se implementará después de la demostración. La vista previa usa áreas de ejemplo y no envía nada. El enlace es uno por campaña: cualquiera que lo tenga puede responder, también más de una vez (un uso real necesita códigos de un solo uso). Una campaña abierta antes de que existieran los enlaces los genera a petición de la consultora.
- **Modelo.** Probabilidades no calibradas y muestra insuficiente para España: solo sirve para priorizar factores en agregado, nunca para puntuar personas.
- **Asistente y Copilot.** Claude y GPT no se han evaluado por falta de credenciales autorizadas; el modo con Ollama depende de un modelo local.
- **Accesibilidad.** WCAG 2.2 AA comprobada con axe-core y teclado, pero sin prueba con lector de pantalla real.
- **Activos de marca y fotografías.** Autorizados solo para el piloto y el repositorio privado; las fotografías son generadas ([registro](docs/design/autorizacion-activos-marca.md)).
- **Indicadores públicos.** Sin mínimo de grupo en el código (H20) y con el texto de participación de OSH por corregir (H21).

### Cargar y validar un dataset local

Los microdatos se guardan fuera del control de versiones, en `raw/` o en `data/`, ambas ignoradas por Git. Se admiten archivos CSV y SPSS (`.sav`). El flujo local tiene dos pasos.

**1. Carga reproducible.** Guarda en `data/public/raw/<fuente>/<hash>/` una copia de solo lectura del CSV y del manifiesto, junto con un registro de carga que incluye la referencia, el hash SHA-256 y las filas recibidas:

```bash
uv run cci load --manifest <manifiesto.yaml> --data raw/<archivo>.csv --evaluation <evaluación.yaml>
```

**Integridad:** el archivo debe ser el que revisó la evaluación (`approved_file_sha256`). `cci load`, `cci indicator` y `cci train` comprueban el SHA-256 antes de escribir en `data/`; si no coincide, terminan con código 1, muestran los dos hashes y no escriben nada. Una fuente aprobada sin ese campo tampoco se carga.

Cargar el mismo archivo con el mismo manifiesto produce la misma referencia (`<fuente>@<hash>`) y el mismo registro. Si una copia guardada se modifica, la siguiente carga falla.

**2. Validación del contrato.**

```bash
uv run cci validate --contract <manifiesto.yaml> --data raw/<archivo>.csv --output data/public/validated/<fuente>/validation.json
```

El comando termina con código `0` si la validación pasa y con `1` si es bloqueante. El JSON recoge las filas recibidas, válidas, inválidas y excluidas por regla, las columnas ausentes y, para cada valor inválido, la fila, el identificador, la columna, el código de error y la regla que lo excluye, si existe.

Una columna obligatoria ausente siempre bloquea. Un valor inválido solo deja de bloquear si el manifiesto declara en `invalid_value_rules` una regla que cubra su columna y su código de error, con una justificación. La regla excluye la fila completa y nunca corrige ni imputa valores, y las filas excluidas no cuentan como respuestas válidas. El formato del contrato y de las reglas está documentado en [src/cci/contract.py](src/cci/contract.py).

**3. Capa validada e indicadores trazables.** Con una fuente aprobada y su manifiesto, un único comando carga el archivo, genera la capa validada y calcula los indicadores declarados:

```bash
uv run cci indicator --manifest <manifiesto.yaml> --data raw/<archivo>.csv --evaluation <evaluación.yaml>
```

- En `data/public/validated/<fuente>/<versión>/` quedan el resultado de la validación (`validation.json`), las filas que cumplen el contrato con su columna de origen (`validated.csv`) y el registro de cada paso aplicado (`transformation.json`). La versión se obtiene de los hashes del archivo y del manifiesto.
- En `data/public/aggregated/<fuente>/<versión>/` queda un informe JSON por indicador. El informe recoge la fuente, la versión de los datos, las variables y su mapeo, las transformaciones, los conteos y las limitaciones necesarios para reconstruir el valor.
- Las mismas entradas producen siempre los mismos archivos, y ninguno se sobrescribe.
- El comando termina con código `1` si la fuente no está aprobada o si la validación bloquea.

El formato del manifiesto (indicadores, denominador de participación y limitaciones) está documentado en [src/cci/manifest.py](src/cci/manifest.py).

**4. Análisis exploratorio (EDA).** Genera, para la versión de datos validada, un informe en Markdown con tablas, gráficos PNG y un resumen JSON en `data/eda/<fuente>/<versión>/`, fuera del control de versiones:

```bash
uv run cci eda --manifest sources/malaysia_sme_ethics/manifest.yaml --data "raw/dataset ethical culture and financial reporting quality.csv"
uv run cci eda --manifest sources/osh_pulse_2025/manifest.yaml --data raw/ZA9142_v2-0-0.sav
```

- **Malasia:** muestra, distribución de cada ítem, fiabilidad (alfa de Cronbach), relación entre dimensiones, comparación entre gerentes y contables, y calidad del dato (respuestas en línea recta y preguntas inversas).
- **OSH Pulse:** España frente a la UE-27 con ponderación y preparación del modelo de acoso (prevalencia, «No sabe», asociaciones univariantes y tasas por grupo para revisar la equidad).

El EDA es descriptivo: las asociaciones no implican causalidad y no se puntúa a ninguna persona.

**5. Modelo de factores asociados al acoso.** Entrena y evalúa el clasificador de la exposición declarada a acoso entre asalariados de OSH Pulse 2025, según la configuración versionada `models/harassment-v1.yaml`:

```bash
uv run cci train --config models/harassment-v1.yaml --manifest sources/osh_pulse_2025/manifest.yaml --data raw/ZA9142_v2-0-0.sav --evaluation sources/osh_pulse_2025/evaluation.yaml
```

- **Partición:** 70/15/15 estratificada por variable objetivo y país, con semilla, fijada antes de cualquier ajuste. El conjunto de prueba se evalúa una sola vez.
- **Modelos:** línea base, regresión logística, *random forest* y *gradient boosting*, ajustados con validación cruzada por PR-AUC. El umbral se fija en validación.
- **Evaluación:** PR-AUC con intervalo *bootstrap*, ROC-AUC, Brier, calibración, resultados de España, errores por país, sector y tamaño, y equidad por sexo y edad, que no son variables de entrada.
- **Interpretación:** importancia por permutación, razones de probabilidades y ablación sin violencia de terceros.

Los artefactos (informe, ficha del modelo, métricas, salida agregada para el panel y modelo serializado) se escriben en `data/models/<ejecución>/`, fuera del control de versiones. El modelo solo sirve para identificar condiciones asociadas en agregado: no puntúa ni señala a personas.

**6. Panel de fuentes públicas.** Reúne para el frontend los indicadores agregados de Malasia y OSH Pulse y el resumen del modelo:

```bash
uv run cci export-panel
```

- **Salida versionada:** [`shared/panel/public-indicators.json`](shared/panel/public-indicators.json), con la ficha de cada fuente (cita, licencia, participación y limitaciones), sus indicadores y, para Malasia, los hallazgos del EDA de la misma versión de datos (fiabilidad, brecha entre gerentes y contables y sesgo de aquiescencia), y [`shared/panel/model.json`](shared/panel/model.json), con métricas, factores asociados, equidad, limitaciones y usos excluidos.
- **Solo datos agregados:** sin microdatos, identificadores ni predicciones individuales.
- **Sin cifras desactualizadas:** solo usa informes generados con el manifiesto y la versión de transformación actuales de cada fuente, y un modelo entrenado con esa misma versión de OSH Pulse. Si falta alguno, no escribe nada. Una prueba comprueba que la exportación versionada corresponde a los manifiestos actuales: si cambia un manifiesto, hay que repetir `cci indicator`, `cci eda` (Malasia), `cci train` y `cci export-panel`.
- **Estado de cada fuente:** `available` (indicadores, participación y limitaciones), `not_approved` (la evaluación actual no la aprueba: no se muestra ningún indicador) o `validation_failed` (resumen de la validación, con las filas y las columnas ausentes, sin datos por registro). La participación se exporta con su estado: si la fuente no ofrece un denominador válido, se muestran las respuestas válidas y el aviso de que la tasa no se puede calcular.
- **Las tres preguntas del cliente:** [`shared/panel/client-questions.json`](shared/panel/client-questions.json) define qué dimensiones del Pulse, qué indicadores públicos y qué factores del modelo responden a cada pregunta de Ethical Strategists (indicios, confianza en los canales y coherencia con los valores). Es una propuesta pendiente de validar con el cliente; una prueba comprueba que cada referencia existe y que cada dimensión del Pulse responde a una sola pregunta.
- **En la interfaz (páginas públicas):** `#/resumen` explica el producto con las tres preguntas. `#/resultados` las muestra para la empresa de demostración y ordena qué revisar primero, señalando las dimensiones que el modelo asocia al acoso. «Referencias y modelo» muestra los indicadores públicos por pregunta, los hallazgos del análisis, los factores del modelo y cuáles mide el Pulse y, cuando corresponde, el motivo por el que una fuente no muestra indicadores.

### Reproducir los datos del panel desde cero

Con los dos archivos públicos en `raw/` (fuera de Git), esta secuencia regenera todo lo que muestra el panel. Se ha comprobado desde una carpeta de datos vacía: la exportación sale idéntica a la versionada y tarda unos tres minutos.

| Fuente | Dónde se descarga | Archivo en `raw/` |
| --- | --- | --- |
| Malasia | [Mendeley Data, DOI 10.17632/xrhfp865fh.1](https://data.mendeley.com/datasets/xrhfp865fh/1) (CC BY 4.0) | `dataset ethical culture and financial reporting quality.csv` |
| OSH Pulse 2025 | [GESIS ZA9142, versión 2.0.0, DOI 10.4232/1.14869](https://doi.org/10.4232/1.14869), desde el navegador (la web bloquea el acceso automatizado) | `ZA9142_v2-0-0.sav` |

```bash
uv run cci indicator --manifest sources/malaysia_sme_ethics/manifest.yaml --data "raw/dataset ethical culture and financial reporting quality.csv" --evaluation sources/malaysia_sme_ethics/evaluation.yaml
uv run cci indicator --manifest sources/osh_pulse_2025/manifest.yaml --data raw/ZA9142_v2-0-0.sav --evaluation sources/osh_pulse_2025/evaluation.yaml
uv run cci eda --manifest sources/malaysia_sme_ethics/manifest.yaml --data "raw/dataset ethical culture and financial reporting quality.csv"
uv run cci train --config models/harassment-v1.yaml --manifest sources/osh_pulse_2025/manifest.yaml --data raw/ZA9142_v2-0-0.sav --evaluation sources/osh_pulse_2025/evaluation.yaml
uv run cci export-panel
git diff --stat shared/panel/   # sin cambios si los datos y los manifiestos no han cambiado
```

`cci indicator` incluye la carga y la validación, así que no hace falta ejecutar antes `cci load` ni `cci validate`. Para probar sin tocar `data/`, añade `--data-root <carpeta>` a los cinco comandos (y `--out <carpeta>/eda` a `cci eda`, `--out <carpeta>/models` a `cci train` y `--out <carpeta>` a `cci export-panel`).

Si un paso falla, el mensaje indica el motivo:

- **Fuente no aprobada:** revisa `sources/<fuente>/evaluation.yaml`.
- **Validación bloqueante:** revisa `data/public/validated/<fuente>/<versión>/validation.json`, que tiene el formato descrito en el paso 2.
- **Informes o modelo desactualizados:** si la exportación lo indica, repite el comando que nombra.

### Indicadores del Pulse (datos simulados)

El cuestionario Pulse v2 de Ethical Strategists tiene una única definición versionada, que comparten Python y el frontend: [`shared/pulse/questionnaire-v2.json`](shared/pulse/questionnaire-v2.json). El texto original está en [docs/pulse/cuestionario-v2.md](docs/pulse/cuestionario-v2.md). Para generar las respuestas simuladas del MVP y la salida agregada del panel:

```bash
uv run cci pulse
```

- **Indicadores:** fortaleza (opciones 3 y 4) sobre respuestas válidas por pregunta y por dimensión, «No lo sé» aparte sobre las recibidas y participación por área.
- **Protección:** con menos de 5 respuestas no se muestra el resultado; se aplica supresión complementaria si un área oculta pudiera deducirse por diferencia.
- **Reglas pendientes del cliente:** se eligen por configuración (`--dont-know` y `--dimension-method`).
- **Separación de datos:** las respuestas se guardan en `data/pulse_simulated/` con su origen y nunca se combinan con datos públicos. La salida no contiene respuestas individuales ni comentarios.

### Piloto de consultoría (datos sintéticos)

Escenario versionado en [`shared/pilot/scenario-v1.json`](shared/pilot/scenario-v1.json): Empresa 1 (250 personas, 8 áreas, campañas de febrero, junio y noviembre de 2026 con 180, 200 y 215 respuestas) y una Empresa 2 mínima para probar el aislamiento. Las tendencias por dimensión son un escenario **diseñado**.

```bash
uv run cci pilot   # genera la base SQLite en data/pulse_simulated/pilot/ (fuera de Git)
uv run cci api     # API en http://127.0.0.1:8788/api/v1
```

- **Generación:** reutiliza el generador y el cuestionario del Pulse; la semilla, el escenario y la versión del generador quedan registrados en la base, y dos generaciones iguales producen el mismo contenido.
- **Anonimato:** las respuestas no tienen ninguna relación con los usuarios ni campos identificativos; la plantilla se guarda como total por área y campaña.
- **Acceso:** identidad de demostración en la cabecera `X-Demo-User` (no es autenticación). La consultora ve las empresas de su cartera; el usuario corporativo, solo su empresa y todavía no los resultados, que requieren el flujo de publicación; la persona empleada, ningún dato de empresa. Un recurso de otra empresa responde igual que uno inexistente (404).
- **Privacidad:** los resultados se calculan con `cci.pulse.aggregate` y las reglas de `cci.privacy`. Las variables de segmentación están solo propuestas y los filtros y cruces no están habilitados.
- **Planes de acción:** desde cada recomendación de un hallazgo aprobado, acciones con responsable, prioridad, plazo y estado, vinculadas a sus evidencias, con revisiones, auditoría y seguimiento de vencidas (`/companies/{id}/actions`). Las colaboradoras proponen cancelaciones; solo Alejandro cancela, aprueba y publica.
- **Portal corporativo (solo lectura):** `GET /companies/{id}/portal` muestra únicamente lo que Alejandro publicó: resultados seleccionados con su evolución, conclusiones, recomendaciones y planes de acción. En la interfaz, «Portal del cliente» para la consultora (vista previa) y «Portal de tu empresa» para el usuario corporativo.
- **Evaluación de hipótesis con Claude Sonnet (preparada):** `uv run cci hypotheses-eval --generator claude --model claude-sonnet-5-5 --limit 6 --max-cost-usd 0.5`. Usa datos sintéticos y los mismos controles del producto, estima el coste antes de llamar y no se ejecuta sin credenciales autorizadas.
- **Hipótesis con modelo (opcional):** `uv run cci api --hypotheses-generator ollama|claude|openai [--hypotheses-model ...] [--judge]`. El modelo solo ve evidencias agregadas de la empresa y referencias públicas pertinentes, cada afirmación se verifica (citas, cifras, causalidad, predicciones y coherencia con la evidencia) y lo aceptado se guarda como borrador pendiente de revisión. Sin modelo se mantienen las hipótesis del motor. Prueba con proveedor real, fuera de CI: `CCI_REAL_LLM=ollama:qwen2.5:7b-instruct uv run pytest -m real_llm -s tests/test_grounding_real.py`.

### Asistente documental

Responde preguntas sobre las políticas **ficticias** de [`policies/`](policies/) citando literalmente la sección que lo respalda, y se abstiene cuando no hay evidencia o la pregunta queda fuera de alcance:

```bash
uv run cci ask "¿Dónde registro un obsequio?"
uv run cci assistant-eval
```

- **Flujo de cada pregunta:** control de alcance, búsqueda BM25 por sección, umbral de evidencia, generación y verificación de citas.
- **Fuera de alcance:** asesoramiento jurídico, juicios de conformidad, casos individuales, medidas disciplinarias y denuncias. En esos casos se abstiene sin consultar el generador y remite al canal interno cuando procede.
- **Modo extractivo** (por defecto): responde con la frase más relevante de la política, sin modelo de lenguaje y sin credenciales. Es la línea base.
- **Con modelo de lenguaje:** `--generator claude`, `--generator openai` u `--generator ollama`. El modelo elige las frases que respaldan la respuesta por su número, y la cita literal sale del corpus y se verifica igual que en el modo extractivo. Configuración por variables de entorno, nunca en el repositorio:
  - **Claude:** `ANTHROPIC_API_KEY` y, opcionalmente, `CCI_CLAUDE_MODEL` (por defecto `claude-opus-5-5`).
  - **GPT:** `OPENAI_API_KEY` y `CCI_OPENAI_MODEL` (obligatorio).
  - **Ollama (local):** `CCI_OLLAMA_MODEL` (por defecto `qwen2.5:7b-instruct`, elegido en `docs/assistant/ollama-modelo-local.md`), `CCI_OLLAMA_URL`, `CCI_OLLAMA_TIMEOUT` (600 s) y `CCI_OLLAMA_NUM_CTX` (8192).

  Ejemplo: `uv run cci assistant-eval --generator claude` compara el modelo con la línea base usando las mismas 18 consultas.
- **Verificación de afirmaciones:** cada frase de una respuesta generada debe estar respaldada por las citas (cobertura de términos, cifras y negaciones). Si no lo está, o si el proveedor falla, se responde en modo `extractivo_respaldo` con la frase literal y se indica el motivo.
- **Copiloto del portal:** `uv run cci api --copilot-generator extractive|ollama|claude|openai` habilita `POST /api/v1/companies/{id}/copilot`. Las preguntas de resultados se responden copiando los valores de los resultados publicados de la empresa (modo `determinista`, sin modelo; abstención si no hay publicación o el grupo está protegido); el resto, con las políticas.
- **Contrato de salida:** coincide con el del frontend (`{status, answer, citations: [{section, quote}]}` o `{status: "abstained", reason}`).
- **API para el frontend:** `uv run cci serve` expone `POST /api/policy-assistant` y `GET /api/health` en `127.0.0.1:8787`, con cualquiera de los generadores (`--generator`). Acepta solo JSON de hasta 4 KB y preguntas de hasta 600 caracteres, y **no registra preguntas ni respuestas** (el log contiene solo método, ruta y código). Para usarlo desde la interfaz:

  ```bash
  uv run cci serve                                   # terminal 1
  VITE_DOCUMENTAL_API=enabled npm run dev --prefix frontend/react   # terminal 2 (PowerShell: $env:VITE_DOCUMENTAL_API="enabled")
  ```

  Vite reenvía `/api` al asistente, así que la página y la API comparten origen. Es un servidor de demostración (biblioteca estándar), no un despliegue de producción.
- **Evaluación:** `evaluation/policy-assistant/cases.yaml` tiene 18 consultas de tres tipos. El umbral se calibra con los casos no reservados y los reservados se informan aparte. El resumen para la revisión con el cliente está en [docs/assistant/evaluacion-extractiva-v1.md](docs/assistant/evaluacion-extractiva-v1.md).

Las pull requests hacia `dev` ejecutan las mismas comprobaciones en GitHub Actions. Los avisos pendientes de dependencias de desarrollo y sus alternativas están documentados en [la revisión de dependencias](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/development-dependency-review.md).

## Documentación y seguimiento

- [Gobernanza: propósito, alcance y responsabilidades](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/governance.md).
- [Actas y decisiones de trabajo](https://github.com/gabrielagranja/compliance-culture-intelligence/tree/dev/docs/session-notes).
- [Cierre del MVP](docs/product/cierre-mvp.md) · [Requisitos del MVP y trazabilidad](docs/product/requisitos-mvp.md) · [Decisiones de arquitectura](docs/adr/README.md) · [Identidad visual](docs/design/identidad-visual.md) · [Evaluación del modelo](docs/model/harassment-v1-evaluacion.md).
- Especificaciones vigentes en [`openspec/specs/`](openspec/specs/) y cambios en curso en [`openspec/changes/`](openspec/changes/).
- [Issues del proyecto](https://github.com/gabrielagranja/compliance-culture-intelligence/issues).
- [Flujo de contribución](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/AGENTS.md).

Los cambios se preparan en ramas propias y se revisan mediante pull requests. Los microdatos, las credenciales, los secretos y los archivos temporales se mantienen fuera del repositorio.
