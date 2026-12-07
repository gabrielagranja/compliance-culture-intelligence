# Diseño

## Contexto

El proyecto tiene un ETL de fuentes públicas, un modelo entrenado con OSH Pulse, un generador del Pulse simulado y un frontend React que importa JSON al compilar. No hay persistencia, API de datos, roles ni campañas. El inventario de lo reutilizable está en el informe de auditoría del 6-12-2026 (`docs/product/requisitos-mvp.md`, sección de trazabilidad).

## Decisiones

| Tema | Decisión | Registro |
| --- | --- | --- |
| Principios | Aislamiento entre empresas, sin entrenar con datos de clientes, revisión humana obligatoria, privacidad por diseño | ADR 0001 (aceptada) |
| Dominios de datos | Público, sintético del piloto y privado de clientes, separados por origen | ADR 0002 (aceptada) |
| Ejecución | Incrementos verticales sin congelar el alcance; Foundry y Azure fuera del MVP | ADR 0003 (aceptada) |
| Privacidad | Reglas centralizadas en el backend, umbrales sin cambios | ADR 0004 (aceptada) |
| Stack de backend | Monolito modular con FastAPI, Pydantic, SQLAlchemy y SQLite migrable a PostgreSQL; Recharts en el frontend | ADR 0005 (aceptada; router mínimo y Alembic solo si hace falta) |
| Frontend | Evolución incremental hacia una arquitectura respaldada por API | ADR 0006 (aceptada) |
| Copilot | Extractivo como línea base y respaldo; generativo con evidencia verificable | ADR 0007 (aceptada) |
| Identidad visual | Solo logotipo, Dot y paleta; el blueprint no es vinculante | ADR 0008 (aceptada) |

## Arquitectura

```
React (consultor · empresa · empleado)
   │  HTTPS JSON, identidad de demo
API (roles, aislamiento, privacidad en servidor)
   ├── analítica (reutiliza las funciones de pulse.py)
   ├── insights (motores 1–3 + revisión humana)
   ├── copilot (assistant.py + adaptadores llm)
   └── persistencia (SQLite; esquema migrable)
Datos públicos y modelo: ETL y panel actuales, sin cambios de arquitectura
```

- **Motor 1, estadístico:** reutiliza el cálculo de `pulse-indicators` sobre consultas por empresa, campaña y segmento.
- **Motor 2, evidencia externa:** usa los indicadores públicos y los factores del modelo solo como contexto agregado, mediante el mapa de `shared/panel/client-questions.json`. No aplica el modelo a los datos de la Empresa 1.
- **Motor 3, hipótesis:** reglas y plantillas como línea base; un LLM opcional que solo puede citar identificadores de evidencia existentes, verificados antes de mostrarse.
- **Revisión humana:** solo los hallazgos aprobados por el consultor llegan a la empresa.

## Riesgos y mitigación

| Riesgo | Mitigación |
| --- | --- |
| Deducción por diferencia al añadir campañas y segmentos | `harden-privacy-controls` antes; pruebas de propiedades |
| Identidad de demo confundida con autenticación real | Etiquetado explícito; aislamiento probado en la API, no solo en la interfaz |
| Tendencias sintéticas presentadas como hallazgos reales | El escenario se declara como diseñado; los datos sintéticos no validan el modelo |
| Plazo (≈6,5–9,5 días de trabajo frente a ≈3,5 hasta el 10-12) | Incrementos verticales demostrables; la congelación la decide Gabriela |

## Decisiones abiertas

- Conjunto exacto de variables de segmentación (ratificación de Ethical Strategists).
- Umbral definitivo de publicación (vigente: 5).
- Uso de Dot como identidad del Copilot frente a la restricción de uso vigente (`frontend/assets/manifest.json`).
