## ADDED Requirements

### Requirement: Preguntas propias de la campaña
El sistema SHALL permitir que la consultora añada hasta 5 preguntas propias a una campaña en borrador, de escala de acuerdo o abiertas, que se responden de forma anónima después de las 12 oficiales. Sus respuestas SHALL guardarse aparte y SHALL quedar fuera de los indicadores, la evolución y los hallazgos.

#### Scenario: Respuesta con preguntas propias
- **WHEN** una persona responde una campaña con preguntas propias
- **THEN** las de escala son obligatorias con un valor de 1 a 4 o «No lo sé», las abiertas son opcionales, y nada de la respuesta la identifica

#### Scenario: Resultados protegidos
- **WHEN** la consultora consulta las preguntas propias de una campaña cerrada
- **THEN** solo ve resultados de toda la empresa: fortaleza y «No lo sé» con al menos el mínimo de respuestas válidas y, de las abiertas, solo el número de respuestas desde el mínimo, nunca los textos

#### Scenario: Indicadores oficiales intactos
- **WHEN** se calculan los resultados oficiales de una campaña con preguntas propias
- **THEN** son los mismos que sin ellas

### Requirement: Edición de las preguntas oficiales
El sistema SHALL permitir que la consultora reformule, quite o reordene preguntas oficiales en una campaña en borrador. Una pregunta oficial modificada o quitada SHALL quedar fuera de los indicadores y de la evolución de esa campaña, y la dimensión que la contiene SHALL no calcularse.

#### Scenario: Pregunta oficial reformulada
- **WHEN** la consultora cambia el texto de una pregunta oficial y abre la campaña
- **THEN** esa pregunta y su dimensión no aparecen en indicadores, evolución, hallazgos, informe ni portal de esa campaña, y el editor lo avisa antes de abrirla

#### Scenario: Comparación entre campañas
- **WHEN** se compara una campaña con preguntas oficiales modificadas con otras campañas
- **THEN** solo se comparan las preguntas y dimensiones que se mantienen íntegras en todas
