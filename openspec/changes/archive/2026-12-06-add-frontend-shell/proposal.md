# Interfaz inicial para revisar el MVP

> **Estado: sustituido por `add-react-experience` (6-12-2026).** Se archiva sin sincronizar sus especificaciones, porque describían el prototipo estático retirado en `9c80eed`. Se conserva como registro histórico.
>
> | Requisito original | Situación |
> | --- | --- |
> | Navegación entre vistas, vista activa, enlace de salto | **Vigente**, reformulado en `react-experience` («Navegación entre vistas») |
> | Cerrar el menú con Escape | Retirado: la interfaz React no tiene menú desplegable |
> | Estado fiel a la evidencia (fuentes, resultados simulados) | **Vigente**, reformulado en `react-experience` («Estado fiel a la evidencia») |
> | Rumanía como alternativa, filtro de candidatos por acceso | Retirado: la selección de fuentes está cerrada (Malasia y OSH Pulse aprobadas) |
> | Asistente siempre desactivado | Sustituido: el formulario se activa con el servicio local configurado |
> | Tareas 1.6 y 1.7 (revisión de accesibilidad y de marca) | Trasladadas a `add-react-experience`; la revisión de marca se rige por `docs/design/identidad-visual.md` |

## Why

La selección del dataset está pendiente. Se necesita una interfaz revisable que aplique el material de Ethical Strategists y haga visible el estado del proyecto mientras avanza la ingesta.

## What Changes

- Incorporar un prototipo estático con navegación entre resumen, fuentes candidatas y asistente documental.
- Aplicar logotipo original, colores y fallbacks tipográficos del blueprint v0.2.
- Mostrar estados pendientes sin resultados analíticos ni respuestas simuladas.
- Documentar las comprobaciones y la revisión visual pendiente.

## Impact

- Capacidad nueva: `frontend-shell`.
- Archivos: `frontend/`; sin dependencias nuevas.
- El prototipo se revisa separado de la ingesta y requiere futuros contratos para integrar datos y servicio documental.
