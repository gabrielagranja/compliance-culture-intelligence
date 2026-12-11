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
El sistema SHALL señalar, en la pantalla de acceso y en el cambio de perfil del espacio de trabajo, que la selección de perfil del MVP es un acceso sin contraseña y que no deben usarse datos reales. SHALL no presentarla como autenticación de producción: no pide contraseña ni ofrece recuperarla. Los permisos y el aislamiento entre empresas SHALL comprobarse en el servidor en cada petición, igual que con autenticación real.

#### Scenario: Selector de perfiles
- **WHEN** se muestra el selector de perfiles en la pantalla de acceso o en el menú de usuario
- **THEN** la interfaz indica «Acceso sin contraseña. No utilices datos reales.» y no muestra ningún campo de contraseña

#### Scenario: Petición con otro perfil
- **WHEN** un perfil seleccionado pide un recurso de una empresa o de un rol que no le corresponde
- **THEN** el servidor lo deniega como con autenticación real, sin depender de lo que muestre la interfaz

### Requirement: Datos reales solo con autenticación real
El sistema SHALL no tratar datos reales de empresas clientes ni de personas empleadas mientras el acceso sea la selección de perfil sin contraseña. Antes SHALL sustituirse por autenticación real con permisos por empresa y rol (H22).

#### Scenario: Uso con datos reales
- **WHEN** se propone cargar datos reales de una empresa cliente
- **THEN** el acceso sin contraseña no se acepta como control y se exige primero la autenticación real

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
