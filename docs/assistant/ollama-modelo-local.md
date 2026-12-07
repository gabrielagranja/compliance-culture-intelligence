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

Pendiente de completar con los resultados.
