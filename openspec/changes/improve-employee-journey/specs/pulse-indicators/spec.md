## ADDED Requirements

### Requirement: Recorrido de la persona empleada por enlace
El Pulse SHALL mostrar el progreso sobre el total real de preguntas de la campaña (base, propias y pregunta abierta opcional) y el área como paso previo. SHALL conservar las respuestas si el envío falla, explicarlo sin texto técnico y permitir reintentar. SHALL mostrar el agradecimiento solo tras la confirmación del envío. SHALL explicar el enlace sin campaña abierta y la campaña cerrada durante la respuesta. SHALL identificar a la empresa sin simular un logotipo inexistente.

#### Scenario: Progreso con el total real
- **WHEN** una campaña tiene 12 preguntas base, 2 propias y la pregunta abierta
- **THEN** el progreso indica «0 de 15 preguntas respondidas», suma cada respuesta (una abierta cuenta cuando tiene texto) y marca el área como paso hecho y la parte en curso como paso actual

#### Scenario: Envío fallido y reintento
- **WHEN** el envío falla por un error del servidor o de conexión
- **THEN** el mensaje toma el foco, dice que las respuestas siguen ahí y no muestra el texto técnico; al reintentar se envían las mismas respuestas y solo entonces aparece el agradecimiento

#### Scenario: Campaña cerrada durante la respuesta
- **WHEN** la campaña se cierra antes de enviar
- **THEN** el mensaje dice que la encuesta ya no admite respuestas y que la respuesta no se ha guardado

#### Scenario: Enlace sin campaña abierta
- **WHEN** se abre un enlace que no corresponde a ninguna campaña abierta
- **THEN** la página dice que la encuesta no está disponible, sugiere pedir el enlace actualizado y no muestra el formulario

#### Scenario: Identidad de la empresa
- **WHEN** la empresa no tiene un logotipo autorizado
- **THEN** la bienvenida muestra solo su nombre, sin un hueco que simule un logotipo
