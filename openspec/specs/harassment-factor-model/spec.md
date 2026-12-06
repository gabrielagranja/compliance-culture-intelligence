# harassment-factor-model Specification

## Purpose

Entrena y evalúa de forma reproducible un clasificador de la exposición declarada a acoso o intimidación en OSH Pulse 2025, para identificar en agregado las condiciones de trabajo asociadas, sin puntuar ni señalar a personas.

## Requirements

### Requirement: Datos de entrenamiento definidos y trazables
El sistema SHALL entrenar solo con la capa validada de una fuente aprobada, restringida a las personas asalariadas, con la variable objetivo `b1_3` (1 = sí, 2 = no). SHALL excluir los casos con «No sabe» en la variable objetivo y registrar la versión de datos utilizada.

#### Scenario: Preparación del conjunto
- **WHEN** se prepara el conjunto a partir de la capa validada de `osh_pulse_2025`
- **THEN** contiene solo asalariados con respuesta sí o no en `b1_3` y el registro indica la referencia de datos, el número de casos y la prevalencia

#### Scenario: Fuente no aprobada
- **WHEN** la fuente no está aprobada
- **THEN** el entrenamiento no se ejecuta e indica el motivo

### Requirement: Variables de entrada sin atributos protegidos
El sistema SHALL usar como variables de entrada solo condiciones del trabajo y de la organización declaradas en la configuración, más el país (`isocntry`) como variable de contexto, cuyo efecto se interpreta como diferencia entre países y no como condición de trabajo. SHALL excluir el sexo, la edad, el origen migrante, los identificadores y los pesos, y SHALL fallar si alguna de ellas aparece como variable de entrada.

#### Scenario: Atributo protegido en la configuración
- **WHEN** la configuración incluye `d2`, `d1r1` o `dx8` como variable de entrada
- **THEN** el entrenamiento falla identificando la variable no permitida

### Requirement: Partición sin fugas de información
El sistema SHALL separar entrenamiento, validación y prueba antes de cualquier ajuste, de forma estratificada por la variable objetivo y el país y con una semilla fija. Cualquier transformación aprendida de los datos SHALL ajustarse solo con el conjunto de entrenamiento.

#### Scenario: Partición reproducible
- **WHEN** se ejecuta dos veces la partición con la misma versión de datos y la misma semilla
- **THEN** los tres conjuntos contienen exactamente los mismos casos y no comparten ninguno

#### Scenario: Conjunto de prueba reservado
- **WHEN** se ajustan hiperparámetros o se elige el umbral de decisión
- **THEN** solo se usan los conjuntos de entrenamiento y validación, y el de prueba se evalúa una única vez al final

### Requirement: Comparación con una línea base
El sistema SHALL entrenar y evaluar una línea base trivial, una regresión logística y al menos un modelo basado en árboles, con la misma partición y las mismas métricas.

#### Scenario: Modelo que no supera la línea base
- **WHEN** un modelo no supera la PR-AUC de la línea base en validación
- **THEN** el informe lo indica explícitamente y ese modelo no se selecciona

### Requirement: Métricas adecuadas al desbalance
El sistema SHALL informar en el conjunto de prueba la PR-AUC como métrica principal, la ROC-AUC, la puntuación de Brier, la curva de calibración y la precisión, el *recall* y el F1 con el umbral elegido en validación, con intervalos de confianza por *bootstrap* para la PR-AUC. SHALL informar los mismos resultados para España por separado.

#### Scenario: Informe de evaluación
- **WHEN** termina la evaluación final
- **THEN** el informe incluye la PR-AUC de validación de cada modelo candidato, todas las métricas de prueba del modelo seleccionado (el único que se evalúa en prueba), la prevalencia de referencia, el umbral y su justificación, y los resultados de España con su número de casos

### Requirement: Análisis de errores y equidad
El sistema SHALL analizar los errores por país, sector y tamaño de empresa, y SHALL informar el *recall*, la precisión y la diferencia entre probabilidad media y tasa observada por sexo y por grupo de edad, usando esos atributos solo para evaluar. Las diferencias que se comparan con un margen son las de *recall* y calibración, entre grupos con al menos `min_positives` positivos.

#### Scenario: Diferencia entre grupos
- **WHEN** el *recall* o la calibración difieren entre grupos más que el margen declarado en la configuración
- **THEN** el informe destaca la diferencia y la recoge como limitación en la ficha del modelo

### Requirement: Interpretación agregada de factores
El sistema SHALL presentar la importancia de las variables por permutación en el modelo seleccionado y los efectos de la regresión logística, describiéndolos como asociaciones y no como causas. SHALL comparar el modelo con y sin `b1_2`.

#### Scenario: Ablación de la violencia de terceros
- **WHEN** se entrena el modelo sin `b1_2`
- **THEN** el informe compara la PR-AUC de validación y de prueba del modelo sin esa variable con la del modelo completo

### Requirement: Uso agregado y ficha del modelo
El sistema SHALL generar una ficha del modelo con su uso previsto (identificar factores asociados en agregado), sus usos excluidos (puntuar, clasificar o señalar a personas, decisiones disciplinarias o aplicación a datos de empleados reales en el MVP), los datos, las métricas, la equidad y las limitaciones. No SHALL exponer predicciones individuales en el panel.

#### Scenario: Salida para el panel
- **WHEN** se genera la salida del modelo para el panel
- **THEN** contiene métricas agregadas, factores asociados y limitaciones, sin identificadores ni predicciones de casos individuales

### Requirement: Reproducibilidad
El sistema SHALL registrar la configuración, las semillas, las versiones de Python y de las librerías, la versión de datos y los resultados de cada ejecución, de modo que la misma configuración y los mismos datos reproduzcan las mismas métricas.

#### Scenario: Repetir un experimento
- **WHEN** se repite el entrenamiento con la misma configuración, los mismos datos y las mismas versiones de librerías
- **THEN** las métricas de validación y prueba coinciden
