## ADDED Requirements

### Requirement: Recorrido de prueba del Pulse
La interfaz SHALL mostrar el borrador versionado de doce preguntas propias en ocho dimensiones, permitir seleccionar un área ficticia y responder 1–5 o «No lo sé», conservar las respuestas al retroceder y presentar errores identificables antes de avanzar.

#### Scenario: Continuar con preguntas sin respuesta
- **WHEN** se intenta avanzar con una afirmación sin seleccionar
- **THEN** la vista permanece en el bloque, identifica el error y enfoca su resumen

#### Scenario: Responder con desconocimiento
- **WHEN** se selecciona «No lo sé»
- **THEN** la respuesta cuenta como completada para el progreso del formulario

#### Scenario: Revisar respuestas previas
- **WHEN** se vuelve a un bloque anterior
- **THEN** las opciones seleccionadas siguen marcadas

### Requirement: Estado local y confirmación veraz
El prototipo SHALL identificar el uso de respuestas ficticias, mantenerlas únicamente en memoria y borrarlas al finalizar. SHALL incluir el aviso de canal ético y mantener independiente el fixture del panel.

#### Scenario: Finalizar una prueba
- **WHEN** se completan las doce afirmaciones y se finaliza la prueba
- **THEN** se borran las respuestas y se muestra una confirmación local que no afirma un envío al servidor

#### Scenario: Añadir texto opcional
- **WHEN** se escribe un ejemplo en la pregunta abierta
- **THEN** permanece en memoria, no se interpreta como HTML y no aparece en los resultados agregados

### Requirement: Resultados de demostración contextualizados
El panel SHALL identificar los datos ficticios, separar favorabilidad, desconocimiento y participación, mostrar las ocho dimensiones y explicitar los criterios provisionales de cálculo.

#### Scenario: Leer una dimensión del fixture
- **WHEN** se selecciona toda la empresa u otra área publicable
- **THEN** se muestran los porcentajes de la dimensión y la referencia de empresa con origen simulado y denominadores de participación explícitos

#### Scenario: No disponer de resultados
- **WHEN** se selecciona el escenario sin resultados
- **THEN** se muestra un estado vacío explicativo sin sustituir la ausencia de datos por cero

### Requirement: Demostración de supresión de grupos
El panel SHALL ocultar los datos de grupos menores de cinco y aplicar supresión complementaria cuando exista un único grupo oculto que pueda aislarse por diferencia.

#### Scenario: Seleccionar un área protegida
- **WHEN** se selecciona un área suprimida
- **THEN** se muestra el motivo sin conteos, porcentajes ni indicadores del área

#### Scenario: Proteger una dimensión con base insuficiente
- **WHEN** alguna pregunta de una dimensión tiene menos de cinco respuestas válidas
- **THEN** el porcentaje favorable de la dimensión no se publica
