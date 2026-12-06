# ADR 0007: Compliance Intelligence Copilot

**Estado:** aceptada · **Fecha:** 6-12-2026

## Contexto

La experiencia conversacional es un requisito importante del cliente. El asistente actual verifica citas literales, pero no el texto que redacta un modelo de lenguaje: en la evaluación con Ollama, A09 añadió una afirmación inventada apoyada en una cita válida (`docs/assistant/comparacion-generadores.md`). Claude y GPT no están evaluados.

## Decisión

- El modo extractivo sigue siendo la línea base y el respaldo.
- El modo generativo solo muestra respuestas cuyas citas y afirmaciones estén respaldadas por la evidencia; si no, recurre al modo extractivo o se abstiene.
- Se mantienen el control de alcance y las abstenciones.
- El Copilot solo consulta el corpus autorizado y resultados agregados publicados de la empresa del usuario.
- Hasta que Ethical Strategists revise su evaluación, el Copilot se presenta como capacidad en evaluación, no validada.

## Consecuencias

Hace falta verificar las afirmaciones y evaluar cada proveedor frente a la línea base (`openspec/changes/add-consultancy-mvp`, capacidad `compliance-copilot`).
