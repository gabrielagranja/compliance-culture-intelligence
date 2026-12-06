# Propuesta

> **Estado: sustituido por `add-react-experience` (6-12-2026).** Se archiva sin sincronizar sus especificaciones, porque describían la maqueta estática retirada (escala 1–5, cálculo en el fixture del frontend). Se conserva como registro histórico.
>
> | Requisito original | Situación |
> | --- | --- |
> | Recorrido del Pulse: errores identificables, «No lo sé» completa, conservar respuestas al retroceder | **Vigente** en `react-experience`, con cuatro opciones de 1 a 4 en lugar de 1–5 |
> | Estado local, borrado al finalizar, aviso del canal ético, texto abierto no interpretado como HTML | **Vigente** en `react-experience` |
> | Resultados contextualizados y estado vacío | **Vigente** en `react-experience`; el cálculo lo hace el backend (`pulse-indicators`) |
> | Demostración de supresión | **Vigente** en `react-experience` como presentación; la regla de cálculo pertenece a `pulse-indicators` y `harden-privacy-controls` |
> | Vocabulario «favorable» | Sustituido por «fortaleza» y «oportunidad de mejora» (acta del 3-12-2026) |
> | Tarea 7 (revisión visual y de accesibilidad) | Trasladada a `add-react-experience` |

## Por qué

La interfaz inicial muestra fuentes y un asistente pendiente, pero todavía no permite revisar el recorrido del Pulse ni un panel por dimensión y área. El cliente ha aportado un borrador de doce preguntas, ocho dimensiones y condiciones de presentación. La usuaria solicita avanzar con el frontend mientras se cierran las decisiones de producto.

## Qué cambia

- Añadir las vistas `#pulse` y `#resultados` al shell existente, manteniendo resumen, fuentes y asistente.
- Implementar un recorrido local con área ficticia, tres bloques de cuatro preguntas, revisión, pregunta abierta opcional y confirmación de prueba; conservar las respuestas al volver atrás y borrarlas al finalizar o recargar.
- Mostrar un panel calculado sobre un fixture exclusivamente ficticio, independiente de las respuestas que se introduzcan en la prueba.
- Demostrar umbral mínimo de cinco, supresión complementaria, separación de participación y respuestas «No lo sé», y estado sin resultados.
- Mantener provisionales y explícitos los criterios de cálculo. La redacción definitiva, la taxonomía del modelo y las integraciones permanecen pendientes.
- Aplicar el blueprint Ethical Strategists v0.2: tokens compartidos, PNG original sin alteraciones, Montserrat con fallback local, formularios semánticos y composición responsive.

## Capacidades

### Capacidades nuevas

- `pulse-frontend`: recorrido de prueba del Pulse y panel de resultados ficticios, con estados y limitaciones explícitas.

### Capacidades modificadas

- Ninguna especificación canónica existente. Se amplía la propuesta pendiente `add-frontend-shell` en esta misma PR para incluir la navegación y el estado documentado de las fuentes.

## Impacto

Solo se modifican la interfaz estática, sus pruebas, la documentación y el workflow de frontend. No se añaden dependencias ni servicios, ni se cambian los cálculos Python. Las respuestas no se envían, persisten ni incorporan al panel. La supresión de esta maqueta demuestra el comportamiento visual con datos ficticios; no es una frontera de seguridad para datos reales.

Referencias: blueprint v0.2 aportado por la usuaria; [Información para Gabriela](https://app.notion.com/p/c9233f70b27d82f387ce81d6b12fb751); gobernanza y actas vigentes del repositorio. La propuesta de Notion restringe el bloque financiero y el acta de necesidades lo incluye como alerta: esa decisión se mantiene abierta y este cambio no introduce resultados financieros en el Pulse.
