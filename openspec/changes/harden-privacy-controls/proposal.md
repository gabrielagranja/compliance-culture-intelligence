# Reforzar los controles de privacidad

## Why

La auditoría del 6-12-2026 (hallazgos H04, H06, H20, H24) detectó que la supresión complementaria solo actúa cuando hay exactamente un grupo pequeño (`src/cci/pulse.py:276`), que los valores por pregunta pueden deducirse por diferencia, que se publica el número de comentarios de áreas por debajo del mínimo y que los umbrales están repartidos entre módulos y escritos en el frontend. La decisión aprobada es corregirlo **antes** de añadir campañas y segmentación, y centralizar las reglas en el backend sin cambiar los umbrales aprobados.

## What Changes

- Configuración única de las reglas de privacidad en el backend; el frontend las recibe y no las fija.
- Alerta para áreas de menos de 10 personas, separada de la supresión.
- Supresión de cualquier segmento con menos de 5 respuestas válidas (umbral vigente) y protección frente a la deducción por diferencia con uno o varios grupos ocultos, por pregunta y entre segmentos.
- Protección de la pregunta abierta: ni textos ni recuentos por debajo del mínimo.
- El umbral definitivo de publicación queda como decisión pendiente y configurable.

## Capabilities

### New Capabilities

- `privacy-controls`: reglas centrales de alerta, supresión y deducción por diferencia.

### Modified Capabilities

- `pulse-indicators`: el requisito «Mínimo de cinco respuestas» se amplía a cruces, pregunta abierta y varios grupos ocultos.

## Impact

Backend Python (`src/cci/pulse.py` y un módulo de privacidad nuevo), sus pruebas y la lectura de umbrales en el frontend. No cambia ningún umbral aprobado. Regla de gobierno: `docs/governance.md`; decisión: `docs/adr/0004-privacidad-centralizada-en-backend.md`.
