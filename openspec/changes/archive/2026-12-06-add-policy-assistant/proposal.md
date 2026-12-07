# Propuesta

## Por qué

El MVP debe demostrar que un asistente de IA puede responder preguntas sobre políticas internas de ejemplo citando la fuente que respalda cada respuesta y absteniéndose cuando la documentación no basta. Esta capacidad no depende del dataset de encuestas, cuya selección sigue pendiente. Especificarla ahora permite acordar con Ethical Strategists las políticas y las preguntas de evaluación mientras se cierra la fuente de datos, y reparte mejor las tres semanas del proyecto.

## Qué cambia

- Introducir un corpus de entre dos y cinco políticas de ejemplo, marcadas como ficticias, versionadas y divididas en secciones con identificadores estables que permitan citarlas.
- Responder preguntas en lenguaje natural usando solo ese corpus, e incluir en cada respuesta al menos una cita a la política y la sección que la respaldan.
- Comprobar las citas antes de mostrar la respuesta. Una cita que no corresponda a una sección recuperada del corpus invalida la respuesta.
- Abstenerse, explicando el motivo, cuando no haya evidencia suficiente en el corpus o cuando la pregunta esté fuera del alcance del MVP: asesoramiento jurídico, juicios de conformidad normativa, casos individuales, uso disciplinario o denuncias.
- Definir un conjunto de evaluación versionado con al menos diez consultas, incluidas preguntas sin respaldo documental. Cada consulta indica si se espera una respuesta o una abstención y qué citas se esperan.
- Ejecutar la evaluación de forma reproducible y registrar su resultado para revisarlo con Ethical Strategists y presentarlo a Factoría F5.
- Mantener separados el corpus de políticas y los datos de encuesta: el asistente no consulta microdatos, indicadores ni registros de Pulse.
- Dejar sin fijar en esta fase el proveedor o modelo de lenguaje y el contenido definitivo de las políticas, que dependen de decisiones pendientes de Factoría F5 y Ethical Strategists.

## Capacidades

### Capacidades nuevas

- `policy-assistant`: corpus de políticas de ejemplo, recuperación de evidencia, respuestas con citas verificadas, abstención y evaluación reproducible del asistente documental.

### Capacidades modificadas

- Ninguna.

## Impacto

El cambio añade un corpus de políticas ficticias al repositorio, un módulo de recuperación y respuesta, un conjunto de evaluación y su ejecutor. Requiere un cliente para el modelo de lenguaje elegido; su credencial se leerá de variables de entorno y no se guardará en el repositorio. Las pruebas automáticas no deben depender de una API de IA ni de credenciales, de modo que la verificación documentada en `README.md` siga funcionando sin secretos. No modifica la ingesta de encuestas, el contrato de datos ni los indicadores.
