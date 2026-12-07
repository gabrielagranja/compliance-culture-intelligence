# Tareas

- [x] 1.1 Añadir el campo del SHA-256 aprobado a la evaluación y a las dos fuentes, con los valores ya documentados en `evidence`; verificar que `load_evaluation` lo lee.
- [x] 1.2 Comprobar el hash antes de escribir en `data/` en `cci load` y `cci indicator`; verificar con pruebas el archivo coincidente, el distinto y la evaluación sin hash.
- [x] 1.3 Regenerar el panel desde cero y verificar que `shared/panel/` no cambia.

## Notas de implementación

- `cci load` exige ahora `--evaluation`. La comprobación se hace en `load_raw`, antes de crear ninguna carpeta en `data/`; el registro de carga no cambia de formato (ya incluye `raw_sha256`, el hash comprobado), para no invalidar cargas existentes.
- `cci train` también comprueba el hash. `cci eda` no, porque no recibe evaluación (sirve para fuentes candidatas).
- Corrección del manifiesto de Malasia (decisión del 6-12-2026): la limitación decía «método de muestreo no documentado» y la evidencia, «muestreo por conveniencia» (Zainal et al., 2024, sección 2.3). Queda «mediante muestreo por conveniencia».
- 1.3: regeneración completa desde una carpeta vacía. `model.json` sale idéntico; en `public-indicators.json` cambian solo el texto de esa limitación y la referencia de datos de Malasia (nuevo hash del manifiesto). Los valores de los indicadores no cambian. Quien tenga `data/` local debe repetir `cci indicator` y `cci eda` de Malasia antes de `cci export-panel`.

