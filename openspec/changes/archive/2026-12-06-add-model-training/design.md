# Diseño

> **Nota de cierre (6-12-2026).** Este diseño se conserva como registro previo a la implementación. Diferencias con lo implementado: no se calcula la prevalencia ponderada; la equidad compara con un margen el *recall* y la calibración, no la precisión; `selection_metric` del YAML no se lee (la métrica PR-AUC está fijada en `src/cci/model.py`). La calibración, el Brier de referencia y los subgrupos con muestra insuficiente se tratan en `improve-model-evaluation-reporting`.

## Contexto

OSH Pulse 2025 está aprobada y su capa validada conserva 40 variables declaradas en `sources/osh_pulse_2025/manifest.yaml`. El EDA (`cci eda`) ya describe la población del modelo: 23.878 asalariados, 1.824 casos positivos de acoso (7,7 %) y 131 «No sabe» en la variable objetivo, que quedan fuera. También muestra las asociaciones univariantes: violencia de terceros con una razón de 4,4, comunicación deficiente 2,9, falta de autonomía 2,9 y comodidad para hablar con el responsable 0,64. Y muestra una diferencia por sexo en la prevalencia (mujeres 9,0 %, hombres 6,4 %). La motivación está en `proposal.md` y los contratos observables en `specs/harassment-factor-model/spec.md`.

## Objetivos / No objetivos

**Objetivos:**

- Un experimento reproducible de principio a fin con un solo comando y una configuración versionada.
- Una comparación honesta con la línea base, con métricas adecuadas al desbalance y una evaluación final única sobre datos reservados.
- Una interpretación agregada y una ficha del modelo que dejen claro para qué no sirve.

**No objetivos:**

- Desplegar el modelo, aplicarlo a empleados reales o exponer predicciones individuales.
- Inferir causas: las asociaciones proceden de una encuesta transversal y autodeclarada.
- Optimizar al máximo el rendimiento con búsquedas extensas o *deep learning*.

## Decisiones

### 1. Configuración versionada del experimento

Un archivo `models/harassment-v1.yaml` declara:

- la fuente y la población (asalariados, `dx5a` en 2 y 3);
- la variable objetivo y sus clases;
- las variables de entrada;
- las variables solo de evaluación (`d2`, `d1r1`);
- las proporciones de la partición, las semillas y las rejillas de hiperparámetros;
- la métrica de selección y el margen de equidad.

El código valida que ninguna variable prohibida (`d2`, `d1r1`, `dx8`, `uniqid`, `w1`, `w116`, `b1_3`) aparezca como variable de entrada.

**Alternativa considerada:** parámetros dentro del código. Se descarta porque dificulta revisar y reproducir cada experimento.

### 2. Variables de entrada y codificación

Las variables de entrada son:

- riesgos psicosociales `b1_1`, `b1_2`, `b1_4`, `b1_5` y `b1_6`;
- iniciativas `e1_1`–`e1_4`;
- clima `e2_1` y `e2_2`;
- tecnologías digitales `a1_1`–`a1_6` y `a2_1`–`a2_6`;
- contexto laboral `dx5a`, `dx5b`, `dx5c`, `dx5d` (sector, completo), `dx5e`, `dx5f` y `dx6`;
- país `isocntry`.

Todas son categóricas y se codifican *one-hot* con «No sabe» (98) y «Rechazo» (99) como categorías propias, sin imputar: no responder también aporta información y así se evita aprender una imputación. Se usa `dx5d` en lugar de `nace` porque `nace` tiene 571 valores vacíos.

**Alternativa considerada:** tratar «No sabe» como faltante e imputarlo. Se descarta porque introduce supuestos y un ajuste adicional que habría que aislar del conjunto de prueba.

### 3. Partición 70/15/15 estratificada con semilla

Se separan entrenamiento (70 %), validación (15 %) y prueba (15 %), estratificando por la combinación de variable objetivo y país, con una semilla fija. La codificación y los modelos se ajustan dentro de un `Pipeline` de scikit-learn solo con el conjunto de entrenamiento. Se registra el identificador `uniqid` de cada conjunto para comprobar que no se solapan, sin usarlo como variable.

**Alternativa considerada:** validación cruzada anidada sin conjunto de prueba fijo. Se descarta por claridad académica: un conjunto reservado y evaluado una sola vez es más fácil de auditar.

