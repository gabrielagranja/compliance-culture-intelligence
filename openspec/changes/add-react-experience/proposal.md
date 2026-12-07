# Experiencia React

## Why

El frontend React es la única interfaz del proyecto desde que se retiró el prototipo estático (`9c80eed`). Sustituye a `add-frontend-shell` y `add-pulse-frontend`, archivados el 6-12-2026, y recoge los requisitos de ambos que siguen vigentes, ajustados a la implementación actual.

## What Changes

- Navegación por hash entre Inicio, Pulse, Resultados, Referencias y modelo y Asistente.
- Recorrido local del Pulse v2 (cuatro opciones de 1 a 4 y «No lo sé»), sin envío de red.
- Resultados del Pulse simulado leídos de la salida agregada y protegida del backend.
- Estado de las fuentes públicas, ficha del modelo y asistente documental activable con el servicio local.
- Corrección pendiente: las afirmaciones de Inicio que exceden lo verificado (hallazgo H03).

La evolución hacia empresa, campañas, segmentación, revisión y publicación con API se especifica en `add-consultancy-mvp`.

## Capabilities

### New Capabilities

- `react-experience`: navegación, recorrido del Pulse y presentación de resultados agregados en la demo.

## Impact

Solo frontend (`frontend/react`), sus pruebas y su workflow de CI. Sin envío de datos reales ni despliegue.
