# MVP del ciclo de consultoría de cultura de cumplimiento

## Why

Ethical Strategists pide pasar de un prototipo de capacidades a un MVP que represente el ciclo completo de su consultoría: cartera de empresas del consultor, campañas Pulse con evolución temporal, segmentación protegida, hallazgos con evidencia revisados por una persona, portal corporativo con resultados publicados, informe aprobado y un asistente conversacional (Compliance Intelligence Copilot). Requisitos y su procedencia: `docs/product/requisitos-mvp.md` y `docs/session-notes/2026-12-06-requisitos-mvp-y-decisiones.md`.

## What Changes

- Base de datos sintética reproducible y multiempresa (Empresa 1 completa y Empresa 2 mínima para probar el aislamiento), generada ampliando el generador actual del Pulse.
- API con roles, aislamiento entre empresas y reglas de privacidad aplicadas en el servidor.
- Analítica por campaña, por bloque y por pregunta, con comparación temporal y segmentación protegida.
- Hallazgos (insights) con evidencia verificable y limitaciones, y un flujo de revisión humana antes de publicar.
- Portal corporativo con resultados publicados y descarga del informe aprobado.
- Copilot conversacional con modo extractivo de respaldo y modo generativo con evidencia verificable.
- Rediseño de la experiencia como SaaS profesional, conservando solo el logotipo, Dot y la paleta.

Requisitos previos: `harden-privacy-controls` (antes de campañas y segmentación), `add-source-integrity-check` e `improve-model-evaluation-reporting`.

Fuera de alcance: Microsoft Foundry, Azure y la recogida de datos de empleados reales (ADR 0003).

## Capabilities

### New Capabilities

- `synthetic-pilot-data`: datos sintéticos del piloto, multiempresa y con campañas.
- `tenant-access-control`: roles, aislamiento entre empresas y registro de auditoría.
- `campaign-analytics`: resultados por campaña, evolución y segmentación.
- `insight-review`: hallazgos con evidencia y validación humana.
- `client-portal`: resultados publicados e informe aprobado.
- `compliance-copilot`: asistente conversacional con evidencia verificable.
- `product-experience`: experiencia SaaS por roles e identidad visual.

### Modified Capabilities

- `pulse-indicators`: las respuestas pueden incluir variables de segmentación declaradas, además del área.

## Impact

Nuevos módulos de backend (persistencia, privacidad, analítica, insights, API), dependencias aprobadas en el ADR 0005 e introducidas de forma progresiva, frontend con router y carga por API, y documentación. Los indicadores públicos estáticos y el cuestionario v2 se conservan.
