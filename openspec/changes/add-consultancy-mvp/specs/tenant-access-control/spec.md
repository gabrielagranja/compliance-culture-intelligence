## ADDED Requirements

### Requirement: Roles
El sistema SHALL distinguir al menos tres roles: consultor de Ethical Strategists, con acceso a su cartera de empresas; usuario corporativo, con acceso solo a los resultados publicados de su empresa; y empleado, que solo responde el Pulse de una campaña abierta.

#### Scenario: Usuario corporativo
- **WHEN** un usuario corporativo de la Empresa 1 abre la aplicación
- **THEN** solo ve los resultados, recomendaciones e informes publicados de la Empresa 1

### Requirement: Aislamiento entre empresas en el servidor
El sistema SHALL autorizar cada consulta en la API y en el acceso a datos según la empresa del usuario, no solo ocultando elementos en la interfaz.

#### Scenario: Identificador manipulado
- **WHEN** un usuario de la Empresa 2 pide por la API un recurso de la Empresa 1 cambiando el identificador
- **THEN** la API lo deniega sin revelar si el recurso existe

#### Scenario: Prueba automática de fugas
- **WHEN** se ejecuta la batería de aislamiento sobre todas las rutas que devuelven datos de empresa
- **THEN** ninguna ruta devuelve datos de otra empresa

### Requirement: Identidad de demostración explícita
El sistema SHALL identificar como identidad de demostración cualquier mecanismo de selección de usuario del MVP y SHALL no presentarlo como autenticación de producción.

#### Scenario: Selector de usuario de la demo
- **WHEN** se usa el selector de usuario
- **THEN** la interfaz indica que es una identidad de demostración

### Requirement: Registro de auditoría
El sistema SHALL registrar las acciones administrativas y de revisión (aprobar, descartar, editar y publicar), con quién, cuándo y sobre qué recurso, sin registrar respuestas individuales.

#### Scenario: Publicación de un informe
- **WHEN** el consultor publica un informe
- **THEN** queda un registro de auditoría con el usuario, la fecha, la empresa y la versión publicada

### Requirement: Sin entrenamiento con datos de clientes
El sistema SHALL no usar datos de empresas clientes para entrenar, reentrenar ni ajustar modelos compartidos.

#### Scenario: Entrenamiento del modelo
- **WHEN** se ejecuta el entrenamiento
- **THEN** solo admite fuentes públicas aprobadas y falla con cualquier origen de cliente o sintético
