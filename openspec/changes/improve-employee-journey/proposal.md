# Recorrido de la persona empleada y acceso anónimo

## Why

La issue #70 (P1) pide que el recorrido de la persona empleada sea comprensible y usable sin tocar el cuestionario aprobado ni el anonimato. El acceso por enlace y QR ya existe en `dev`. Quedaban sin cubrir varias decisiones de experiencia aprobadas:

- el progreso solo contaba las 12 preguntas base;
- el área no aparecía como paso previo;
- un envío fallido mostraba el texto técnico del servidor;
- la bienvenida simulaba un logotipo de empresa inexistente.

## What Changes

- **Progreso con el total real** de la campaña: preguntas base, preguntas propias y pregunta abierta opcional. El área figura como primer paso del recorrido.
- **Envío fallido explicado y reintentable.** Las respuestas se conservan y el mensaje dice qué ha pasado sin texto técnico. El agradecimiento solo aparece tras la confirmación real del envío.
- **Estados del enlace.** El enlace sin campaña abierta y la campaña cerrada durante la respuesta se explican con qué hacer.
- **Identidad de la empresa sin logo simulado.** Se muestra el nombre; el logotipo llegará cuando exista y esté autorizado (REQ-29).
- **Diseño sin implementar**, porque requiere decisión: «Prefiero no indicarlo» en el área, guardar y retomar más tarde, condiciones antes de uso real y prueba previa con 5 o 6 personas. Véase `design.md`.

## Capabilities

### Modified Capabilities

- `pulse-indicators`: se añade el requisito del recorrido de la persona empleada por enlace.

## Impact

- Frontend: `Pulse` en `frontend/react/src/App.tsx`, estilos del Pulse en `styles.css` y pruebas en `Pulse.campaign.test.tsx`.
- Sin cambios en el backend, el almacenamiento, los permisos, los cálculos, los umbrales ni los textos oficiales del cuestionario.
