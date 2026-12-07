# Propuesta

## Por qué

Desde la decisión de alcance del 3 de diciembre de 2026, el entrenamiento y la evaluación de un modelo de aprendizaje automático son entregables obligatorios del proyecto. Con las fuentes ya aprobadas, el EDA muestra que OSH Pulse 2025 tiene el tamaño y las variables necesarios para una tarea supervisada útil para compliance: 23.878 asalariados, de los que 1.824 declaran exposición a acoso o intimidación (7,7 %), con asociaciones claras con condiciones de la organización. La fuente de Malasia (181 casos) es demasiado pequeña para entrenar y evaluar con garantías. La clasificación temática de textos queda sin corpus etiquetado disponible.

## Qué cambia

- Entrenar un **clasificador binario** de la exposición declarada a acoso o intimidación (`b1_3`) entre las personas asalariadas de OSH Pulse 2025, a partir de condiciones de la organización y del trabajo.
- Usar el modelo para identificar **qué condiciones se asocian al acoso en agregado**, nunca para puntuar, clasificar o señalar a personas.
- Separar entrenamiento, validación y prueba **antes de cualquier ajuste**, con partición estratificada y semilla fija; el conjunto de prueba solo se usa en la evaluación final.
- Comparar una **línea base trivial**, una **regresión logística** y modelos de **árboles** (*random forest* y *gradient boosting*).
- Evaluar con métricas adecuadas al desbalance (PR-AUC como principal, ROC-AUC, calibración, precisión y *recall* con un umbral justificado), con intervalos de confianza, resultados para España y análisis de errores por país, sector y tamaño.
- Comprobar la **equidad** por sexo y edad, que no son variables de entrada.
- Comparar el modelo con y sin la violencia de terceros (`b1_2`), para medir cuánto depende de esa variable.
- Registrar configuración, semillas, versiones, métricas y una **ficha del modelo** con su uso previsto, sus usos excluidos y sus limitaciones.
- Actualizar la gobernanza: el modelo deja de ser condicional y la clasificación temática de textos pasa a ser una posible ampliación.

## Capacidades

### Capacidades nuevas

- `harassment-factor-model`: preparación de datos, entrenamiento reproducible, evaluación y documentación de un clasificador de la exposición declarada a acoso, para interpretar factores asociados de forma agregada.

### Capacidades modificadas

- Ninguna.

## Impacto

El cambio añade la dependencia `scikit-learn`, un módulo de entrenamiento y evaluación, un comando `cci train`, sus pruebas y la configuración versionada de los experimentos. Los modelos, las predicciones y los informes se guardan en `data/models/`, fuera del control de versiones. Usa la capa validada de `osh_pulse_2025` y no modifica la ingesta, los indicadores ni el EDA. El panel podrá mostrar los factores asociados y las métricas en una tarea posterior de integración. Se actualiza `docs/governance.md` para reflejar la decisión de alcance. Queda pendiente confirmar con Factoría F5 que esta tarea encaja con la rúbrica.
