## ADDED Requirements

### Requirement: Integridad del archivo evaluado
El sistema SHALL registrar en la evaluación de cada fuente aprobada el SHA-256 del archivo revisado y SHALL negarse a cargar o calcular indicadores con un archivo cuyo hash no coincida.

#### Scenario: Archivo coincidente
- **WHEN** se carga el archivo cuyo SHA-256 coincide con el de la evaluación aprobada
- **THEN** la carga continúa y el registro de carga incluye el hash comprobado

#### Scenario: Archivo distinto con evaluación aprobada
- **WHEN** se carga un archivo con otro hash usando el manifiesto y la evaluación aprobados
- **THEN** el comando termina con código 1, muestra los dos hashes y no escribe capa validada ni indicadores

#### Scenario: Evaluación sin hash
- **WHEN** una evaluación aprobada no declara el hash del archivo
- **THEN** la carga falla indicando que falta la evidencia de integridad
