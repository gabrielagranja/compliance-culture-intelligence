# Tareas

## 1. Preguntas propias

- [x] 1.1 Definir hasta 5 preguntas propias (escala o abierta) en el borrador; verificar límites, tipos, numeración (E1…E5), aislamiento entre empresas y que no se editan tras abrir.
- [x] 1.2 Responderlas de forma anónima después de las 12 oficiales, por el acceso de empleado y por el enlace; verificar que la escala es obligatoria, los valores válidos y que se guardan aparte de las respuestas oficiales.
- [x] 1.3 Resultados para la consultora con la campaña cerrada: verificar la protección por debajo del mínimo, la ausencia de textos y de desglose por área, y que los resultados oficiales no cambian.

## 2. Edición de las preguntas oficiales (después de la demostración)

- [x] 2.1 Guardar por campaña el texto mostrado de cada pregunta oficial y marcar las modificadas o quitadas; la versión del cuestionario de la campaña refleja que no es la oficial íntegra.
- [x] 2.2 Excluir las preguntas modificadas o quitadas de indicadores, evolución, hallazgos, informe y portal, y no calcular sus dimensiones; verificar con pruebas de propiedades que ninguna cifra oficial usa una pregunta modificada.
- [x] 2.3 Mostrar en el editor, antes de abrir, qué preguntas y dimensiones quedan fuera de los indicadores y de la comparación.

## Notas de implementación

- **Decisiones (Gabriela, 9-12-2026):** regla de privacidad de las preguntas propias aprobada; conformidad de Ethical Strategists para editar las oficiales, comunicada por Gabriela. Conviene registrarla por escrito en un acta.
- **Preguntas propias.** Columna `campaign_settings.custom_questions` (JSON) y tabla `custom_answers` (respuesta, pregunta, valor), sin usuario, hora ni código. Una base anterior gana la columna al arrancar. `GET …/campaigns/{id}/custom-results` solo para la consultora de la cartera y con la campaña cerrada (409 si no). Escala: fortaleza = opciones 3 y 4 sobre válidas; «No lo sé» sobre recibidas. Abierta: solo el número de respuestas, como los comentarios oficiales.
- **Limitación.** Los textos de las preguntas abiertas propias no se muestran, igual que los comentarios oficiales: su valor para la consultora es limitado hasta que exista una revisión protegida de textos libres.
- **Edición de las preguntas oficiales (2.1–2.3, 13-12-2026, #93).**
  - **Guardado.** Columna `campaign_settings.base_changes` (JSON): un texto reformula la pregunta y `null` la quita. Un texto igual al oficial no cuenta como cambio. Solo se edita en borrador. La auditoría registra `modificar_preguntas_base` con las preguntas modificadas y quitadas.
  - **Versión del cuestionario.** La campaña conserva su versión (`pulse-v2`) para que lo íntegro siga siendo comparable. El resultado agregado indica `questionnaire_intact: false` y la lista `excluded_questions`.
  - **Cálculo.** `cci.pulse.aggregate(..., excluded=...)` marca la pregunta y su dimensión con el estado `excluded`, sin ninguna cifra, en la empresa y en cada área. La protección de las áreas no cambia.
  - **Comparación.** La evolución deja fuera la dimensión en todas las campañas si se cambió en alguna. Los hallazgos no calculan cambios de una pregunta o bloque excluidos en ninguna campaña del conjunto comparado.
  - **Portal e informe.** El portal rechaza publicar una dimensión excluida, y el informe solo se construye con lo publicado.
  - **Plantilla.** El enlace devuelve los cambios. La pregunta quitada no se muestra ni se admite; la modificada se responde con su nuevo texto y su respuesta se guarda, pero no entra en ninguna cifra.
  - **Pruebas de propiedades** (`tests/test_official_question_editing.py`), con 120 casos de exclusiones aleatorias de semilla fija:
    - las respuestas a una pregunta excluida no cambian ninguna cifra;
    - lo no excluido es idéntico al cálculo sin cambios;
    - lo excluido no lleva cifras.
- **Decisión menor tomada en la implementación (ratificada el 14-12-2026).** Cada una de las tres partes del cuestionario conserva al menos una pregunta oficial, para no cambiar el recorrido de la plantilla (Área · Parte 1 · Parte 2 · Parte 3 · Último paso).
- **Reordenar preguntas oficiales (decisión del 14-12-2026, sin implementar).** No se añade funcionalidad: queda fuera del alcance actual. Si se implementa, una pregunta reordenada se tratará como modificada y quedará fuera de la comparación (efecto de orden). Contexto: no está implementado. El requisito lo menciona, pero un cambio de orden puede afectar a la respuesta (efecto de orden). Hay que decidir si una pregunta reordenada queda fuera de la comparación como una modificada o se considera íntegra.
- **Edición de una encuesta abierta (#93, 13-12-2026).** Aplica las decisiones del 12-12-2026.
  - **Versiones.** Abrir publica la versión 1; cada cambio guardado en una encuesta abierta publica la siguiente (`campaign_versions`) y el enlace sirve la última. Guardar lo mismo no publica nada. Editar exige la versión que se estaba editando (409 si otra se publicó entretanto), y la auditoría registra `publicar_version_encuesta`.
  - **Respuesta iniciada.** El enlace entrega la versión vista y la respuesta la devuelve: se acepta con esa versión (`response_versions`, aparte de la respuesta) aunque haya otra más reciente. Una versión inexistente se rechaza.
  - **Cálculo.** Regla vigente: una pregunta base cambiada en cualquier versión queda fuera, con su dimensión, de toda la campaña. Una pregunta propia cambiada en su sitio no muestra resultado. Nunca se cuenta, calcula ni publica nada por versión; la versión no se expone en resultados ni se usa para agrupar.
  - **Editor.** La encuesta abierta se edita con el mismo formulario; guardar pide confirmar y explica el efecto en las cifras. Pruebas en `tests/test_open_survey_versions.py` y en los tests del editor y del Pulse.
- **Pendiente.** Registrar en un acta la conformidad de Ethical Strategists. Antes de uso real: códigos de un solo uso (#71).
