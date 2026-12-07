## MODIFIED Requirements

### Requirement: Respuestas anónimas y validadas
El sistema SHALL aceptar respuestas con un área de una lista conocida, las variables de segmentación declaradas en el catálogo de la campaña y, para cada pregunta, un valor de 1 a 4 o «No lo sé». SHALL rechazar cualquier campo de identificación personal. Solo las variables ratificadas por Ethical Strategists SHALL poder recogerse de empleados reales; en el MVP las respuestas son sintéticas.

#### Scenario: Respuesta válida
- **WHEN** se recibe una respuesta con un área conocida, variables de segmentación del catálogo y valores de 1 a 4 o «No lo sé» en las preguntas
- **THEN** se acepta con el origen correspondiente (`pulse_simulated` en el MVP)

#### Scenario: Respuesta con datos identificativos o valores inválidos
- **WHEN** una respuesta incluye un campo como nombre, correo, dirección IP o identificador personal, un área o variable desconocida o un valor fuera de 1 a 4 sin ser «No lo sé»
- **THEN** se rechaza indicando el campo afectado y no se incorpora a ningún cálculo

#### Scenario: Respuesta a una campaña abierta
- **WHEN** una persona empleada responde el Pulse de la campaña abierta de su empresa
- **THEN** se guardan solo la empresa, la campaña, el área, las respuestas y el comentario opcional, sin usuario, hora ni identificador, y no se recoge ninguna variable de segmentación sin ratificar

#### Scenario: Campaña no abierta
- **WHEN** se envía una respuesta a una campaña cerrada o inexistente, o se piden resultados de una campaña que sigue abierta
- **THEN** la respuesta se rechaza y los resultados, hallazgos y evolución solo usan campañas cerradas

#### Scenario: Variable no ratificada con datos reales
- **WHEN** una campaña con origen de cliente declara una variable de segmentación no ratificada
- **THEN** la configuración de la campaña se rechaza
