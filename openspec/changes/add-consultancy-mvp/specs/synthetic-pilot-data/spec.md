## ADDED Requirements

### Requirement: Dominios de datos separados
El sistema SHALL distinguir tres dominios de datos (públicos de investigación, sintéticos del piloto y privados de clientes), identificar el origen de cada registro y SHALL impedir que se combinen en un mismo cálculo. Los datos sintéticos SHALL usarse solo para verificar la plataforma, no para validar la capacidad predictiva del modelo.

#### Scenario: Cálculo con orígenes mezclados
- **WHEN** una consulta analítica recibe registros sintéticos y públicos
- **THEN** falla de forma visible indicando el origen inesperado

### Requirement: Base sintética reproducible y multiempresa
El sistema SHALL generar una base de datos sintética reproducible a partir de una semilla, un escenario versionado y la versión del generador, ampliando el generador existente del Pulse en lugar de crear uno paralelo. El archivo de la base SHALL quedar fuera de Git; el esquema, el escenario, la semilla y el generador SHALL versionarse.

#### Scenario: Generación repetida
- **WHEN** se genera la base dos veces con la misma semilla, escenario y versión del generador
- **THEN** el contenido es idéntico y los metadatos de generación registran los tres valores

### Requirement: Empresas de demostración
El escenario SHALL incluir la Empresa 1 completa y una Empresa 2 mínima que solo sirve para probar el aislamiento entre empresas.

#### Scenario: Estructura de la Empresa 1
- **WHEN** se inspecciona la Empresa 1
- **THEN** tiene 250 personas en 8 áreas (Operaciones 75, Comercial 55, Tecnología 35, Administración y Finanzas 30, Recursos Humanos 20, Marketing 18, Legal y Compliance 9, Dirección 8)

#### Scenario: Campañas de la Empresa 1
- **WHEN** se inspeccionan sus campañas
- **THEN** hay tres (febrero, junio y noviembre de 2026) con 180, 200 y 215 respuestas, 595 cuestionarios y 7.140 respuestas a preguntas, y participación del 72 %, 80 % y 86 %

### Requirement: Anonimato del modelo de datos
El sistema SHALL guardar las respuestas sin ninguna relación con la tabla de usuarios ni identificadores personales, y SHALL guardar la plantilla por área y campaña como total, sin registros de empleados.

#### Scenario: Inspección del esquema
- **WHEN** se revisan las claves de la tabla de respuestas
- **THEN** no existe ninguna clave hacia usuarios ni campo identificativo

### Requirement: Variables de segmentación propuestas
El sistema SHALL generar las variables de segmentación propuestas marcadas como «propuesta pendiente de ratificación», en rangos amplios. Su presencia en los datos sintéticos SHALL no implicar autorización para recogerlas de empleados reales.

#### Scenario: Variable no ratificada
- **WHEN** se consulta el catálogo de variables de segmentación
- **THEN** cada variable indica si está ratificada por Ethical Strategists o solo propuesta

### Requirement: Escenario declarado
El sistema SHALL definir en el escenario versionado la tendencia de cada dimensión entre campañas (mejora, estable o empeora) y SHALL identificar en la interfaz y en los informes que la evolución es un escenario diseñado.

#### Scenario: Presentación de la evolución
- **WHEN** se muestra la evolución entre campañas de la Empresa 1
- **THEN** la vista indica que los datos y su tendencia son sintéticos y diseñados
