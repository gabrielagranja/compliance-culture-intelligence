## ADDED Requirements

### Requirement: Navegación entre vistas
La aplicación SHALL permitir abrir cada vista mediante un enlace con hash, indicar la vista activa a las tecnologías de apoyo, mantener una única vista visible y ofrecer un enlace para saltar al contenido.

#### Scenario: Abrir un enlace directo
- **WHEN** se abre `#resultados`
- **THEN** se muestra la vista de resultados, su enlace tiene `aria-current` y el foco pasa a su encabezado principal

#### Scenario: Saltar al contenido
- **WHEN** se activa el enlace de salto
- **THEN** el foco pasa al contenido principal sin cambiar de vista

### Requirement: Recorrido local del Pulse
La aplicación SHALL presentar las 12 preguntas del cuestionario versionado compartido con el backend, con sus cuatro opciones de 1 a 4 y «No lo sé», en bloques con errores identificables antes de avanzar. SHALL conservar las respuestas al retroceder, mantenerlas solo en memoria, incluir el aviso del canal ético y borrarlas al finalizar sin enviarlas por la red.

#### Scenario: Avanzar con preguntas sin responder
- **WHEN** se intenta avanzar con una pregunta sin respuesta
- **THEN** la vista permanece en el bloque, enumera el error y le da el foco; al responder, el resumen se actualiza

#### Scenario: Retroceder a un bloque anterior
- **WHEN** se vuelve a un bloque ya respondido
- **THEN** las opciones seleccionadas siguen marcadas

#### Scenario: Finalizar la prueba
- **WHEN** se completa y finaliza el recorrido
- **THEN** se borran las respuestas y el comentario, y la confirmación no afirma ningún envío

#### Scenario: Texto abierto
- **WHEN** se escribe marcado HTML en la pregunta abierta
- **THEN** se muestra como texto y no aparece en los resultados

### Requirement: Resultados agregados y protegidos
La vista de resultados SHALL leer la salida agregada que calcula el backend, identificar los datos como simulados, separar fortaleza, «No lo sé» y participación, mostrar las ocho dimensiones y explicar los criterios de cálculo. SHALL mostrar el motivo de protección de un grupo sin conteos ni porcentajes, y un estado vacío que no sustituya la ausencia de datos por cero.

#### Scenario: Grupo protegido
- **WHEN** se selecciona un área suprimida
- **THEN** se muestra el motivo (grupo pequeño o supresión complementaria) sin ningún indicador del área

#### Scenario: Sin resultados
- **WHEN** no hay resultados para la selección
- **THEN** se muestra un estado vacío explicativo

### Requirement: Estado fiel a la evidencia
La aplicación SHALL mostrar el estado de cada fuente pública (disponible, no aprobada o validación fallida) sin indicadores cuando no esté disponible, y SHALL activar el formulario del asistente solo cuando el servicio documental esté configurado, descartando cualquier respuesta sin citas.

#### Scenario: Fuente no aprobada
- **WHEN** la exportación del panel marca una fuente como no aprobada
- **THEN** la vista lo explica y no muestra ningún indicador de esa fuente

#### Scenario: Respuesta del asistente sin citas
- **WHEN** el servicio devuelve una respuesta sin citas
- **THEN** la interfaz la descarta y permite reintentar

### Requirement: Afirmaciones verificables
La aplicación SHALL presentar como disponible en la demo solo las capacidades implementadas y verificadas, e identificar las demás como previstas.

#### Scenario: Capacidad parcial
- **WHEN** una capacidad solo existe para una parte de los datos (por ejemplo, el control de calidad solo para la fuente de Malasia)
- **THEN** el texto delimita esa parte o la marca como prevista
