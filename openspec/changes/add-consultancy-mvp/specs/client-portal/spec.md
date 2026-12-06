## ADDED Requirements

### Requirement: Portal con resultados publicados
El portal corporativo SHALL mostrar a los usuarios de una empresa solo los resultados, hallazgos, recomendaciones y acciones que el consultor haya publicado para esa empresa.

#### Scenario: Contenido no publicado
- **WHEN** existe un hallazgo aprobado pero no publicado
- **THEN** el usuario corporativo no lo ve

### Requirement: Informe aprobado descargable
El sistema SHALL generar un informe versionado a partir del contenido publicado de una campaña y SHALL permitir descargar solo versiones aprobadas por el consultor.

#### Scenario: Descarga del informe
- **WHEN** el usuario corporativo descarga el informe de la campaña de noviembre
- **THEN** recibe la última versión aprobada, con su fecha, sus fuentes y sus limitaciones, sin contenido no publicado

#### Scenario: Informe sin aprobar
- **WHEN** el informe de una campaña está en borrador
- **THEN** no aparece como descargable en el portal
