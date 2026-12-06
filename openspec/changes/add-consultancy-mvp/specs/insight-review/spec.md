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

### Requirement: Revisión humana antes de publicar
El sistema SHALL mantener cada hallazgo en estado propuesto hasta que el consultor lo apruebe, lo edite y apruebe o lo descarte. Solo los hallazgos aprobados SHALL poder convertirse en recomendaciones y publicarse; los descartados y las propuestas preliminares SHALL no ser visibles para la empresa.

#### Scenario: Hallazgo descartado
- **WHEN** el consultor descarta un hallazgo
- **THEN** no aparece en el portal corporativo ni en el informe, y la decisión queda en el registro de auditoría

#### Scenario: Edición del consultor
- **WHEN** el consultor edita la redacción y aprueba
- **THEN** se publica la versión editada y se conserva la propuesta original solo para el consultor

### Requirement: Recomendaciones y plan de acción
El sistema SHALL permitir al consultor convertir hallazgos aprobados en recomendaciones y acciones con responsable, prioridad y plazo.

#### Scenario: Acción a partir de una recomendación
- **WHEN** el consultor crea una acción desde una recomendación aprobada
- **THEN** la acción queda vinculada a la recomendación y a sus evidencias
