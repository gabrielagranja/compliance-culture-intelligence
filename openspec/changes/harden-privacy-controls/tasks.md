# Tareas

- [ ] 1.1 Crear el módulo de reglas de privacidad con la configuración central (mínimo 5, alerta 10, cruces permitidos, umbral definitivo marcado como pendiente); verificar que ningún otro módulo ni el frontend fija esos valores.
- [ ] 1.2 Generalizar la supresión complementaria a varios grupos ocultos y a las respuestas válidas por pregunta; verificar con casos controlados (10/2/2) y con pruebas de propiedades que ningún grupo oculto de menos del mínimo es reconstruible.
- [ ] 1.3 Aplicar el mínimo a los recuentos de comentarios; verificar que la salida no contiene recuentos inferiores.
- [ ] 1.4 Añadir la alerta de áreas con plantilla inferior a 10; verificar que no altera la publicación.
- [ ] 1.5 Regenerar `shared/pulse/demo-aggregated.json` y actualizar las pruebas afectadas; verificar `uv run pytest` y las pruebas del frontend.
- [ ] 1.6 Exponer los umbrales al frontend y retirar los literales de `Results.tsx`; verificar con una prueba que el texto usa el valor recibido.
