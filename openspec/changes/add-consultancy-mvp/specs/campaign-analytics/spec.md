## ADDED Requirements

### Requirement: Resultados por campaña
El sistema SHALL calcular para cada campaña los indicadores de las 12 preguntas y los 8 bloques del cuestionario, la participación y «No lo sé», con las mismas funciones y reglas de `pulse-indicators` y `privacy-controls`.

#### Scenario: Coherencia con el cálculo existente
- **WHEN** se calculan los resultados de una campaña desde la base de datos y desde el cálculo actual con las mismas respuestas
- **THEN** los resultados son idénticos

### Requirement: Comparación temporal agregada
El sistema SHALL comparar campañas solo con resultados agregados y publicados, sin seguir a ninguna persona entre campañas, y solo entre campañas con la misma versión del cuestionario.

#### Scenario: Evolución de una dimensión
- **WHEN** se consulta la evolución de una dimensión de la Empresa 1
- **THEN** se muestran los valores publicados de cada campaña y su diferencia en puntos, y los segmentos protegidos no aparecen en ninguna campaña

#### Scenario: Versiones de cuestionario distintas
- **WHEN** dos campañas usan versiones distintas del cuestionario
- **THEN** la comparación no se calcula y se explica el motivo

### Requirement: Segmentación protegida
El sistema SHALL segmentar los resultados por área y por las variables y cruces permitidos en la configuración de privacidad, aplicando en cada resultado la supresión y la protección por diferencia.

#### Scenario: Filtro demográfico
- **WHEN** el consultor filtra por una variable permitida
- **THEN** los segmentos por debajo del mínimo aparecen como protegidos y ningún valor oculto puede deducirse combinando filtros

### Requirement: Priorización en el backend
El sistema SHALL calcular en el backend las oportunidades de mejora prioritarias de una campaña y su relación con las preguntas del cliente, y el frontend SHALL limitarse a mostrarlas.

#### Scenario: Revisar primero
- **WHEN** se muestran las prioridades de la Empresa 1
- **THEN** el orden procede de la API y coincide en el panel, el portal y el informe
