## ADDED Requirements

### Requirement: Reglas de privacidad centralizadas
El sistema SHALL definir en una única configuración del backend el mínimo de respuestas válidas para publicar (vigente: 5), el tamaño de área que genera alerta (vigente: 10) y las combinaciones de variables que se permite cruzar. Los clientes SHALL recibir esos valores del backend y no fijarlos en su código. Cambiar un valor SHALL requerir una decisión aprobada y registrada.

#### Scenario: Interfaz que explica una supresión
- **WHEN** el frontend muestra el motivo de un grupo protegido
- **THEN** el mínimo que cita procede de la respuesta del backend, no de un literal del frontend

#### Scenario: Umbral de publicación pendiente
- **WHEN** se consulta la configuración antes de que Ethical Strategists fije el umbral definitivo
- **THEN** el mínimo de publicación vale 5 y la configuración lo identifica como pendiente de decisión

### Requirement: Alerta de áreas pequeñas
El sistema SHALL avisar al consultor cuando un área tenga una plantilla inferior a 10 personas, para que valore agruparla. La alerta SHALL ser independiente de la supresión y no SHALL publicar ni ocultar resultados por sí misma.

#### Scenario: Área de ocho personas
- **WHEN** una campaña incluye un área con plantilla 8
- **THEN** el consultor ve una alerta de agrupación y los resultados del área siguen sujetos solo a las reglas de supresión

### Requirement: Supresión de segmentos pequeños
El sistema SHALL ocultar cualquier resultado de un segmento (área, variable de segmentación, cruce permitido o campaña) con menos respuestas válidas que el mínimo de publicación, y cualquier indicador de pregunta o dimensión cuya base válida sea inferior al mínimo.

#### Scenario: Segmento por debajo del mínimo
- **WHEN** un segmento tiene 4 respuestas válidas con un mínimo de 5
- **THEN** no se publica ningún indicador, porcentaje ni conteo del segmento y se indica el motivo

### Requirement: Protección frente a la deducción por diferencia
El sistema SHALL garantizar que ningún resultado oculto pueda reconstruirse restando resultados publicados. Cuando la suma de los segmentos ocultos de una misma variable sea positiva e inferior al mínimo, SHALL ocultar además los segmentos publicables más pequeños hasta que la suma oculta alcance el mínimo o no quede ninguno publicado. La misma regla SHALL aplicarse a las respuestas válidas de cada pregunta y a las comparaciones entre filtros y campañas.

#### Scenario: Dos áreas pequeñas
- **WHEN** una empresa tiene áreas con 10, 2 y 2 respuestas y se publica el total
- **THEN** también se oculta el área de 10, porque el total menos lo publicado revelaría un grupo de 4

#### Scenario: Pregunta con base insuficiente en una sola área
- **WHEN** una pregunta tiene base suficiente en la empresa y en todas las áreas publicables salvo una
- **THEN** se suprime también ese valor en otra área o en el total, de modo que el valor oculto no se deduzca por diferencia

#### Scenario: Comprobación sistemática
- **WHEN** se ejecutan las pruebas de propiedades sobre conjuntos sintéticos aleatorios
- **THEN** ninguna combinación de resultados publicados permite reconstruir un grupo oculto de menos del mínimo

### Requirement: Protección de la pregunta abierta
El sistema SHALL no publicar los textos de la pregunta abierta en el MVP y SHALL publicar el número de comentarios de un segmento solo cuando sea igual o superior al mínimo de publicación.

#### Scenario: Pocos comentarios en un área publicable
- **WHEN** un área publicable tiene 3 comentarios con un mínimo de 5
- **THEN** la salida no incluye ese recuento

### Requirement: Aplicación en el servidor
El sistema SHALL aplicar estas reglas en el backend antes de devolver cualquier resultado, de forma que el cliente nunca reciba conteos ni indicadores de grupos protegidos.

#### Scenario: Petición directa a la API
- **WHEN** un cliente pide por la API el resultado de un segmento protegido
- **THEN** la respuesta contiene solo el estado protegido y su motivo
