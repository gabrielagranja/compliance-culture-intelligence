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


## ADDED Requirements

### Requirement: Preparación de la campaña en borrador
El sistema SHALL permitir que una consultora de la cartera prepare cada campaña como borrador antes de abrirla, y SHALL permitir editar todos los textos que no cambian la metodología: nombre, bienvenida, introducción, enunciado de la pregunta abierta, mensaje final y fecha prevista de cierre. Las 12 preguntas, su escala y los avisos de anonimato y del canal ético SHALL mantenerse fijos.

#### Scenario: Borrador personalizado
- **WHEN** la consultora prepara y personaliza una campaña en borrador
- **THEN** nadie puede responderla, no se analiza, la empresa cliente no la ve y las preguntas no se pueden modificar

#### Scenario: Texto oficial restablecido
- **WHEN** la consultora deja vacío un texto editable o vuelve a escribir el oficial
- **THEN** la campaña usa el texto oficial del cuestionario

#### Scenario: Apertura del borrador
- **WHEN** la consultora abre el borrador
- **THEN** la campaña deja de poder modificarse y empieza a recoger respuestas

### Requirement: Enlace anónimo de la campaña
El sistema SHALL crear un único enlace anónimo por campaña abierta, nunca uno por persona, y SHALL ofrecerlo para copiar, como código QR generado en el navegador y en un correo preparado en el programa de correo de la consultora, sin guardar ninguna dirección.

#### Scenario: Respuesta por enlace
- **WHEN** alguien abre el enlace de una campaña abierta y responde
- **THEN** la respuesta se guarda sin identidad ni código, y el enlace deja de funcionar al cerrar la campaña

#### Scenario: Campaña abierta sin enlace
- **WHEN** una campaña se abrió antes de que existieran los enlaces y la consultora pide su enlace
- **THEN** se crea uno, queda en la auditoría y las peticiones siguientes devuelven el mismo, sin cambiar la campaña ni sus respuestas
