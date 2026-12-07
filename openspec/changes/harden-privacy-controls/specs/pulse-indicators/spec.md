## MODIFIED Requirements

### Requirement: Mínimo de cinco respuestas
El sistema SHALL ocultar cualquier resultado basado en menos respuestas válidas que el mínimo de publicación vigente (5), incluidas las áreas, los cruces permitidos entre área y otra variable, los indicadores de pregunta y dimensión y los recuentos de la pregunta abierta, cuyos textos no se publican. SHALL aplicar la protección frente a la deducción por diferencia de `privacy-controls` con uno o varios grupos ocultos.

#### Scenario: Área con menos de cinco respuestas
- **WHEN** un área tiene 3 respuestas
- **THEN** sus indicadores, su «No lo sé» y sus recuentos de comentarios no se publican, y se indica que el grupo es demasiado pequeño

#### Scenario: Riesgo de deducción por diferencia
- **WHEN** una o varias áreas quedan ocultas con una suma inferior al mínimo y el total se publica
- **THEN** se oculta también la siguiente área más pequeña, para que la suma de las ocultas no pueda deducirse restando

#### Scenario: Indicador con base insuficiente en un área publicable
- **WHEN** una pregunta de un área publicable tiene menos de cinco respuestas válidas
- **THEN** el indicador de esa pregunta y el de su dimensión no se publican en esa área, y se aplica la protección por diferencia a esa pregunta
