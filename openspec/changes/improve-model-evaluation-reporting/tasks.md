# Tareas

- [x] 1.1 Calcular el Brier de referencia con la prevalencia de entrenamiento y el Brier skill score; verificar con un caso controlado y comprobar que coincide con el cálculo documentado (0,0693 en prueba con la ejecución `harassment-v1-57409af6cf1a`).
- [x] 1.2 Añadir al informe la probabilidad media frente a la tasa observada y el aviso de calibración; verificar que la ficha lo incluye.
- [x] 1.3 Marcar los subgrupos con menos positivos que `min_positives`; verificar que España queda marcada.
- [x] 1.4 Exportar al panel el aviso de calibración y la muestra insuficiente; verificar en la vista de referencias que no se muestra ninguna probabilidad como riesgo.
- [x] 1.5 Regenerar el panel sin reentrenar (o reentrenando con la misma semilla y configuración); verificar que las métricas de discriminación no cambian.

## Notas de cierre (7-12-2026)

- **Sin reentrenar.** Los microdatos no están en este equipo y no hacía falta: `uv run cci model-notices --run data/models/harassment-v1-57409af6cf1a --train-positives 1278` añade los avisos a la ejecución existente a partir de sus agregados. Las ejecuciones nuevas los calculan en `run_training`.
- **Cálculos exactos desde los agregados.**
  - El Brier de referencia en prueba sale de los recuentos de prueba (267 de 3.563) y de la prevalencia de entrenamiento (1.278 / 16.622; ver `docs/model/harassment-v1-evaluacion.md`). Resultado: **0,0693**, igual al cálculo documentado.
  - El Brier del modelo es 0,1505, con un Brier skill score de −1,17.
  - La probabilidad media es **0,345**, frente a una tasa observada de 0,075 (×4,6). Sale de los grupos por país, que cubren todo el conjunto de prueba; si no lo cubrieran, el comando se detiene.
- **Muestra insuficiente.** España (13 positivos) y cada grupo con menos de `min_positives` (20) quedan marcados. El panel avisa y no extrae conclusiones.
- **Panel.** `shared/panel/model.json` añade el aviso de calibración, la marca de España y la lectura permitida. Las métricas de discriminación y los factores no cambian (comprobado comparando con la versión anterior). La vista «Referencias y modelo» muestra los avisos sin ninguna probabilidad presentada como valoración de personas, áreas o empresas.
- **Limitación operativa.** `cci export-panel` se detiene hoy porque los informes locales de `malaysia_sme_ethics` no corresponden a su manifiesto actual. Ese estado es previo y ajeno a este cambio, y no se ha tocado. Se exportó solo el resumen del modelo con la misma función (`build_model_summary`).
