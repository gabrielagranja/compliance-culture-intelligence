## ADDED Requirements

### Requirement: Navegación entre vistas del prototipo
El prototipo SHALL permitir consultar resumen, Pulse, resultados, fuentes y asistente mediante enlaces, identificar la vista activa y conservar una única vista visible.

#### Scenario: Abrir un enlace directo
- **WHEN** se abre `#fuentes`
- **THEN** se muestra la vista de fuentes y su enlace indica la ubicación actual

#### Scenario: Abrir las vistas de escucha
- **WHEN** se abre `#pulse` o `#resultados`
- **THEN** se muestra la vista solicitada y su enlace indica la ubicación actual

#### Scenario: Cerrar el menú con teclado
- **WHEN** se pulsa Escape dentro del menú expandido
- **THEN** el menú se cierra y el foco vuelve al botón de menú

#### Scenario: Saltar al contenido
- **WHEN** se activa el enlace de salto
- **THEN** el foco pasa al contenido conservando la vista abierta

### Requirement: Estado fiel a la evidencia disponible
El prototipo SHALL mostrar el estado documentado de cada fuente, identificar los resultados simulados y mantener desactivadas las consultas sin un servicio conectado.

#### Scenario: Consultar fuentes con distinto estado
- **WHEN** se revisan las fuentes
- **THEN** Malasia figura como base del pipeline, Rumanía como alternativa y OSH Pulse como contexto pendiente de descarga autorizada para el proyecto

#### Scenario: Filtrar candidatos por acceso
- **WHEN** se selecciona acceso pendiente
- **THEN** solo se muestra el candidato con acceso pendiente y se actualiza el contador accesible

#### Scenario: Consultar el asistente pendiente
- **WHEN** se abre la vista del asistente
- **THEN** se informa de los documentos y del servicio pendientes y el formulario permanece desactivado
