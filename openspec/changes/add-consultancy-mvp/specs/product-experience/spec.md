## ADDED Requirements

### Requirement: Experiencia por roles
La aplicación SHALL organizar la navegación según el trabajo de cada rol: cartera y empresas para el consultor, resultados publicados para el usuario corporativo y el Pulse para el empleado.

#### Scenario: Recorrido del consultor
- **WHEN** el consultor entra en la aplicación
- **THEN** ve su cartera, elige la Empresa 1 y accede a campañas, evolución, segmentación, hallazgos y publicación

### Requirement: Identidad visual
La interfaz SHALL conservar de la identidad existente solo el logotipo de Ethical Strategists, Dot y la paleta corporativa, y SHALL usar los activos de marca únicamente cuando su publicación esté autorizada según `docs/design/autorizacion-activos-marca.md`.

#### Scenario: Activo sin autorización
- **WHEN** se propone incorporar un activo de marca nuevo
- **THEN** no se añade al repositorio hasta que su autorización quede registrada

### Requirement: Accesibilidad y visualización
La interfaz SHALL cumplir los criterios WCAG 2.2 AA verificables y SHALL acompañar cada gráfico de una alternativa textual o tabular con los mismos datos.

#### Scenario: Gráfico de evolución
- **WHEN** se muestra la evolución de una dimensión
- **THEN** existe una tabla equivalente accesible con teclado y lector de pantalla

### Requirement: Dot como identidad del Copilot
La aplicación SHALL usar Dot como identidad visual del Copilot solo si Ethical Strategists confirma ese uso frente a la restricción vigente, y nunca SHALL mostrarlo junto a resultados sensibles, acoso o denuncias.

#### Scenario: Uso no confirmado
- **WHEN** la confirmación de marca no está registrada
- **THEN** el Copilot usa una identidad neutra
