# Catálogo de acciones del Copilot de consultoría

**Fecha:** 14 de diciembre de 2026 · **Estado:** contenido de ejemplo para la demo, pendiente de validación.

## Qué es

Cuando Alejandro pregunta al Copilot qué acciones son idóneas si un indicador está por debajo de lo que debería, el Copilot responde con acciones de un catálogo versionado (`shared/findings/acciones-v0.json`), sin modelo y con su cita. Solo lo recibe la consultoría: la empresa no ve sugerencias.

## Decisiones (Gabriela, 14-12-2026)

1. **Demo con el catálogo de ejemplo.** Las 24 acciones (3 por dimensión) son sintéticas y cada respuesta lo dice: «catálogo de prueba, pendiente de validar» y «no es una recomendación de Ethical Strategists».
2. **Revisión humana antes de incorporar una recomendación.** «Usar como recomendación» solo añade la acción como propuesta, en una versión nueva en revisión de una observación de la misma dimensión. No aprueba ni publica nada; aprueba y publica solo Alejandro, como siempre.
3. **Abstención** cuando el catálogo no contiene una respuesta adecuada: sin dimensión, con varias, con equipos, áreas o personas, o sin acciones usables para esa dimensión.
4. **Alejandro validará el catálogo definitivo.** La fecha queda pendiente de acordar con él. Hasta entonces el contenido sigue marcado como de prueba.
5. **Recomendaciones reales de clientes.** No se incorporan hasta contar con su autorización y con una regla de anonimización. La lista `candidates` del catálogo está preparada y no se usa.

## Cómo se sustituye por el catálogo validado

Reemplazar `shared/findings/acciones-v0.json` por el catálogo validado, con el mismo formato, entradas en estado `validada` (con `validated_by` y `validated_at`) y una versión nueva. El código no depende del contenido y el aviso de prueba desaparece solo. `tests/test_action_catalog.py` fija las reglas que debe cumplir: posibilidades a contrastar, sin causas ni culpas y sin nombrar grupos.

## Estados de una entrada

- `prueba`: contenido de ejemplo; se ofrece, marcado como prueba.
- `candidata`: recomendación publicada, anonimizada, a la espera de validación; **no se ofrece nunca**.
- `validada`: revisada y aprobada por la persona designada; se ofrece sin aviso de prueba.

## Por qué un catálogo y no reentrenar el modelo

Hay pocos ejemplos, un modelo afinado no permite saber de dónde viene una respuesta ni retirarla, y entrenar con recomendaciones de clientes exigiría su autorización. El catálogo es citable, retirable y anonimizable. Afinar el modelo solo se plantearía con cientos de recomendaciones validadas, autorización y un conjunto de evaluación.

## Batería de evaluación

`shared/findings/bateria-preguntas-v0.json` reúne 24 preguntas tipo de Alejandro (3 formulaciones por dimensión) y 6 que no deben recibir acciones (causas, personas, grupos protegidos, incumplimientos, fuera de alcance y políticas). `tests/test_copilot_actions.py` la ejecuta contra el Copilot.

## Latencia

Las acciones responden al instante. Las consultas de políticas con Ollama pueden tardar unos dos minutos (véase [modelo local de Ollama](ollama-modelo-local.md)).
