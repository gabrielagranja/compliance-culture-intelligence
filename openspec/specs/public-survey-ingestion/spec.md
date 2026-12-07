# public-survey-ingestion Specification

## Purpose

Permite incorporar un dataset público de encuestas de forma evaluable, trazable y validada, para producir indicadores agregados reproducibles sin mezclarlo con registros simulados de Pulse.

## Requirements

### Requirement: Evaluación y selección condicionada de la fuente
El sistema SHALL evaluar cada dataset candidato por relevancia para cultura de cumplimiento, acceso reproducible, licencia de reutilización, disponibilidad de diccionario de variables y calidad de datos antes de seleccionarlo.

#### Scenario: Dataset candidato evaluado
- **WHEN** se registra un dataset candidato
- **THEN** se documentan los cinco criterios, sus evidencias y cualquier limitación identificada

#### Scenario: Criterios insuficientes
- **WHEN** falta evidencia de uno o más criterios obligatorios
- **THEN** el dataset permanece como candidato no seleccionado y no se usa para calcular indicadores

### Requirement: Registro de procedencia y transformaciones
El sistema SHALL conservar la fuente, la referencia de acceso, la licencia, la versión o fecha de consulta, las variables utilizadas y las transformaciones aplicadas al dataset seleccionado.

#### Scenario: Dataset aprobado para análisis
- **WHEN** un dataset supera la evaluación y se prepara para el análisis
- **THEN** existe un registro de procedencia que permite identificar la fuente, las variables de entrada y cada transformación realizada

### Requirement: Validación del contrato de entrada
El sistema SHALL comprobar la presencia de las columnas obligatorias y la validez de los valores según el contrato definido para el dataset antes de aceptar sus registros para el cálculo.

#### Scenario: Faltan columnas obligatorias
- **WHEN** el dataset no contiene una o más columnas obligatorias
- **THEN** la validación falla, identifica las columnas ausentes y no genera indicadores

#### Scenario: Hay valores inválidos
- **WHEN** el dataset contiene valores que no cumplen el tipo, rango o conjunto permitido
- **THEN** la validación identifica los campos y registros afectados y no incorpora esos registros al cálculo hasta aplicar una regla documentada

### Requirement: Cálculo del primer indicador agregado
El sistema SHALL calcular el primer indicador únicamente con respuestas válidas del dataset público y SHALL exponer el número de respuestas válidas usado como base del cálculo.

#### Scenario: Denominador válido disponible
- **WHEN** existen respuestas válidas y un denominador definido y válido
- **THEN** el dashboard muestra el indicador agregado, el número de respuestas válidas y el denominador utilizado

#### Scenario: Denominador no válido o ausente
- **WHEN** el dataset carece de un denominador válido para una tasa de participación
- **THEN** el dashboard muestra el número de respuestas válidas e indica explícitamente que la tasa de participación no se puede calcular

### Requirement: Separación de Pulse y dataset público
El sistema SHALL mantener los registros simulados de Pulse fuera de cualquier indicador calculado a partir del dataset público.

#### Scenario: Indicador del dataset público
- **WHEN** se solicita un indicador derivado del dataset público
- **THEN** el conjunto de registros usado contiene únicamente observaciones del dataset público validado y excluye registros simulados de Pulse

#### Scenario: Pulse disponible en el prototipo
- **WHEN** existen registros simulados de Pulse junto con datos públicos
- **THEN** ambos orígenes permanecen identificables y no se combinan silenciosamente en una agregación
