## ADDED Requirements

### Requirement: Navegación entre vistas del prototipo
El prototipo SHALL permitir consultar resumen, fuentes y asistente mediante enlaces, identificar la vista activa y conservar una única vista visible.

#### Scenario: Abrir un enlace directo
- **WHEN** se abre `#fuentes`
- **THEN** se muestra la vista de fuentes y su enlace indica la ubicación actual

#### Scenario: Cerrar el menú con teclado
- **WHEN** se pulsa Escape dentro del menú expandido
- **THEN** el menú se cierra y el foco vuelve al botón de menú

#### Scenario: Saltar al contenido
- **WHEN** se activa el enlace de salto
- **THEN** el foco pasa al contenido conservando la vista abierta

### Requirement: Estado fiel a la evidencia disponible
El prototipo SHALL identificar los datasets como candidatos y mantener pendientes los resultados y las consultas que todavía no tienen un servicio conectado.

#### Scenario: Revisar indicadores antes de seleccionar una fuente
- **WHEN** se consulta el resumen sin fuente validada
- **THEN** se presenta un estado sin datos y una acción para revisar las fuentes

#### Scenario: Filtrar candidatos por acceso
- **WHEN** se selecciona acceso pendiente
- **THEN** solo se muestra el candidato con acceso pendiente y se actualiza el contador accesible

#### Scenario: Consultar el asistente pendiente
- **WHEN** se abre la vista del asistente
- **THEN** se informa de los documentos y del servicio pendientes y el formulario permanece desactivado
