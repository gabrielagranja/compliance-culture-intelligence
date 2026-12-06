# Compliance Culture Intelligence

Prototipo académico de inteligencia artificial para explorar indicadores agregados relacionados con la cultura de cumplimiento y consultar políticas de ejemplo mediante un asistente que cite sus fuentes.

**Autora:** Gabriela Granja · **Evaluación académica:** Factoría F5 · **Cliente propuesto para validación:** Ethical Strategists

## Visión del proyecto

Los profesionales de compliance necesitan comprender el entorno en el que se aplican las políticas y encontrar información que respalde sus decisiones. El proyecto propone combinar datos públicos de encuestas con consultas a documentos de ejemplo, de manera que cada resultado pueda interpretarse en su contexto y rastrearse a su fuente.

La primera versión persigue dos resultados: un panel con indicadores agregados reproducibles y un asistente capaz de responder preguntas sobre políticas con citas a los pasajes utilizados.

## Estado actual

**Fase: preparación de datos y definición del MVP.** La gobernanza, el entorno de verificación y una propuesta de ingesta ya están disponibles en la rama `dev`. Las funcionalidades de la aplicación todavía están pendientes de implementación.

| Área | Estado | Evidencia |
| --- | --- | --- |
| Gobernanza y entorno | Base creada y verificaciones automatizadas configuradas. La gobernanza sigue en revisión. | [Gobernanza](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/governance.md) · [Issue #1](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/1) y [#2](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/2) cerrados. |
| Selección de datos | Ethical Strategists orientó la selección el 3 de diciembre de 2026. La encuesta de cultura ética en pymes de Malasia está evaluada y aprobada como base de los indicadores ([evaluación y manifiesto](sources/)). OSH Pulse 2025 está aprobada como contexto para España y la UE-27, con ETL, contrato e indicadores ponderados (GESIS, disponibilidad 0: datos para todo el mundo). | [Acta de trabajo](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/session-notes/2026-12-02-datasets-y-acceso-gesis.md) · [Issue #3](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/3) abierto. |
| Ingesta y análisis | Implementadas en Python la evaluación de fuentes candidatas, la estructura de almacenamiento por origen, la carga reproducible, la validación del contrato de entrada con reglas documentadas de exclusión, el cálculo del primer indicador favorable con participación independiente y separación de Pulse, y la capa validada con informes trazables por indicador. Calculados los 24 indicadores por ítem de la fuente de Malasia. Está pendiente el análisis exploratorio. | [Propuesta de ingesta](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/openspec/changes/add-survey-ingestion/proposal.md). |
| Panel y asistente | [Interfaz React](frontend/README.md) con Pulse local, panel del Pulse simulado, indicadores públicos de Malasia y OSH Pulse, factores del modelo y asistente documental con su API local. Pendiente la revisión visual y de accesibilidad en navegador real. | [Issue #4](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/4) abierto. |
| Modelo y evaluación | Pendientes de definir la tarea, los datos adecuados y las métricas. La necesidad de un modelo propio debe confirmarse con la rúbrica académica. | [Gobernanza](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/governance.md) · [Issue #5](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/5) abierto. |

## Alcance del MVP

- **Datos y análisis:** evaluar una encuesta pública, documentar su procedencia y condiciones de uso, validar variables y realizar un análisis exploratorio.
- **Panel:** mostrar distribuciones e indicadores agregados con fuente, población, denominador y limitaciones.
- **Asistente documental:** consultar de dos a cinco políticas de ejemplo mediante recuperación documental, con citas y abstención cuando falte evidencia.
- **Bienvenida y Pulse:** mostrar un recorrido de demostración con un perfil ficticio y preguntas diferenciadas de percepción y aprendizaje.
- **Clasificación temática:** valorar una línea base si existen datos etiquetados reutilizables y se confirma su encaje con los requisitos académicos.

El proyecto se limita a un prototipo académico. Los datos públicos y los registros ficticios conservarán su origen identificable y se mantendrán separados en los cálculos. El propósito, el público, las responsabilidades y los límites están recogidos en [la gobernanza del proyecto](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/governance.md).

## Datos en evaluación

| Fuente | Aportación | Estado y limitación principal |
| --- | --- | --- |
| [Cultura ética en pymes de Malasia](https://data.mendeley.com/datasets/xrhfp865fh/1) | 181 respuestas de gerentes-propietarios y contables sobre sistemas éticos, liderazgo y calidad de la información financiera. | Candidata presentada al cliente. CSV y cuestionario disponibles bajo CC BY 4.0; pendiente verificar la correspondencia completa entre preguntas y columnas. |
| [Comunicación laboral en Rumanía](https://zenodo.org/records/23503832) | 286 respuestas sobre comunicación, ambiente laboral, satisfacción y desempeño declarado. | Fuente complementaria disponible bajo CC BY 4.0; muestra de conveniencia. |
| [OSH Pulse 2025](https://search.gesis.org/research_data/ZA9142?doi=10.4232/1.14869) | Encuesta europea sobre condiciones de trabajo y riesgos psicosociales, con cobertura de España. | Microdatos pendientes de acceso en GESIS. Un CSV agregado del barómetro está disponible como referencia por país. |

Estas muestras describen a sus respectivas poblaciones y no permiten por sí solas diagnosticar la cultura de Ethical Strategists. La selección final requiere revisar relevancia, acceso, licencia, diccionario y calidad de los datos.

## Hoja de ruta

| Etapa | Trabajo previsto | Resultado para revisar | Estado |
| --- | --- | --- | --- |
| 1. Base del proyecto | Establecer gobernanza, entorno reproducible y comprobaciones. | Documentación, entorno y CI en `dev`. | Completada como base inicial. |
| 2. Selección de datos | Recoger la valoración del cliente, revisar las fuentes y documentar sus condiciones y variables. | Dataset seleccionado y evidencia de procedencia. | En curso · [#3](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/3). |
| 3. Ingesta y EDA | Implementar la carga validada, explorar distribuciones y definir un primer indicador con su denominador. | Análisis reproducible y primer resultado agregado. | Pendiente · [tareas de ingesta](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/openspec/changes/add-survey-ingestion/tasks.md). |
| 4. Construcción del MVP | Integrar el indicador, políticas de ejemplo y asistente con citas. Definir la tarea y la línea base de modelo si corresponde. | Primera versión ejecutable para demostración. | Pendiente · [#4](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/4). |
| 5. Evaluación y validación | Comprobar trazabilidad, revisar al menos diez consultas del asistente y contrastar la utilidad con el cliente y la rúbrica académica. | Resultados de evaluación y ajustes priorizados. | Pendiente · [#5](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/5). |

La hoja de ruta expresa el orden de trabajo previsto. Las decisiones sobre fuente, indicadores, modelo y políticas de ejemplo se actualizarán con la evidencia y la valoración del cliente.

## Cómo revisar el proyecto

La rama predeterminada `main` presenta esta visión general. La documentación de trabajo, las especificaciones y el entorno de comprobación se encuentran en [`dev`](https://github.com/gabrielagranja/compliance-culture-intelligence/tree/dev).

Para revisar la base técnica desde un clon con acceso al repositorio:

```bash
git switch dev
npm ci
npm run check
uv sync --locked
uv run pytest
```

`npm run check` necesita Node.js `22.20.0` o posterior y ejecuta la validación estricta de OpenSpec y una prueba mínima del entorno. `uv run pytest` necesita Python `3.11` o posterior y [uv](https://docs.astral.sh/uv/), e instala las dependencias fijadas en `uv.lock` antes de ejecutar las pruebas del código de ingesta con datos sintéticos. Ninguna de las dos comprobaciones requiere credenciales de IA ni descargar microdatos.

### Cargar y validar un dataset local

Los microdatos se guardan fuera del control de versiones, en `raw/` o en `data/`, ambas ignoradas por Git. Se admiten archivos CSV y SPSS (`.sav`). El flujo local tiene dos pasos.

**1. Carga reproducible.** Guarda en `data/public/raw/<fuente>/<hash>/` una copia de solo lectura del CSV y del manifiesto, junto con un registro de carga que incluye la referencia, el hash SHA-256 y las filas recibidas:

```bash
uv run cci load --manifest <manifiesto.yaml> --data raw/<archivo>.csv
```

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
- **En la interfaz:** el inicio explica el producto con las tres preguntas. Resultados las muestra para la empresa de demostración y ordena qué revisar primero, señalando las dimensiones que el modelo asocia al acoso. «Referencias y modelo» muestra los indicadores públicos por pregunta, los hallazgos del análisis, los factores del modelo y cuáles mide el Pulse y, cuando corresponde, el motivo por el que una fuente no muestra indicadores.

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
  - **Ollama (local):** `CCI_OLLAMA_MODEL` (por defecto `qwen2.5:3b-instruct`) y `CCI_OLLAMA_URL`.

  Ejemplo: `uv run cci assistant-eval --generator claude` compara el modelo con la línea base usando las mismas 18 consultas.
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
- [Propuesta, especificación y tareas de ingesta](https://github.com/gabrielagranja/compliance-culture-intelligence/tree/dev/openspec/changes/add-survey-ingestion).
- [Issues del proyecto](https://github.com/gabrielagranja/compliance-culture-intelligence/issues).
- [Flujo de contribución](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/AGENTS.md).

Los cambios se preparan en ramas propias y se revisan mediante pull requests. Los microdatos, las credenciales, los secretos y los archivos temporales se mantienen fuera del repositorio.
