# Compliance Culture Intelligence

Prototipo académico de inteligencia artificial que integra un pipeline de datos, indicadores agregados de cultura de cumplimiento, un modelo de aprendizaje automático entrenado y evaluado, y un asistente documental que cite sus fuentes.

**Autora:** Gabriela Granja · **Evaluación académica:** Factoría F5 · **Cliente propuesto para validación:** Ethical Strategists

## Visión del proyecto

Los profesionales de compliance necesitan comprender el entorno en el que se aplican las políticas y encontrar información que respalde sus decisiones. El proyecto propone combinar datos públicos de encuestas con consultas a documentos de ejemplo, de manera que cada resultado pueda interpretarse en su contexto y rastrearse a su fuente.

El proyecto completo integra un panel con indicadores agregados reproducibles, un modelo entrenado para una tarea definida y medible, un asistente capaz de responder preguntas sobre políticas con citas a los pasajes utilizados y un recorrido de bienvenida y Pulse.

**Decisión de alcance — 3 de diciembre de 2026:** el entrenamiento y la evaluación del modelo son entregables obligatorios, junto con el ETL, el análisis exploratorio, el asistente documental y la aplicación integrada. La disponibilidad de datos y etiquetas se resolverá como parte del proyecto: se seleccionarán fuentes adecuadas o se preparará una anotación acotada y documentada. La revisión de la rúbrica académica servirá para precisar los criterios de entrega y evaluación.

Esta decisión actualiza el alcance anterior que condicionaba el entrenamiento a la disponibilidad de datos etiquetados y a los requisitos académicos. Queda pendiente trasladarla a la gobernanza y las especificaciones de `dev`.

## Estado actual

**Fase: preparación de datos y construcción del prototipo completo.** La gobernanza, el entorno de verificación y la base de ingesta están disponibles en la rama `dev`. Siguen pendientes la selección final de datos, el análisis exploratorio, el entrenamiento y evaluación del modelo, el asistente y la integración funcional.

