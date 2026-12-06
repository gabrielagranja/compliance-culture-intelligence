# Mejorar el informe de evaluación del modelo

## Why

La revisión del 6-12-2026 (hallazgos H15 y H16; detalle en `docs/model/harassment-v1-evaluacion.md`) mostró que:

- **Calibración:** el Brier del modelo en prueba (0,1505) es peor que el de un predictor de referencia que asigna a todos la prevalencia de entrenamiento (0,0693). La probabilidad media del modelo (≈0,34) multiplica por 4,5 la prevalencia, por el uso de `class_weight`.
- **Muestras pequeñas:** España (126 casos, 13 positivos) y varios subgrupos se muestran sin aviso, por debajo del mínimo de 20 positivos que la propia configuración aplica a la equidad.

La discriminación (PR-AUC 0,255 frente a 0,075) es real, pero las probabilidades no son interpretables como riesgo.

## What Changes

- Informar del Brier del predictor de referencia y del Brier skill score.
- Explicar la calibración con la curva y la probabilidad media frente a la tasa observada.
- Aplicar a España y a los subgrupos la regla de muestra insuficiente existente (`min_positives`) con un aviso explícito.
- Exponer en el panel solo la lectura permitida: orden relativo y factores asociados, nunca probabilidades como riesgo individual.

No se reentrena ni se selecciona ningún modelo con el conjunto de prueba. Una recalibración, si se decide, sería una versión nueva del modelo ajustada solo con validación.

## Capabilities

### Modified Capabilities

- `harassment-factor-model`: se añaden requisitos de calibración de referencia, muestras insuficientes y lectura permitida.

## Impact

`src/cci/model.py`, `src/cci/model_report.py`, `src/cci/panel.py`, `shared/panel/model.json` y la vista de referencias del frontend.
