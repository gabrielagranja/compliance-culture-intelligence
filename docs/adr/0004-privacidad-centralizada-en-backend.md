# ADR 0004: Reglas de privacidad centralizadas en el backend

**Estado:** aceptada · **Fecha:** 6-12-2026

## Contexto

La supresión complementaria solo actúa con un único grupo pequeño (`src/cci/pulse.py:276`); el frontend fija «cinco» en sus textos y calcula la priorización (`frontend/react/src/Results.tsx`). Añadir campañas y segmentos multiplica las vías de deducción por diferencia.

## Decisión

- Cálculo, priorización, privacidad y autorización se resuelven en el backend; el frontend solo presenta.
- Una única configuración contiene las reglas. Valores vigentes, que no se cambian sin decisión aprobada:

| Regla | Valor | Efecto |
| --- | --- | --- |
| Alerta de área pequeña | Plantilla < 10 | Aviso al consultor para valorar la agrupación; no suprime |
| Supresión de segmento | < 5 respuestas válidas | No se publica ningún resultado ni conteo |
| Umbral definitivo de publicación | Pendiente (vigente 5) | Decisión de Ethical Strategists |

- La supresión complementaria se generaliza antes de añadir campañas y segmentación (`openspec/changes/harden-privacy-controls`).

## Consecuencias

Pruebas de propiedades obligatorias para la deducción por diferencia. El frontend deja de contener umbrales.
