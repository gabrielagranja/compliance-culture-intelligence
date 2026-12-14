# Modelo local de Ollama para el MVP

**Fecha:** 7 de diciembre de 2026 · **Decisión:** Ollama es el proveedor del Compliance Intelligence Copilot para la demo. Claude y GPT siguen preparados por configuración; su evaluación queda pendiente de credenciales autorizadas, sin contratar ninguna API ahora.

## Equipo de referencia

- Intel Core i7-1255U, 10 núcleos y 12 hilos.
- 15,7 GB de RAM.
- Gráfica integrada Intel Iris Xe, sin GPU dedicada ni VRAM propia, por lo que la inferencia se hace en la CPU.
- 56 GB libres en disco.

## Elección

**`qwen2.5:7b-instruct`, de 4,68 GB (Q4_K_M).** Sustituye al 3B como modelo por defecto (`CCI_OLLAMA_MODEL`).

| Candidato | Descarga | Motivo |
| --- | --- | --- |
| `qwen2.5:7b-instruct` | 4,68 GB | **Elegido.** Cabe en 16 GB (unos 6-7 GB en uso con contexto de 8192), es de la misma familia que el 3B (misma plantilla y salida JSON con esquema, así que la comparación aísla la capacidad), y es sólido en español y en salidas estructuradas. |
| `qwen3:8b` | 5,23 GB | Genera razonamiento intermedio que, en la CPU, multiplica la latencia. |
| `llama3.1:8b` | 4,92 GB | Más débil en español. |
| `gemma2:9b` | 5,44 GB | Más lento, sin ventaja clara para esta tarea. |
| `qwen2.5:14b-instruct` | 8,99 GB | Varios minutos por llamada en esta CPU y memoria justa. |

**Configuración del adaptador:**
- `CCI_OLLAMA_TIMEOUT`: 600 s por defecto.
- `CCI_OLLAMA_NUM_CTX`: 8192 por defecto.
- El modelo se mantiene cargado 30 minutos entre llamadas.
- Temperatura 0 y semilla 7.

## Evaluación funcional acotada

Una sola ejecución de cada evaluación existente, con datos sintéticos y los mismos controles del producto, sin relajarlos. Los informes, fuera de Git, están en `data/hypotheses_eval/` y `data/assistant_eval/ollama-7b/`.

### Hipótesis: seis hallazgos de Empresa 1

Comando: `cci hypotheses-eval --generator ollama --limit 6`.

**Resultados:**
- 18 afirmaciones: 5 aceptadas (28 %) y 2 borradores creados.
- Ninguna abstención y ningún respaldo determinista.
- Mediana de 265 s por llamada (máximo de 283 s).
- 7.165 tokens de entrada y 3.416 de salida; coste 0.

**Motivos de rechazo:**
- cifras no respaldadas: 16;
- causalidad: 7;
- comparación con estudios públicos: 6;
- falta un resultado de la empresa: 3.

**Hallazgo y corrección.** Cuatro de las cinco afirmaciones aceptadas atribuían causas de forma atenuada («Es posible que la mejora… se deba a una campaña de comunicación», «haya sido afectada por la reciente campaña»). Algunas incluían además hechos inventados («lanzada en noviembre», «en un solo mes»). La verificación se ha **endurecido**: ahora reconoce el subjuntivo y la pasiva causales («se deba a», «afectado por», «influido por»), y estos ejemplos reales se añaden como casos de regresión. Reaplicada sobre las salidas guardadas, sin volver a llamar al modelo, solo quedaría aceptada 1 de las 5.

El protocolo no es comparable con el del 3B: aquella fue una prueba de tres hallazgos (`tests/test_grounding_real.py`).

**Lectura.** El 7B propone más y obedece mejor el formato, pero sigue inventando cifras y causas. La verificación y la revisión de Alejandro siguen siendo imprescindibles.

### Asistente de políticas: 18 consultas

**Resultados** (ver `docs/assistant/comparacion-generadores.md`):
- 15 de 18 aciertos (la línea base extractiva logra 16).
- Ninguna respuesta sin respaldo mostrada.
- 2 respaldos extractivos por 3 afirmaciones no respaldadas detectadas, entre ellas un error de fondo sobre el límite de regalos.
- Unos 7 minutos en total, del orden de 40 s por respuesta generada en esta CPU.

### Recomendación para la demo

- **Copiloto con Ollama**, con el rótulo de modo visible. Las preguntas de resultados no usan el modelo, así que responden al instante.
- **Avisar de la latencia** de las preguntas de políticas: **planificar unos dos minutos por consulta**. La evaluación de 18 consultas midió del orden de 40 s por respuesta generada; una consulta medida el 14-12-2026 con el modelo cargado y cuatro citas tardó 128 s. Es inferencia en CPU (sin GPU), y varía con la carga del equipo. Con Ollama activo el tiempo de espera por consulta es el de `CCI_OLLAMA_TIMEOUT` (600 s).
- **Las acciones sugeridas no usan el modelo** y responden al instante (ver [catálogo de acciones](catalogo-de-acciones.md)).
- **Modo extractivo como alternativa** si el equipo va cargado: `--copilot-generator extractive`. Responde al instante y está rotulado.
- **Hipótesis con el modelo** solo como demostración en diferido: cuatro minutos por hallazgo no permiten usarlas en directo.
