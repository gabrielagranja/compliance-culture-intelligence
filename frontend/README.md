# Interfaz inicial de Compliance Culture Intelligence

Prototipo estático y navegable para revisar la interfaz mientras se selecciona el dataset. Incluye resumen, fuentes candidatas con filtro de acceso y una vista del asistente pendiente de documentos y servicio.

Abre `index.html` en un navegador o, desde la raíz del repositorio, ejecuta:

```bash
python -m http.server 8000 --directory frontend
```

Después abre `http://localhost:8000`. Los archivos no requieren dependencias adicionales ni peticiones a servicios para funcionar. Los enlaces a las fuentes se abren en una pestaña independiente.

## Referencias de diseño

Aplicado a partir del blueprint de Ethical Strategists v0.2 y del preview HTML aportados por la usuaria el 3 de diciembre de 2026. La firma de marca incrustada procede del PNG de ese preview y conserva su proporción. El arte final de marca sigue pendiente según el blueprint. Los manuales originales citados por el blueprint no se han proporcionado en esta entrega.

Los colores se centralizan en `styles.css`. La tipografía declara Montserrat con Arial como fallback, sin fuentes remotas. Hace falta incorporar los archivos autorizados de Montserrat para comprobar su renderizado definitivo.

El prototipo utiliza estados vacíos y metadatos de fuentes candidatas. La conexión con la ingesta y el asistente se realizará cuando existan sus contratos de integración. La revisión de interfaz no acredita resultados analíticos ni una auditoría de accesibilidad del producto.

## Comprobaciones

Desde la raíz del repositorio:

```bash
node --check frontend/app.js
node --test frontend/app.test.js
npm run check
uv sync --locked
uv run pytest
```

Las pruebas de interacción usan un DOM mínimo para comprobar navegación, filtros, foco y cierre del menú. No ejecutan un motor de renderizado. La revisión visual y las limitaciones están registradas en [QA.md](QA.md).
