# Identidad visual y experiencia de producto

**Decisión:** [ADR 0008](../adr/0008-identidad-visual.md) · **Fecha:** 6-12-2026 · **Estado:** vigente; el rediseño se implementa después de la fase documental

## Qué se conserva

| Elemento | Situación |
| --- | --- |
| Logotipo de Ethical Strategists | Se conserva. Arte final pendiente; autorización de publicación pendiente |
| Dot | Se conserva como mascota de Ethical Strategists. El Copilot usa una identidad neutra hasta que se confirme la autorización de marca (decisión del 6-12-2026) |
| Paleta corporativa | Se conserva (`frontend/tokens.css`) |
| Resto del blueprint v0.2 (tipografía, composición, componentes, patrones de pantalla) | No vinculante; se puede rediseñar |

## Objetivos del rediseño

- **Producto SaaS profesional:** navegación por roles (consultor, usuario corporativo, empleado) y por el ciclo de trabajo: cartera → empresa → campaña → evolución → segmentos → hallazgos → publicación.
- **Paneles para decidir:**
  - qué revisar primero;
  - qué cambió entre campañas;
  - qué está protegido y por qué.
- **Visualización:**
  - cada gráfico con su tabla equivalente;
  - sin rankings de personas ni objetivos numéricos;
  - lenguaje de «fortalezas» y «oportunidades de mejora»;
  - datos sintéticos siempre identificados.
- **Accesibilidad:** criterios WCAG 2.2 AA verificables, revisados en navegador real.
- **Reutilización:** se conservan los componentes con valor técnico (recorrido del Pulse, estados protegidos, validación del contrato documental), no las decisiones visuales por sí mismas.

## Dot como identidad del Copilot

- **Restricción vigente:** el manifiesto de activos limita Dot a la bienvenida y al inicio del Pulse, «nunca en resultados, casos sensibles, acoso, denuncias ni como asistente» (`frontend/assets/manifest.json`). Esa restricción procede del material de marca del cliente, no del blueprint, así que el ADR 0008 no la anula por sí solo.
- **Propuesta para Ethical Strategists:**
  - usar Dot como avatar del Copilot solo en la cabecera de la conversación, a tamaño reducido y sin expresiones;
  - retirarlo cuando la conversación trate resultados sensibles, acoso o denuncias, y usar entonces una identidad neutra.
- **Hasta su confirmación:** el Copilot usa una identidad neutra.

## Activos

La autorización y la política de almacenamiento están en [autorización de activos de marca](autorizacion-activos-marca.md). No se añaden activos nuevos hasta que esté resuelta.
