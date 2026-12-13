## ADDED Requirements

### Requirement: Portal con resultados publicados
El portal corporativo SHALL mostrar a los usuarios de una empresa solo los resultados, hallazgos, recomendaciones y acciones que el consultor haya publicado para esa empresa.

#### Scenario: Contenido no publicado
- **WHEN** existe un hallazgo aprobado pero no publicado
- **THEN** el usuario corporativo no lo ve

#### Scenario: Portal de solo lectura
- **WHEN** el usuario corporativo intenta cualquier operación de escritura
- **THEN** se deniega, y el portal solo muestra instantáneas publicadas, nunca resultados calculados en ese momento

#### Scenario: Plan de acción publicado
- **WHEN** Alejandro aprueba y publica una revisión de un plan de acción cuyo hallazgo está publicado
- **THEN** la empresa ve esa revisión, y los cambios internos posteriores no la modifican hasta que se apruebe y publique otra

#### Scenario: Resultados seleccionados
- **WHEN** Alejandro publica una selección de dimensiones de una campaña, con su evolución
- **THEN** la empresa ve solo esas dimensiones, con las áreas protegidas reducidas a su estado

#### Scenario: Consulta por área
- **WHEN** la empresa filtra los resultados publicados por área
- **THEN** solo puede elegir áreas publicadas, las áreas pequeñas llevan aviso de cautela y la evolución de un área protegida en alguna campaña no se muestra

#### Scenario: Sin contenido publicado
- **WHEN** una evaluación no tiene resultados, conclusiones, plan o informe publicados
- **THEN** cada apartado lo indica sin mostrar valores

### Requirement: Informe aprobado descargable
El sistema SHALL generar un informe versionado a partir del contenido publicado de una campaña y SHALL permitir descargar solo versiones aprobadas por el consultor.

#### Scenario: Descarga del informe
- **WHEN** el usuario corporativo descarga el informe de la campaña de noviembre
- **THEN** recibe la última versión aprobada, con su fecha, sus fuentes y sus limitaciones, sin contenido no publicado

#### Scenario: Informe sin aprobar
- **WHEN** el informe de una campaña está en borrador
- **THEN** no aparece como descargable en el portal