### 4. Modelos y ajuste

- **Línea base:** `DummyClassifier` que predice la prevalencia.
- **Regresión logística:** penalización L2 y `class_weight="balanced"`, con rejilla de `C`.
- **Random forest:** rejilla de profundidad y tamaño mínimo de hoja.
- **Histogram gradient boosting:** rejilla de tasa de aprendizaje y profundidad.

Los hiperparámetros se eligen con validación cruzada estratificada de 5 particiones sobre el conjunto de entrenamiento, maximizando la *average precision* (PR-AUC). El modelo seleccionado es el de mejor PR-AUC en validación. El umbral de decisión se fija en validación maximizando el F1 y se justifica en el informe.

**Alternativa considerada:** elegir el modelo por la ROC-AUC. Se descarta porque, con un 7,7 % de positivos, la ROC-AUC puede ser alta sin capacidad útil de detección; la PR-AUC refleja mejor el rendimiento sobre la clase minoritaria.

### 5. Evaluación final, España y equidad

En el conjunto de prueba se calcula, una sola vez:

- PR-AUC, con un intervalo de confianza del 95 % por *bootstrap* de 1.000 remuestreos con semilla fija;
- ROC-AUC, puntuación de Brier y curva de calibración;
- precisión, *recall* y F1 con el umbral de validación;
- matriz de confusión.

Las mismas métricas se calculan para el subconjunto de España, indicando su tamaño. Los errores se desglosan por país, sector y tamaño. La equidad se evalúa comparando *recall*, precisión y calibración por `d2` y `d1r1`; las diferencias mayores que el margen configurado (10 puntos de *recall* por defecto) se señalan. Las métricas principales no se ponderan; se informa además la prevalencia ponderada para contextualizar que el modelo describe la muestra de la encuesta.

**Alternativa considerada:** entrenar con los pesos de la encuesta. Se descarta para la primera versión: los pesos corrigen la representatividad de las estimaciones poblacionales, no la tarea de clasificación, y complicarían la comparación con la línea base. Se documenta como limitación.

### 6. Interpretación y ablación

Se calculan:

- la importancia por permutación (descenso de PR-AUC en validación) del modelo seleccionado, agregada por variable original;
- las razones de probabilidades (*odds ratios*) de la regresión logística, con su variable de referencia.

El experimento sin `b1_2` repite el ajuste completo y compara la PR-AUC. Los resultados se redactan como asociaciones.

### 7. Artefactos y ficha del modelo

Cada ejecución escribe en `data/models/<identificador>/`, fuera del control de versiones:

- la configuración resuelta;
- las métricas en JSON;
- un informe en Markdown con figuras (curva PR, calibración e importancias);
- la ficha del modelo;
- el modelo serializado.

El identificador se deriva del hash de la configuración, de la versión de datos y de las versiones de las librerías. La salida para el panel es un JSON con métricas agregadas, factores asociados y limitaciones, sin identificadores ni predicciones individuales.

## Riesgos / Compensaciones

- **[`b1_2` domina el modelo]** → La ablación lo mide y el informe lo explica.
- **[Diferencias de rendimiento por sexo]** → Se miden y se recogen en la ficha. El sexo no es variable de entrada, pero otras variables pueden actuar como sustitutas.
- **[Uso indebido para señalar a personas]** → La ficha excluye ese uso, el panel no recibe predicciones individuales y la gobernanza prohíbe el perfilado.
- **[Variables autodeclaradas en el mismo cuestionario que la variable objetivo]** → Sesgo de método común. Se documenta y se evita cualquier lenguaje causal.
- **[Resultados no idénticos entre sistemas operativos]** → Se fijan semillas y versiones en `uv.lock`, y la prueba de reproducibilidad compara las métricas con una tolerancia mínima en la misma plataforma.

## Plan de migración

No hay despliegue. El plan es: añadir la dependencia y la configuración, implementar la preparación y la partición con pruebas, entrenar la línea base y los modelos, evaluar, interpretar y documentar, y después integrar la salida agregada en el panel. Para volver atrás basta con dejar de mostrar la salida del modelo: ningún otro flujo depende de él.

## Preguntas abiertas

- Confirmación de Factoría F5 de que esta tarea y estas métricas cumplen la rúbrica del modelo obligatorio. Si exigiera otra tarea, el andamiaje de partición, evaluación y ficha se reutiliza.
