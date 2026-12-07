# Comparación de generadores del asistente documental

**Fecha:** 4 de diciembre de 2026 · **Cambio:** `add-policy-assistant`, tarea 5.2.
Mismo corpus (`7bdc3c52`), mismas 18 consultas (`75fb70d8`) y mismo umbral de búsqueda (3,75), calibrado con el modo extractivo. Se generan con `uv run cci assistant-eval --generator <extractive|ollama|claude|openai>`.

| Generador | Modelo | Aciertos (18) | Calibración (13) | Reservados (5) | Respuestas sin respaldo | Citas erróneas |
| --- | --- | --- | --- | --- | --- | --- |
| Extractivo (línea base) | — | 16 | 13 | 3 | 0 | 1 |
| Ollama (local) | `qwen2.5:3b-instruct`, digest `357c53fb659c`, temperatura 0, semilla 7 | 16 | 13 | 3 | 0 | 1 |
| Ollama (local, 7-12-2026, con verificación de afirmaciones) | `qwen2.5:7b-instruct`, digest `845dbda0ea48`, temperatura 0, semilla 7 | 15 | 12 | 3 | 0 | 2 |
| Claude | `claude-opus-5-5`, esfuerzo `low` | pendiente | | | | |
| GPT | por definir (`CCI_OPENAI_MODEL`) | pendiente | | | | |

Las columnas de Claude y GPT se completarán cuando haya credenciales configuradas (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY` y `CCI_OPENAI_MODEL`). El modelo local se ejecutó dos veces con el mismo resultado.

## Lectura

- **El modelo local iguala a la línea base**, pero no la supera: los dos fallos tienen su origen en la búsqueda, no en la generación. En A10 ninguna sección supera el umbral y el modelo no llega a consultarse. En A09 la búsqueda no recupera la sección de tramitación («plazo» frente a «tiempo»).
- **Las respuestas del modelo son más naturales** que la frase literal del modo extractivo (por ejemplo, «Debes registrar el obsequio en el registro de regalos»), y siempre van acompañadas de una cita literal verificada.
- **Riesgo observado en A09:** el modelo afirmó que «Compliance responde a una comunicación del canal en cuanto se comunica», algo que la política no dice, apoyándose en una cita válida de otra sección. La verificación garantiza que la cita existe en el corpus, no que respalde la afirmación. Por eso la revisión humana con Ethical Strategists sigue siendo necesaria y el panel debe mostrar siempre la cita junto a la respuesta.
- **El modelo cita a veces frases de más** de la misma política; son frases reales, pero conviene revisarlo en la valoración funcional.

## Modelo local de 7B con verificación de afirmaciones (7 de diciembre de 2026)

Misma evaluación, ahora con la verificación de afirmaciones de `add-consultancy-mvp` 7.1 (ver `docs/assistant/ollama-modelo-local.md`):
- **15 de 18 aciertos, uno menos que la línea base.** Ninguna respuesta sin respaldo llegó a mostrarse.
- **7 respuestas generativas.** Dos pasaron al respaldo extractivo porque la verificación detectó 3 afirmaciones no respaldadas.
- **En A02 el modelo se equivocó en el fondo.** Afirmó que «un regalo de 30 euros no es aceptable», cuando la política admite hasta 50 euros. La verificación lo detectó por la cifra y la cobertura, y se mostró la frase literal de la política.
- **A04 es el fallo nuevo.** El modelo eligió una frase real de la sección correcta, pero no la esperada («consulta a Compliance antes de actuar»).
- **A09 y A10 siguen fallando por la búsqueda,** igual que con el 3B.

**Conclusión.** El modelo local no supera la línea base en aciertos. Aporta respuestas más naturales, y la verificación impide que sus errores lleguen a la persona usuaria.

## Diseño que lo hace posible

Con un modelo de 3.000 millones de parámetros, pedirle que copiara la cita produjo contradicciones y abstenciones injustificadas. Los generadores reciben ahora las frases numeradas y eligen las que respaldan la respuesta. La cita literal sale del corpus y se verifica igual que en el modo extractivo (ver `openspec/changes/archive/2026-12-06-add-policy-assistant/design.md`, decisiones 4 y 5).
