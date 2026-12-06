# Interfaz de Compliance Culture Intelligence

La interfaz es la aplicación React de [`react/`](react/README.md), organizada en torno a las tres preguntas de Ethical Strategists: inicio, Pulse de prueba, resultados del Pulse simulado con prioridades, referencias públicas y modelo, y asistente documental. La demo anterior de «cartera de empresas» (`Portfolio.tsx`), con cifras escritas en el código y un mínimo de 10 respuestas distinto del de 5 que aplica el cálculo, se ha retirado; el flujo de entrega de la consultoría queda para el piloto.

```bash
npm ci --prefix frontend/react
npm run dev --prefix frontend/react
```

## Contenido de esta carpeta

- [`react/`](react/): la aplicación, sus pruebas y su documentación.
- `tokens.css`: paleta semántica y variables compartidas, importadas por `react/src/styles.css`.
- `assets/logos/wordmark-positive.png`: logotipo original, sin alterar sus bytes.
- `assets/dot/`: dos renders originales de Dot, el personaje de la marca: `dot-original.png` y la pose «Acompaña» (`dot-acompana.png`). Se han extraído con sus bytes intactos de la vista previa del blueprint v0.2. Tienen fondo crema, sin transparencia, y el arte final RGBA sigue pendiente.
- `assets/manifest.json`: registra el origen, las dimensiones, el hash, el estado y el uso permitido de cada imagen.

## Dot en la interfaz

Según el blueprint (§7 DotPrompt, §9 y §12), Dot es un facilitador pedagógico: aporta una idea por intervención, no bloquea nada y se puede ocultar. Aparece a 112 px, por encima del mínimo de 96 px.

- **Dónde aparece:** en la bienvenida (método «Observa, pregunta, contrasta, actúa») y en el primer paso del Pulse (recordatorio de que «No lo sé» también es una respuesta válida).
- **Dónde no aparece:** en las preguntas del Pulse, en Resultados, en Referencias y modelo (el modelo trata el acoso), en el asistente documental (deriva denuncias al canal, y Dot no puede presentarse como asistente conversacional) ni para celebrar que se ha terminado el Pulse. Las pruebas de `DotPrompt.test.tsx` lo comprueban.

El prototipo estático anterior (`index.html`, `app.js`, `pulse.js`, `pulse-ui.js`) se ha retirado: conservaba el borrador del cuestionario con escala 1–5 y la aplicación React lo sustituye por completo, leyendo la definición compartida de [`shared/pulse/`](../shared/pulse/). Se puede consultar en el historial de Git.

## Referencias de diseño

Blueprint de Ethical Strategists v0.2, aportado por la usuaria y conservado fuera del control de versiones. No se incorporan retratos, fuentes binarias, avatares planos de Dot ni animaciones.

Montserrat y EB Garamond declaran fallbacks locales; no se usan fuentes remotas. Siguen pendientes los archivos autorizados de tipografía y el arte final de marca, y la revisión visual y de accesibilidad en navegador real (cambio OpenSpec `add-react-experience`).

## Comprobaciones

```bash
npm test --prefix frontend/react
npm run build --prefix frontend/react
```
