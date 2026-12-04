# Interfaz de Compliance Culture Intelligence

La interfaz es la aplicación React de [`react/`](react/README.md): resumen, Pulse de prueba, resultados del Pulse simulado, fuentes de datos con los indicadores públicos y el modelo, y asistente documental.

```bash
npm ci --prefix frontend/react
npm run dev --prefix frontend/react
```

## Contenido de esta carpeta

- [`react/`](react/): la aplicación, sus pruebas y su documentación.
- `tokens.css`: paleta semántica y variables compartidas, importadas por `react/src/styles.css`.
- `assets/logos/wordmark-positive.png`: logotipo original, sin alterar sus bytes. `assets/manifest.json` registra origen, dimensiones y hash.

El prototipo estático anterior (`index.html`, `app.js`, `pulse.js`, `pulse-ui.js`) se ha retirado: conservaba el borrador del cuestionario con escala 1–5 y la aplicación React lo sustituye por completo, leyendo la definición compartida de [`shared/pulse/`](../shared/pulse/). Se puede consultar en el historial de Git.

## Referencias de diseño

Blueprint de Ethical Strategists v0.2, aportado por la usuaria. No se incorporan retratos, fuentes binarias ni sustituciones de Dot.

Montserrat y EB Garamond declaran fallbacks locales; no se usan fuentes remotas. Siguen pendientes los archivos autorizados de tipografía y el arte final de marca, y la revisión visual y de accesibilidad en navegador real (cambio OpenSpec `add-react-experience`).

## Comprobaciones

```bash
npm test --prefix frontend/react
npm run build --prefix frontend/react
```
