# Spec Delta

## Purpose

Calcula indicadores agregados y anónimos del cuestionario Pulse de Ethical Strategists a partir de una definición única y versionada, con protección de grupos pequeños y sin combinar sus registros con los datos públicos.

## ADDED Requirements

### Requirement: Definición única y versionada del cuestionario
El sistema SHALL mantener una única definición versionada del cuestionario Pulse con su introducción, sus 12 preguntas, sus 8 dimensiones, las cuatro opciones de cada pregunta ordenadas de menos a más con valores 1 a 4, la opción «No lo sé» sin valor numérico, la pregunta abierta opcional y el aviso del canal ético.

#### Scenario: Cargar la versión 2
- **WHEN** se carga la definición `pulse-v2`
- **THEN** contiene 12 preguntas en 8 dimensiones, cada una con cuatro opciones ordenadas de 1 a 4 y «No lo sé», y las preguntas de frecuencia comparten exactamente las mismas etiquetas

#### Scenario: Definición incoherente
- **WHEN** una pregunta tiene un número de opciones distinto de cuatro, una dimensión desconocida o un identificador repetido
- **THEN** la carga falla identificando la pregunta afectada

### Requirement: Respuestas anónimas y validadas
El sistema SHALL aceptar respuestas con un área de una lista conocida y, para cada pregunta, un valor de 1 a 4 o «No lo sé». SHALL rechazar cualquier campo de identificación personal.

#### Scenario: Respuesta válida
- **WHEN** se recibe una respuesta con un área conocida y valores de 1 a 4 o «No lo sé» en las preguntas
- **THEN** se acepta con el origen `pulse_simulated` en el MVP

#### Scenario: Respuesta con datos identificativos o valores inválidos
- **WHEN** una respuesta incluye un campo como nombre, correo, dirección IP o identificador personal, un área desconocida o un valor fuera de 1 a 4 sin ser «No lo sé»
- **THEN** se rechaza indicando el campo afectado y no se incorpora a ningún cálculo

### Requirement: Indicador por pregunta
El sistema SHALL calcular para cada pregunta el porcentaje de fortaleza como respuestas con valor 3 o 4 sobre las respuestas válidas (valores 1 a 4) × 100, y SHALL exponer el número de respuestas válidas. Las respuestas 1 y 2 se presentan como oportunidad de mejora.

#### Scenario: Pregunta con respuestas válidas y «No lo sé»
- **WHEN** una pregunta recibe 10 respuestas: 6 con valor 3 o 4, 2 con valor 1 o 2 y 2 «No lo sé»
- **THEN** la fortaleza es 75 % (6 de 8 válidas), la oportunidad de mejora es 25 % y «No lo sé» no entra en la base

### Requirement: «No lo sé» mostrado aparte
El sistema SHALL mostrar «No lo sé» como porcentaje sobre el total de respuestas recibidas a esa pregunta, separado del indicador. El tratamiento SHALL poder cambiarse por configuración mientras el cliente no lo confirme.

#### Scenario: Proporción de «No lo sé»
- **WHEN** una pregunta recibe 10 respuestas, 2 de ellas «No lo sé»
- **THEN** se muestra «No lo sé: 20 %» junto al indicador, sin modificar el porcentaje de fortaleza

### Requirement: Indicador por dimensión
El sistema SHALL calcular el indicador de cada dimensión como el porcentaje de fortaleza sobre todas las respuestas válidas de las preguntas de esa dimensión. El método SHALL poder cambiarse por configuración mientras el cliente no lo confirme.

#### Scenario: Dimensión con dos preguntas
- **WHEN** una dimensión tiene una pregunta con 6 fortalezas de 8 válidas y otra con 2 de 4 válidas
- **THEN** el indicador de la dimensión es 66,7 % (8 de 12), no la media de los porcentajes (62,5 %)

### Requirement: Participación separada
El sistema SHALL calcular la participación como respuestas recibidas entre la plantilla del área × 100 y SHALL presentarla separada de los indicadores.

#### Scenario: Participación de un área
- **WHEN** un área de 24 personas envía 18 respuestas
- **THEN** la participación es 75 % y no altera ningún indicador

### Requirement: Mínimo de cinco respuestas
El sistema SHALL ocultar los resultados de las áreas con menos de cinco respuestas y los indicadores de pregunta y de dimensión con menos de cinco respuestas válidas, y SHALL no publicar nunca los textos de la pregunta abierta. SHALL aplicar supresión complementaria cuando un único grupo oculto pudiera deducirse por diferencia con el total. La extensión de esta regla a los cruces con otras variables, a los recuentos de la pregunta abierta y a la deducción por diferencia con varios grupos ocultos se especifica en el cambio `harden-privacy-controls`.

#### Scenario: Área con menos de cinco respuestas
- **WHEN** un área tiene 3 respuestas
- **THEN** sus indicadores, su «No lo sé» y sus textos abiertos no se publican, y se indica que el grupo es demasiado pequeño

#### Scenario: Riesgo de deducción por diferencia
- **WHEN** solo un área queda oculta y el total de la empresa se publica
- **THEN** también se oculta la siguiente área más pequeña, para que la oculta no pueda deducirse restando

#### Scenario: Indicador con base insuficiente en un área publicable
- **WHEN** una pregunta de un área publicable tiene menos de cinco respuestas válidas
- **THEN** el indicador de esa pregunta y el de su dimensión no se publican en esa área

### Requirement: Salida agregada para el panel
El sistema SHALL producir una salida agregada que compare cada área con la media de la empresa, use el vocabulario de fortalezas y oportunidades de mejora, no incluya rankings de personas ni objetivos numéricos y no contenga respuestas individuales.

#### Scenario: Comparar un área con la empresa
- **WHEN** se genera la salida de un área publicable
- **THEN** cada indicador incluye su valor, el valor de la empresa y la diferencia en puntos, sin calificar el resultado como riesgo

#### Scenario: Ausencia de datos individuales
- **WHEN** se inspecciona la salida agregada
- **THEN** no contiene respuestas individuales, textos de grupos de menos de cinco ni campos identificativos

### Requirement: Separación del origen Pulse
El sistema SHALL identificar los registros del Pulse con su origen y SHALL impedir que se combinen con datos públicos en un mismo cálculo.

#### Scenario: Mezcla de orígenes
- **WHEN** un cálculo del Pulse recibe registros con origen público
- **THEN** falla de forma visible indicando el origen inesperado
