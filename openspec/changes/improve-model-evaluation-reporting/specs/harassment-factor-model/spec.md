## ADDED Requirements

### Requirement: Calibración frente a un predictor de referencia
El sistema SHALL informar en el conjunto de prueba el Brier de un predictor de referencia que asigna a todos los casos la prevalencia del conjunto de entrenamiento, el Brier skill score del modelo y la probabilidad media frente a la tasa observada. Ninguno de estos cálculos SHALL ajustar parámetros con el conjunto de prueba.

#### Scenario: Modelo peor calibrado que la referencia
- **WHEN** el Brier del modelo supera al de la referencia
- **THEN** el informe y la ficha lo declaran, explican la causa conocida (por ejemplo, ponderación de clases) y advierten que las probabilidades no son estimaciones de riesgo

#### Scenario: Recalibración
- **WHEN** se decide recalibrar el modelo
- **THEN** el calibrador se ajusta solo con validación y el resultado se registra como una versión nueva del modelo

### Requirement: Subgrupos con muestra insuficiente
El sistema SHALL informar el número de casos y de positivos de cada subgrupo evaluado (España, países, sectores, tamaños, sexo y edad) y SHALL marcar como muestra insuficiente cualquier subgrupo con menos positivos que `min_positives`, sin extraer conclusiones de sus métricas.

#### Scenario: España con 13 positivos
- **WHEN** se exportan los resultados de España con 13 positivos y `min_positives` igual a 20
- **THEN** el panel los muestra con el aviso de muestra insuficiente y su intervalo, o no los muestra

### Requirement: Lectura permitida en el panel
El panel SHALL presentar el modelo por su capacidad de discriminación, sus factores asociados, su calibración, sus limitaciones y sus usos permitidos y excluidos, y SHALL no presentar probabilidades como riesgo de una persona, un área o una empresa.

#### Scenario: Consulta de la ficha del modelo
- **WHEN** se abre la ficha del modelo en el panel
- **THEN** se ven la PR-AUC frente a la línea base, el aviso de calibración y los usos excluidos, y no aparece ninguna probabilidad individual
