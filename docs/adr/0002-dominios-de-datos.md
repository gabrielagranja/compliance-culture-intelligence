# ADR 0002: Tres dominios de datos separados

**Estado:** aceptada · **Fecha:** 6-12-2026

## Decisión

| Dominio | Contenido | Uso |
| --- | --- | --- |
| Público de investigación | Malasia y OSH Pulse 2025 | Indicadores de referencia, EDA, entrenamiento y evaluación del modelo |
| Sintético del piloto | Empresa 1 y Empresa 2 de demostración | Verificar la plataforma: paneles, evolución, permisos, privacidad y revisión humana |
| Privado de clientes | Futuras empresas reales | Diagnóstico de cada empresa, aislado; excluido del entrenamiento |

- Cada registro lleva su origen; los cálculos fallan si reciben orígenes mezclados (amplía la separación ya implementada en `src/cci/origin.py`).
- Los datos sintéticos **no** validan la capacidad predictiva del modelo.
- Las variables sintéticas de segmentación propuestas no autorizan a recogerlas de empleados reales.

## Consecuencias

El MVP no trata datos privados de clientes. Antes de un piloto real hacen falta las garantías de `docs/governance.md` (información a participantes, EIPD, conservación).
