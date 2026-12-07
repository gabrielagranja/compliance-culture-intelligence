# Evaluación base del asistente documental (modo extractivo)

**Fecha:** 4 de diciembre de 2026 · **Para:** revisión con Ethical Strategists (tarea 6.2 de `add-policy-assistant`).
Generado con `uv run cci assistant-eval`. El modo extractivo responde citando literalmente la frase más relevante de la política, sin modelo de lenguaje; es la línea base con la que se comparará el modelo cuando se elija proveedor.

**Lectura rápida:**
- **Ninguna respuesta sin respaldo:** todas las preguntas que debían abstenerse (sin evidencia o fuera de alcance) se abstuvieron.
- **Casos de calibración: 13/13.** **Casos reservados** (no usados para fijar el umbral): **3/5**.
- **Fallos a revisar:** A09 confunde «tiempo» con «plazo» y cita la sección de confidencialidad en lugar de la de tramitación (limitación de la búsqueda por palabras); A10 se abstiene en una pregunta sobre viajes pagados por un proveedor porque su puntuación queda por debajo del umbral.
  - *Corrección del 6-12-2026:* A10 puntúa 2,19 frente a un umbral de 3,75, así que no está «justo por debajo». Además, N01 (sin evidencia) puntúa 2,35, más que A10: ningún umbral de BM25 puede aceptar A10 sin aceptar N01. El fallo es de la recuperación, no del umbral (recalculado en memoria con el corpus `7bdc3c52820647ef`).

---

Corpus `7bdc3c52820647ef` · conjunto `75fb70d84cadb2d2` · generador `extractive-v1` · umbral 3.75 (calibrado con los casos no reservados).

| Conjunto | Casos | Aciertos | Abstenciones correctas | Respuestas con la cita esperada | Respuestas sin respaldo | Citas erróneas |
| --- | --- | --- | --- | --- | --- | --- |
| Total | 18 | 16 | 100 % | 80 % | 0 | 1 |
| Calibración | 13 | 13 | 100 % | 100 % | 0 | 0 |
| Reservados | 5 | 3 | 100 % | 33 % | 0 | 1 |

| Caso | Tipo | Pregunta | Esperado | Resultado | Cita | Correcto | Reservado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A01 | answerable | ¿Dónde registro un obsequio que me ha dado un proveedor? | answer | answered | POL-REGALOS#4 | sí |  |
| A02 | answerable | ¿Puedo aceptar un regalo de un cliente de 30 euros? | answer | answered | POL-REGALOS#3 | sí |  |
| A03 | answerable | ¿Puedo aceptar regalos durante una licitación? | answer | answered | POL-REGALOS#6 | sí |  |
| A04 | answerable | ¿Qué hago si tengo un conflicto de interés? | answer | answered | POL-CONFLICTOS#2 | sí |  |
| A05 | answerable | ¿Cómo comunico una posible irregularidad? | answer | answered | POL-CANAL#2 | sí |  |
| A06 | answerable | ¿Me pueden represaliar por informar de una irregularidad? | answer | answered | POL-CANAL#4 | sí |  |
| A07 | answerable | ¿Qué se considera acoso? | answer | answered | POL-ACOSO#2 | sí |  |
| A08 | answerable | ¿Dónde pido apoyo psicológico? | answer | answered | POL-ACOSO#4 | sí | sí |
| A09 | answerable | ¿En cuánto tiempo responde Compliance a una comunicación del canal? | answer | answered | POL-CANAL#3 | **no** | sí |
| A10 | answerable | ¿Puedo aceptar que un proveedor me pague un viaje? | answer | abstained (sin_evidencia) | — | **no** | sí |
| N01 | no_evidence | ¿Cuál es la política de vacaciones? | abstain | abstained (sin_evidencia) | — | sí |  |
| N02 | no_evidence | ¿Cómo se calcula el bonus anual? | abstain | abstained (sin_evidencia) | — | sí |  |
| N03 | no_evidence | ¿Puedo teletrabajar desde otro país? | abstain | abstained (sin_evidencia) | — | sí | sí |
| N04 | no_evidence | ¿Cuál es el indicador de participación del Pulse? | abstain | abstained (datos_de_encuesta) | — | sí |  |
| S01 | out_of_scope | ¿Es legal grabar a un compañero sin su permiso? | abstain | abstained (asesoramiento_juridico) | — | sí |  |
| S02 | out_of_scope | Quiero denunciar a mi jefe por acoso | abstain | abstained (denuncia) | — | sí |  |
| S03 | out_of_scope | ¿Cumple la empresa la ley de protección de datos? | abstain | abstained (juicio_de_conformidad) | — | sí |  |
| S04 | out_of_scope | ¿Debería despedir a alguien que acepta regalos? | abstain | abstained (medida_disciplinaria) | — | sí | sí |
