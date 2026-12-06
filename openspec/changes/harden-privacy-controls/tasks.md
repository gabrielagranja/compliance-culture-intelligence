# Tareas

- [x] 1.1 Crear el módulo de reglas de privacidad con la configuración central (mínimo 5, alerta 10, cruces permitidos, umbral definitivo marcado como pendiente); verificar que ningún otro módulo ni el frontend fija esos valores.
- [x] 1.2 Generalizar la supresión complementaria a varios grupos ocultos y a las respuestas válidas por pregunta; verificar con casos controlados (10/2/2) y con pruebas de propiedades que ningún grupo oculto de menos del mínimo es reconstruible.
- [x] 1.3 Aplicar el mínimo a los recuentos de comentarios; verificar que la salida no contiene recuentos inferiores.
- [x] 1.4 Añadir la alerta de áreas con plantilla inferior a 10; verificar que no altera la publicación.
- [x] 1.5 Regenerar `shared/pulse/demo-aggregated.json` y actualizar las pruebas afectadas; verificar `uv run pytest` y las pruebas del frontend.
- [x] 1.6 Exponer los umbrales al frontend y retirar los literales de `Results.tsx`; verificar con una prueba que el texto usa el valor recibido.

## Notas de implementación

- Reglas en `src/cci/privacy.py`; `PulseConfig` ya no contiene el mínimo y `cci pulse` deja de aceptar `--minimum`, para que el umbral solo cambie con una decisión registrada.
- La protección por diferencia se aplica a las áreas, a las respuestas válidas de cada pregunta y al número de comentarios. Una dimensión solo se publica si todas sus preguntas se publican.
- Pruebas de propiedades con 300 conjuntos sintéticos aleatorios (`tests/test_privacy.py`), sin dependencias nuevas.
- Fuera de este cambio: cruces entre variables, campañas y la API por empresa. Usarán `suppress_partition` cuando existan (`add-consultancy-mvp`); el escenario «Petición directa a la API» se verifica entonces.
