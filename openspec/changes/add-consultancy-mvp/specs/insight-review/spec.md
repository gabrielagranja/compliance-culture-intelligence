## ADDED Requirements

### Requirement: Hallazgos con evidencia y limitación
El sistema SHALL proponer hallazgos (insights) sobre resultados agregados publicables, cada uno con referencias a evidencias existentes (pregunta, bloque, campaña, segmento, indicador público o factor del modelo), una hipótesis redactada como posibilidad y una limitación obligatoria. SHALL verificar que cada referencia existe y corresponde a un resultado publicable antes de mostrar el hallazgo.

#### Scenario: Descenso de confianza en los canales
- **WHEN** la confianza en los canales baja respecto a la campaña anterior
- **THEN** el hallazgo propuesto cita las preguntas y campañas afectadas, formula la hipótesis como posibilidad y declara que el descenso no demuestra represalias ni identifica causas

#### Scenario: Referencia inexistente o protegida
- **WHEN** un hallazgo generado cita una evidencia inexistente o un segmento protegido
- **THEN** el hallazgo se descarta antes de mostrarse y se registra el motivo

### Requirement: Evidencia externa justificada
El sistema SHALL usar los indicadores públicos y los factores del modelo solo como contexto agregado mediante el mapa versionado de preguntas del cliente, y SHALL no aplicar el modelo a los datos de una empresa ni presentar probabilidades.

#### Scenario: Contexto del modelo
- **WHEN** un hallazgo menciona un factor asociado al acoso en OSH Pulse
- **THEN** lo presenta como asociación en datos públicos, con su fuente, sin estimar riesgo para la empresa

### Requirement: Hipótesis propuestas por un modelo de lenguaje
El sistema SHALL permitir, de forma opcional, que un modelo de lenguaje proponga hipótesis sobre un hallazgo usando solo evidencias agregadas autorizadas de la empresa seleccionada y referencias públicas pertinentes. Cada afirmación SHALL citar evidencias existentes y verificarse antes de registrarse; solo una persona SHALL incorporar una idea aceptada al hallazgo. Sin modelo SHALL mantenerse el motor determinista.

#### Scenario: Referencia válida que no respalda la afirmación
- **WHEN** el modelo cita una evidencia existente pero la afirmación habla de otro indicador, contradice la dirección o el nivel del valor, inventa cifras, atribuye causas, hace predicciones o compara la empresa con estudios públicos
- **THEN** la afirmación se rechaza, el motivo queda registrado y no puede añadirse a ningún hallazgo

#### Scenario: Idea añadida por una persona
- **WHEN** la consultora añade una idea aceptada de una ejecución
- **THEN** el hallazgo gana una versión nueva sin aprobar con esa idea entre las ideas por contrastar, con origen `llm` y el texto tomado del registro del servidor; si estaba aprobado vuelve a revisión, lo publicado no cambia y añadir la misma idea otra vez se rechaza

#### Scenario: Ejecuciones repetidas
- **WHEN** se generan ideas varias veces sobre el mismo hallazgo
- **THEN** cada ejecución queda registrada y no se crea ningún hallazgo ni borrador nuevo

#### Scenario: Modelo no disponible
- **WHEN** no hay modelo configurado o el proveedor falla
- **THEN** se conservan las hipótesis del motor estadístico y la ejecución queda registrada en modo determinista

### Requirement: Revisión humana antes de publicar
El sistema SHALL mantener cada hallazgo en estado propuesto hasta que el consultor lo apruebe, lo edite y apruebe o lo descarte. Solo los hallazgos aprobados SHALL poder convertirse en recomendaciones y publicarse; los descartados y las propuestas preliminares SHALL no ser visibles para la empresa.

#### Scenario: Hallazgo descartado
- **WHEN** el consultor descarta un hallazgo
- **THEN** no aparece en el portal corporativo ni en el informe, y la decisión queda en el registro de auditoría

#### Scenario: Propuesta de descarte
- **WHEN** una persona colaboradora propone descartar un hallazgo
- **THEN** debe justificarlo, el hallazgo pasa a descarte propuesto y solo la persona con permiso de aprobación puede descartarlo de forma definitiva o reabrirlo

#### Scenario: Edición del consultor
- **WHEN** el consultor edita la redacción y aprueba
- **THEN** se publica la versión editada y se conserva la propuesta original solo para el consultor

### Requirement: Recomendaciones y plan de acción
El sistema SHALL permitir al consultor convertir hallazgos aprobados en recomendaciones y acciones con responsable, prioridad, plazo y estado. Los cambios de una acción SHALL registrarse como revisiones con autor, fecha y nota, sin crear versiones del hallazgo ni devolverlo a revisión.

#### Scenario: Acción a partir de una recomendación
- **WHEN** el consultor crea una acción desde una recomendación aprobada
- **THEN** la acción queda vinculada a la recomendación y a sus evidencias

#### Scenario: Seguimiento de una acción
- **WHEN** el consultor cambia el responsable, la prioridad, el plazo o el estado de una acción
- **THEN** se guarda una revisión nueva en el registro de auditoría, el hallazgo aprobado no cambia y las acciones abiertas con el plazo vencido se señalan como vencidas

#### Scenario: Recomendación no aprobada
- **WHEN** se intenta crear una acción desde un hallazgo no aprobado o desde una recomendación inexistente en la versión aprobada
- **THEN** la acción se rechaza
