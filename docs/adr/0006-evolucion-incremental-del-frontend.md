# ADR 0006: Evolución incremental del frontend

**Estado:** aceptada · **Fecha:** 6-12-2026

## Decisión

- No se reescribe la aplicación React desde cero. Se conservan los componentes con valor técnico o funcional: el recorrido del Pulse, la presentación de grupos protegidos, la validación del contrato documental y los indicadores públicos estáticos.
- Empresa, campañas, resultados del Pulse, segmentación, revisión de hallazgos y publicación pasan a cargarse desde la API, con controles en el servidor.
- Se corrigen las afirmaciones de la interfaz que exceden lo verificado (`Home.tsx`, hallazgo H03).
- El diseño visual se puede rehacer (ADR 0008).

## Consecuencias

Se introduce un router y la carga por API; los JSON importados al compilar quedan solo para los datos públicos estáticos. Las pruebas usan fixtures, no cifras del dataset de demostración.
