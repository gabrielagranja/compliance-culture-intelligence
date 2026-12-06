# Tareas

## 1. Corpus de políticas

- [x] 1.1 Redactar entre dos y cinco borradores de políticas ficticias en `policies/` con metadatos (identificador, título, versión, `fictitious: true`) y secciones numeradas, incluyendo al menos una sección que indique el canal de consultas y denuncias; verificar que cada archivo declara sus metadatos y que no contiene datos personales ni nombres de organizaciones reales.
- [x] 1.2 Implementar la carga y validación del corpus con identificadores de sección `<política>#<número>` y versión del corpus calculada por hash; verificar con pruebas que un corpus válido se carga y que los casos de menos de dos o más de cinco políticas, la falta de la marca de ficticia y las secciones duplicadas fallan identificando la política o sección afectada.
- [x] 1.3 Documentar el formato de las políticas para que Ethical Strategists pueda revisarlas y corregirlas; verificar que un borrador nuevo escrito siguiendo la documentación pasa la validación.

## 2. Recuperación y control de alcance

- [x] 2.1 Implementar la recuperación BM25 por sección con normalización para español (minúsculas, sin tildes, sin palabras vacías) detrás de una interfaz de recuperador; verificar con pruebas que una pregunta con el vocabulario de una sección la devuelve en primera posición y que los resultados son deterministas.
- [x] 2.2 Implementar el control de alcance basado en reglas para asesoramiento jurídico, juicios de conformidad, casos individuales, medidas disciplinarias y denuncias; verificar con pruebas que cada categoría produce una abstención con su motivo sin llamar al generador.
- [x] 2.3 Implementar la abstención por falta de evidencia con un umbral de puntuación configurable; verificar con pruebas que una pregunta sobre un tema ausente del corpus se abstiene sin citas y sin llamar al generador.

## 3. Generación y verificación de citas

- [x] 3.1 Definir la interfaz del generador y su salida estructurada (abstención, motivo, respuesta y citas con identificador y fragmento literal), e implementar el generador extractivo; verificar con pruebas que una pregunta respaldada devuelve respuesta con al menos una cita a la política, la versión y la sección.
- [x] 3.2 Implementar la verificación posterior de citas; verificar con un generador simulado que una cita a una sección no recuperada o con un fragmento que no aparece literalmente provoca una abstención por evidencia no verificable.
- [x] 3.3 Añadir el comando `cci ask` que encadena alcance, recuperación, generación y verificación; verificar que funciona en modo extractivo sin credenciales y documentar su uso en `README.md`.
- [x] 3.4 Añadir una prueba de frontera que impida al asistente importar los módulos de ingesta o leer rutas de datos de encuesta y Pulse; verificar que una pregunta sobre indicadores de la encuesta se abstiene.

## 4. Evaluación

- [x] 4.1 Crear `evaluation/policy-assistant/cases.yaml` con al menos diez consultas de tipo `answerable`, `no_evidence` y `out_of_scope`, con resultado y citas esperados, y reservar algunas consultas que no se usen para calibrar; verificar que el conjunto cubre los tres tipos y que cada cita esperada existe en el corpus.
- [x] 4.2 Implementar el ejecutor de evaluación que valida el conjunto y genera un informe JSON y un resumen Markdown en `data/` con las métricas y versiones que exige la spec; verificar con pruebas que un conjunto de menos de diez consultas o sin consultas `no_evidence` no se ejecuta y que el informe contiene todos los campos.
- [x] 4.3 Ejecutar la evaluación base en modo extractivo, calibrar el umbral con las consultas no reservadas y registrar el resultado de las reservadas por separado; verificar que el informe es reproducible al repetir la ejecución con las mismas versiones.

## 5. Modelo de lenguaje

- [x] 5.1 Implementar el adaptador del proveedor elegido, con credencial leída del entorno, temperatura cero y registro del identificador exacto del modelo; verificar con pruebas sin red que la falta de credencial produce un error que nombra la variable de entorno y que la respuesta del proveedor se convierte a la salida estructurada.
  - *Corrección de cierre (6-12-2026):* solo el adaptador de Ollama fija temperatura 0 (`src/cci/llm.py`); los de Claude y OpenAI no envían `temperature` (`tests/test_llm.py` lo exige para Claude). La reproducibilidad de esos proveedores no está garantizada.
- [ ] 5.2 Ejecutar la evaluación con el modelo y compararla con la línea base extractiva; verificar que el informe incluye ambas ejecuciones y que no hay respuestas mostradas con citas no verificadas.
  - *Trasladada (6-12-2026)* a `add-consultancy-mvp` (Compliance Intelligence Copilot). Ollama está evaluado (`docs/assistant/comparacion-generadores.md`); Claude y GPT, no.

## 6. Integración y revisión

- [x] 6.1 Ejecutar la verificación documentada en `README.md` sin credenciales de IA; verificar que OpenSpec en modo estricto y todas las pruebas pasan.
- [x] 6.2 Preparar el resumen de evaluación para la revisión con Ethical Strategists, con cada consulta, su respuesta o abstención y sus citas; verificar que cada respuesta puede contrastarse con el texto de la política citada.

## Seguimiento del flujo

- La implementación empieza cuando la base de Python de `add-survey-ingestion` esté fusionada en `dev`.
- Las tareas 1.1 y 4.1 pueden empezar con borradores y ajustarse después de la revisión con Ethical Strategists.
- La tarea 5.1 espera a que se decidan el proveedor y el modelo.
- Archivar el cambio cuando se cumplan los requisitos de revisión del proyecto.
