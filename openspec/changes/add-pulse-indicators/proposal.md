# Propuesta

## Por qué

Ethical Strategists ha entregado la versión 2 del cuestionario Pulse (3 de diciembre de 2026) con sus reglas de cálculo y de diseño. Sustituye las afirmaciones de acuerdo y desacuerdo por cuatro opciones propias por pregunta, ordenadas de menos a más, para evitar el sesgo de aquiescencia detectado en los datos de Malasia. El repositorio tiene dos copias del borrador anterior en el frontend (escala 1–5, favorable 4–5 y dimensión como media de porcentajes por pregunta) y ningún cálculo del Pulse en el backend. Hace falta una definición única y versionada del cuestionario y un cálculo de indicadores que aplique las reglas del cliente, incluido el umbral mínimo de cinco, antes de que ningún dato llegue al navegador.

## Qué cambia

- Incorporar el cuestionario Pulse v2 como **definición única versionada**, legible por Python y por el frontend: introducción, 12 preguntas en 8 dimensiones del modelo de Kaptein, cuatro opciones por pregunta con valores 1 a 4, «No lo sé» aparte, escala de frecuencia compartida, pregunta abierta opcional y aviso del canal ético.
- Validar las respuestas del Pulse: valores 1 a 4 o «No lo sé», área como único dato de contexto y ningún identificador personal.
- Calcular, para la empresa y para cada área:
  - el indicador por pregunta, como porcentaje de fortaleza (opciones 3 y 4) sobre las respuestas válidas;
  - «No lo sé» aparte, como porcentaje sobre las respuestas recibidas a esa pregunta;
  - el indicador por dimensión, como porcentaje de fortaleza sobre todas las respuestas válidas de sus preguntas;
  - la participación como dato separado.
- Aplicar el umbral mínimo de cinco respuestas a áreas, cruces y pregunta abierta, con supresión complementaria cuando un grupo oculto pudiera deducirse por diferencia.
- Producir una salida agregada para el panel que compare cada área con la media de la empresa, use el vocabulario de fortalezas y oportunidades de mejora y no incluya rankings de personas ni objetivos numéricos.
- Trabajar en el MVP con registros simulados de Pulse, siempre identificados con el origen `pulse_simulated` y nunca combinados con los datos públicos.
- Mantener configurables las dos reglas que el cliente aún debe confirmar: el tratamiento de «No lo sé» y el método del indicador por dimensión.

## Capacidades

### Capacidades nuevas

- `pulse-indicators`: definición versionada del cuestionario Pulse, validación de respuestas anónimas, indicadores agregados por pregunta y dimensión, participación, protección de grupos pequeños y salida agregada para el panel.

### Capacidades modificadas

- Ninguna especificación canónica. El cambio en curso `add-pulse-frontend` deberá leer la definición única y los agregados de esta capacidad en lugar de sus copias del borrador anterior. Esa adaptación se registra como tarea de integración.

## Impacto

El cambio añade la definición del cuestionario al repositorio, un módulo Python de cálculo del Pulse, un generador de registros simulados y sus pruebas. No añade dependencias. No modifica la ingesta de fuentes públicas, cuyo origen sigue separado del Pulse. El frontend deberá sustituir sus copias del borrador (`frontend/pulse.js` y `frontend/react/src/questionnaire.json`) y sus criterios provisionales de cálculo. El piloto con datos reales queda fuera del MVP, conforme a la gobernanza. Antes de cualquier uso real, el cliente hará una prueba previa con 5 o 6 personas: si cambia algún texto, la estructura de 12 preguntas, 8 dimensiones y cuatro opciones más «No lo sé» se mantiene.
