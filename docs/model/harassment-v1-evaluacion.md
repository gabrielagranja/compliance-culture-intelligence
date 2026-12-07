# Evaluación del modelo `harassment-v1`

**Ejecución:** `harassment-v1-57409af6cf1a` · **Datos:** `osh_pulse_2025@3e9ebe78908654bb-0ae118965256d6fa-t2` · **Revisado:** 6-12-2026

Cifras tomadas de las salidas agregadas de la ejecución (`shared/panel/model.json` y `metrics.json` en `data/models/`). No se ha reentrenado ni ajustado nada con el conjunto de prueba.

## Tarea y datos

- **Objetivo:** clasificador de la exposición declarada a acoso o intimidación (`b1_3`) entre asalariados de OSH Pulse 2025.
- **Datos:** 23.747 casos tras excluir 131 «No sabe», con una prevalencia del 7,68 %.
- **Partición:** 70/15/15 estratificada, con 16.622 casos de entrenamiento, 3.562 de validación y 3.563 de prueba.
- **Modelo seleccionado:** random forest, elegido por la PR-AUC de validación.

## Discriminación

| Métrica (prueba) | Modelo | Referencia |
| --- | --- | --- |
| PR-AUC | **0,255** (IC 95 %: 0,208–0,310) | 0,075 (prevalencia) |
| ROC-AUC | 0,766 | 0,5 |

El modelo ordena los casos mucho mejor que el azar: su PR-AUC triplica la prevalencia. Con el umbral fijado en validación (0,651), la precisión es 0,316 y el *recall* 0,300.

## Calibración

| Medida (prueba) | Modelo | Predictor de referencia |
| --- | --- | --- |
| Brier | 0,1505 | **0,0693** |
| Brier skill score | **−1,17** | 0 |
| Probabilidad media frente a tasa observada | ≈0,34 frente a 0,075 | — |

- **Cómo se calcula la referencia:** el predictor asigna a todos los casos la prevalencia del conjunto de entrenamiento, 1.278 / 16.622 = 0,0769. Ese valor se obtiene de los recuentos agregados (1.824 positivos en total, 279 en validación por su PR-AUC de línea base y 267 en prueba). Su Brier en prueba se calcula de forma exacta sobre la prevalencia de prueba (267 / 3.563).
- **Conclusión:** las probabilidades están infladas unas 4,5 veces por la ponderación de clases (`class_weight="balanced"`). **No son estimaciones de riesgo y no deben presentarse como tales.**
- **Por qué no afecta a la discriminación:** la PR-AUC y la ROC-AUC solo dependen del orden de las predicciones.
- **Recalibración:** solo sería válida ajustada con validación y registrada como una versión nueva.

## Subgrupos y tamaño de muestra

La configuración exige al menos 20 positivos (`min_positives`) para comparar subgrupos.

| Subgrupo (prueba) | Tamaño | Lectura |
| --- | --- | --- |
| España | 126 casos, 13 positivos; PR-AUC 0,284 (IC 0,096–0,540) | **Muestra insuficiente**: sin conclusiones |
| Países (30) | Entre 2 y 16 positivos cada uno | **Todos por debajo de 20**: el análisis por país es solo descriptivo |
| Sectores | 8 con 20 o más positivos; 3 por debajo (códigos 2, 3, 98) | Comparables solo los primeros |
| Tamaño de empresa | 5 con 20 o más; 1 por debajo (código 98) | Comparables solo los primeros |
| Sexo (`d2`) | 115 y 148 positivos | Brecha de *recall* 0,069 y de calibración 0,007: sin alerta |
| Edad (`d1r1`) | Entre 28 y 94 positivos | Brecha de *recall* 0,081 y de calibración 0,012: sin alerta |

**Qué mide la brecha de calibración por grupo:** compara la diferencia entre la probabilidad media y la tasa observada de cada grupo. Mide si unos grupos están peor calibrados que otros, no la calibración global, que es mala por igual en todos.

## Interpretación y limitaciones

- **Factores:** asociaciones en datos públicos europeos, no causas.
- **Dependencia de `b1_2`:** sin la violencia de terceros (`b1_2`), la PR-AUC de prueba baja de 0,255 a 0,205; parte de la señal procede de esa variable.
- **País como variable de entrada:** `isocntry` se interpreta como diferencia de contexto entre países, no como condición de trabajo.
- **Uso de validación:** el conjunto de validación se usa para elegir el modelo, el umbral y la importancia por permutación, lo que introduce un sesgo optimista leve en los factores.

## Usos

| Permitidos | Excluidos |
| --- | --- |
| Identificar en agregado condiciones de trabajo asociadas a la exposición declarada a acoso | Puntuar, clasificar o señalar a personas |
| Aportar contexto externo a los hallazgos del Pulse mediante el mapa de preguntas del cliente | Decisiones disciplinarias |
| | Aplicarlo a datos de empleados reales o de empresas clientes |
| | Presentar probabilidades como riesgo de una persona, un área o una empresa |

Seguimiento: `openspec/changes/improve-model-evaluation-reporting`.
