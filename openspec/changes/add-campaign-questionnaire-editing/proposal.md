# Preguntas propias y edición de las preguntas oficiales de una campaña

## Why

Gabriela pidió el 9-12-2026 que la consultora pueda editar por completo la encuesta que envía a cada empresa: además de los textos (tarea 6.3 de `add-consultancy-mvp`), añadir preguntas propias y modificar las 12 preguntas oficiales. Gabriela confirmó ese día la conformidad de Ethical Strategists para editar las oficiales.

Las 12 preguntas oficiales sostienen los indicadores, las 8 dimensiones, la evolución entre campañas (que solo compara la misma versión del cuestionario) y los hallazgos. Una pregunta que cambia mide otra cosa. Por eso este cambio no puede mezclarla con las demás.

## What Changes

- **Preguntas propias (implementado).** Hasta 5 por campaña, de escala de acuerdo (1 a 4 o «No lo sé») o abiertas, definidas mientras la campaña es un borrador. Se responden de forma anónima después de las 12. Sus respuestas se guardan aparte y nunca entran en indicadores, evolución ni hallazgos. La consultora ve sus resultados solo para toda la empresa y con el mínimo de publicación: fortaleza y «No lo sé» con 5 o más respuestas válidas; de las abiertas, solo cuántas personas respondieron, desde 5 y sin textos.
- **Edición de las preguntas oficiales (especificado; se implementa después de la demostración del 10-12-2026).** La consultora puede reformular, quitar o reordenar preguntas oficiales en el borrador. Una pregunta oficial modificada o quitada deja de contar en los indicadores y en la evolución de esa campaña, y la dimensión que la contiene no se calcula, con la regla vigente de `harden-privacy-controls` («una dimensión solo se publica si se publican todas sus preguntas»). La campaña muestra qué preguntas y dimensiones quedan fuera antes de abrirla.

## Capabilities

### Modified Capabilities

- `pulse-indicators`: se añaden los requisitos de preguntas propias y de edición de las preguntas oficiales.

## Impact

- Preguntas propias: `src/cci/pulse_campaign.py` (tabla `custom_answers`, columna `custom_questions`), `src/cci/api.py` (`custom-results`), editor y Pulse del frontend, y sus pruebas.
- Edición de las oficiales: además, el cálculo agregado (`cci.pulse.aggregate`), la evolución (`cci.analytics`), los hallazgos, el informe y el portal, que deben excluir las preguntas modificadas. Riesgo alto para la integridad estadística: se implementa con pruebas de propiedades y fuera del plazo de la demostración.