| Área | Estado | Evidencia |
| --- | --- | --- |
| Gobernanza y entorno | Base creada y verificaciones automatizadas configuradas. La gobernanza sigue en revisión. | [Gobernanza](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/governance.md) · [Issue #1](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/1) y [#2](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/2) cerrados. |
| Selección de datos | Fuentes candidatas identificadas y enviadas a Ethical Strategists para valoración. La selección final y la validación técnica están pendientes. | [Acta de trabajo](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/session-notes/2026-12-02-datasets-y-acceso-gesis.md) · [Issue #3](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/3) abierto. |
| Ingesta y análisis | Implementadas en `dev` la evaluación de fuentes, la carga reproducible, la validación, la separación por origen y la generación de indicadores trazables. Pendientes el EDA y la aplicación a la fuente seleccionada. | [Propuesta de ingesta](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/openspec/changes/add-survey-ingestion/proposal.md). |
| Panel y asistente | Definidos en el alcance del proyecto; aún no hay demostración funcional. | [Issue #4](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/4) abierto. |
| Modelo y evaluación | Entregables obligatorios. Pendientes la definición de la tarea, los datos y etiquetas, las particiones, la línea base, el modelo y las métricas. Implementación y evaluación pendientes. | Decisión de alcance del 3 de diciembre de 2026, recogida en este README; pendiente de incorporar a la gobernanza y OpenSpec. |

## Alcance del proyecto completo

- **Datos y ETL:** seleccionar fuentes justificadas, documentar su procedencia y condiciones de uso, conservar los datos brutos y generar una capa validada mediante transformaciones reproducibles y trazables.
- **EDA e indicadores:** explorar distribuciones, faltantes y limitaciones, justificar las variables y calcular indicadores agregados con denominadores explícitos.
- **Preparación para aprendizaje automático:** definir una tarea útil para compliance, con la clasificación temática como línea prevista; obtener o anotar datos adecuados y separar entrenamiento, validación y prueba antes del ajuste, evitando fugas de información.
- **Entrenamiento:** construir una línea base y entrenar un modelo para la tarea elegida, con configuración, semillas, versiones y resultados reproducibles.
- **Evaluación del modelo:** justificar las métricas, comparar el modelo con la línea base, evaluar sobre datos de prueba reservados y documentar el análisis de errores, las limitaciones y los resultados.
- **Panel:** mostrar distribuciones e indicadores agregados con fuente, población, denominador y limitaciones, e integrar los resultados del modelo con una interpretación acorde a la tarea definida.
- **Asistente documental RAG:** consultar de dos a cinco políticas de ejemplo mediante recuperación documental, con citas y abstención cuando falte evidencia. Evaluar al menos diez consultas, incluidas preguntas sin respaldo documental.
- **Bienvenida y Pulse:** mostrar un recorrido de demostración con un perfil ficticio y preguntas diferenciadas de percepción y aprendizaje.
- **Calidad y validación:** mantener harness de verificación, pruebas de datos y cálculos, evaluación del modelo y del asistente, documentación de ejecución y validación funcional con Ethical Strategists.

El asistente RAG tiene un flujo propio: preparación e indexación de políticas, recuperación de fragmentos, generación de respuestas con citas y evaluación. El entrenamiento supervisado del modelo constituye otro entregable, con sus datos y criterios de evaluación.

Las encuestas seleccionadas para los indicadores se evaluarán también por su adecuación a la tarea de aprendizaje automático. La selección de datos para clasificación temática requerirá comprobar la disponibilidad y calidad de textos y etiquetas; se podrá utilizar un corpus separado y documentado. La falta de etiquetas se resolverá mediante selección de otra fuente adecuada o anotación acotada con criterios explícitos de calidad.

El proyecto se limita a un prototipo académico. Los datos públicos y los registros ficticios conservarán su origen identificable y se mantendrán separados en los cálculos. El propósito, el público, las responsabilidades y los límites están recogidos en [la gobernanza del proyecto](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/governance.md), cuya próxima actualización deberá incorporar la decisión de alcance recogida en este README.

## Datos en evaluación

| Fuente | Aportación | Estado y limitación principal |
| --- | --- | --- |
| [Cultura ética en pymes de Malasia](https://data.mendeley.com/datasets/xrhfp865fh/1) | 181 respuestas de gerentes-propietarios y contables sobre sistemas éticos, liderazgo y calidad de la información financiera. | Candidata presentada al cliente. CSV y cuestionario disponibles bajo CC BY 4.0; pendiente verificar la correspondencia completa entre preguntas y columnas. |
| [Comunicación laboral en Rumanía](https://zenodo.org/records/23503832) | 286 respuestas sobre comunicación, ambiente laboral, satisfacción y desempeño declarado. | Fuente complementaria disponible bajo CC BY 4.0; muestra de conveniencia. |
| [OSH Pulse 2025](https://search.gesis.org/research_data/ZA9142?doi=10.4232/1.14869) | Encuesta europea sobre condiciones de trabajo y riesgos psicosociales, con cobertura de España. | Microdatos pendientes de acceso en GESIS. Un CSV agregado del barómetro está disponible como referencia por país. |

Estas muestras describen a sus respectivas poblaciones y no permiten por sí solas diagnosticar la cultura de Ethical Strategists. La selección final requiere revisar relevancia, acceso, licencia, diccionario y calidad de los datos.

## Pipeline y hoja de ruta

| Etapa | Trabajo previsto | Entregable verificable | Estado |
| --- | --- | --- | --- |
| 1. Base del proyecto | Establecer gobernanza, entorno reproducible y comprobaciones. | Documentación, entorno y CI en `dev`. | Base inicial completada; pendiente sincronizar la gobernanza y OpenSpec con el alcance actualizado. |
| 2. Selección de datos | Revisar fuentes, licencia, diccionario, calidad y pertinencia; recoger la valoración del cliente. | Fuentes justificadas para indicadores y aprendizaje automático. | En curso · [#3](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/3). |
| 3. ETL | Cargar datos brutos inmutables, validar y transformar con reglas documentadas. | Datos validados, versionados y trazables. | Base implementada en `dev`; pendiente aplicar a la fuente seleccionada · [tareas de ingesta](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/openspec/changes/add-survey-ingestion/tasks.md). |
| 4. EDA e indicadores | Explorar distribuciones, faltantes y limitaciones; definir variables y denominadores. | Análisis reproducible e indicadores justificables. | EDA y aplicación a la fuente seleccionada pendientes; base de cálculo implementada. |
| 5. Preparación para ML | Definir tarea y etiquetas, seleccionar o anotar datos y separar entrenamiento, validación y prueba. | Dataset documentado y particiones sin fugas de información. | Pendiente. |
| 6. Entrenamiento | Construir una línea base y entrenar el modelo con experimentos reproducibles. | Línea base, modelo entrenado y registro de experimentos. | Obligatorio; pendiente. |
| 7. Evaluación del modelo | Comparar con la línea base, aplicar métricas justificadas y analizar errores sobre datos reservados. | Informe de evaluación y limitaciones. | Obligatorio; pendiente. |
| 8. Asistente documental RAG | Preparar políticas, indexar, recuperar fragmentos y generar respuestas con citas. | Asistente evaluado con al menos diez consultas y casos de abstención. | Pendiente · [#4](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/4). |
| 9. Aplicación integrada | Integrar dashboard, resultados del modelo, bienvenida, Pulse y asistente. | Primera versión ejecutable del proyecto completo. | Pendiente · [#4](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/4). |
| 10. Calidad y validación | Verificar trazabilidad, pruebas y evaluaciones; documentar la ejecución y contrastar la utilidad con Ethical Strategists. | Harness, documentación y resultados de validación con ajustes priorizados. | Verificaciones base disponibles; evaluación integral pendiente · [#5](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/5). |

La hoja de ruta define entregables obligatorios y sus dependencias; las comprobaciones y la documentación acompañan cada etapa. La siguiente decisión técnica es fijar qué aprenderá el modelo y cómo se comprobará que funciona, para orientar la selección de datos y el ETL. La tarea concreta, el algoritmo y las métricas se documentarán en las especificaciones antes de entrenar.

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

Las pull requests hacia `dev` ejecutan las mismas comprobaciones en GitHub Actions. Los avisos pendientes de dependencias de desarrollo y sus alternativas están documentados en [la revisión de dependencias](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/development-dependency-review.md).

## Documentación y seguimiento

- [Gobernanza: propósito, alcance y responsabilidades](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/governance.md).
- [Actas y decisiones de trabajo](https://github.com/gabrielagranja/compliance-culture-intelligence/tree/dev/docs/session-notes).
- [Propuesta, especificación y tareas de ingesta](https://github.com/gabrielagranja/compliance-culture-intelligence/tree/dev/openspec/changes/add-survey-ingestion).
- [Issues del proyecto](https://github.com/gabrielagranja/compliance-culture-intelligence/issues).
- [Flujo de contribución](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/AGENTS.md).

Los cambios se preparan en ramas propias y se revisan mediante pull requests. Los microdatos, las credenciales, los secretos y los archivos temporales se mantienen fuera del repositorio.
