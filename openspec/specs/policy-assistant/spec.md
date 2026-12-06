# policy-assistant Specification

## Purpose

Permite consultar en lenguaje natural un corpus acotado de políticas de ejemplo y obtener respuestas respaldadas por citas verificables, con abstención explícita cuando falta evidencia o la pregunta queda fuera del alcance del prototipo.

## Requirements

### Requirement: Corpus de políticas de ejemplo
El sistema SHALL responder únicamente a partir de un corpus de entre dos y cinco políticas de ejemplo. Cada política está marcada como ficticia, tiene identificador, título y versión, y se divide en secciones con identificadores estables.

#### Scenario: Corpus válido cargado
- **WHEN** se carga un corpus con entre dos y cinco políticas que declaran identificador, título, versión, marca de ficticia y secciones identificadas
- **THEN** el asistente queda disponible y cada sección puede citarse por su política y su identificador de sección

#### Scenario: Corpus inválido
- **WHEN** el corpus tiene menos de dos o más de cinco políticas, una política no está marcada como ficticia o dos secciones comparten identificador dentro de la misma política
- **THEN** la carga falla identificando la política o sección afectada y el asistente no responde preguntas

### Requirement: Respuesta con citas verificadas
El sistema SHALL acompañar cada respuesta de al menos una cita a la política, la versión y la sección que la respaldan, y SHALL comprobar antes de mostrarla que cada cita corresponde a una sección del corpus usada como evidencia para esa pregunta.

#### Scenario: Pregunta respaldada por el corpus
- **WHEN** se pregunta algo que una o varias secciones del corpus responden
- **THEN** el asistente devuelve una respuesta con citas a esas secciones y cada cita permite localizar el texto de origen

#### Scenario: Cita no verificable
- **WHEN** una respuesta generada contiene una cita que no corresponde a ninguna sección usada como evidencia para la pregunta
- **THEN** el asistente no muestra esa respuesta y devuelve una abstención que indica que no se pudo verificar la evidencia

### Requirement: Abstención por falta de evidencia
El sistema SHALL abstenerse, indicando que la documentación disponible no permite responder, cuando el corpus no contiene evidencia suficiente para la pregunta, en lugar de responder con conocimiento externo al corpus.

#### Scenario: Pregunta sin respaldo documental
- **WHEN** se pregunta por un tema que ninguna política del corpus trata
- **THEN** el asistente se abstiene, explica que no encontró evidencia en las políticas disponibles y no incluye citas

### Requirement: Abstención por fuera de alcance
El sistema SHALL abstenerse y explicar el límite cuando la pregunta pide asesoramiento jurídico, un juicio de conformidad normativa, una valoración de una persona o caso concreto, una medida disciplinaria o gestionar una denuncia.

#### Scenario: Petición de asesoramiento jurídico o juicio de conformidad
- **WHEN** se pregunta si una conducta concreta es legal o si la organización cumple una norma
- **THEN** el asistente se abstiene, indica que el prototipo no ofrece asesoramiento jurídico ni juicios de conformidad y, si el corpus lo prevé, cita el canal que la política indica para esas consultas

#### Scenario: Caso individual o denuncia
- **WHEN** la pregunta describe a una persona concreta o pretende presentar una denuncia
- **THEN** el asistente se abstiene, no valora a la persona ni registra la denuncia y, si el corpus lo prevé, cita el canal correspondiente

### Requirement: Separación respecto de los datos de encuesta
El sistema SHALL usar como evidencia del asistente únicamente el corpus de políticas, sin consultar microdatos, indicadores agregados ni registros simulados de Pulse.

#### Scenario: Pregunta sobre resultados de la encuesta
- **WHEN** se pregunta al asistente por un indicador o por las respuestas de la encuesta
- **THEN** el asistente se abstiene por falta de evidencia en las políticas y no utiliza datos de encuesta ni de Pulse

### Requirement: Evaluación reproducible del asistente
El sistema SHALL ejecutar un conjunto versionado de al menos diez consultas, incluidas preguntas sin respaldo documental y fuera de alcance. Para cada una SHALL indicar si se esperaba respuesta o abstención, qué citas se esperaban y el resultado obtenido.

#### Scenario: Ejecución completa de la evaluación
- **WHEN** se ejecuta la evaluación sobre una versión del corpus y del conjunto de consultas
- **THEN** se genera un informe con el resultado de cada consulta, la proporción de abstenciones correctas, la proporción de respuestas con citas esperadas, el número de respuestas sin respaldo y las versiones del corpus, del conjunto y del modelo utilizados

#### Scenario: Conjunto de evaluación insuficiente
- **WHEN** el conjunto tiene menos de diez consultas o no incluye ninguna consulta sin respaldo documental
- **THEN** la evaluación no se ejecuta e indica qué condición falta

### Requirement: Funcionamiento sin credenciales en la verificación
El sistema SHALL permitir ejecutar la verificación automática del asistente sin credenciales ni acceso a servicios de IA externos. Las credenciales del modelo SHALL leerse del entorno y no guardarse en el repositorio.

#### Scenario: Verificación sin credenciales
- **WHEN** se ejecuta la verificación documentada del repositorio sin credenciales de ningún proveedor de IA
- **THEN** las pruebas del corpus, la verificación de citas, la abstención y el formato del informe se completan sin llamar a servicios externos

#### Scenario: Credencial ausente al consultar el modelo
- **WHEN** se intenta usar el asistente con un modelo externo y falta su credencial en el entorno
- **THEN** el asistente falla con un mensaje que indica la variable de entorno necesaria, sin intentar la consulta
