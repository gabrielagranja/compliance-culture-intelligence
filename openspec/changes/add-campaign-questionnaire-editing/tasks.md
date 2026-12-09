# Tareas

## 1. Preguntas propias

- [x] 1.1 Definir hasta 5 preguntas propias (escala o abierta) en el borrador; verificar límites, tipos, numeración (E1…E5), aislamiento entre empresas y que no se editan tras abrir.
- [x] 1.2 Responderlas de forma anónima después de las 12 oficiales, por el acceso de empleado y por el enlace; verificar que la escala es obligatoria, los valores válidos y que se guardan aparte de las respuestas oficiales.
- [x] 1.3 Resultados para la consultora con la campaña cerrada: verificar la protección por debajo del mínimo, la ausencia de textos y de desglose por área, y que los resultados oficiales no cambian.

## 2. Edición de las preguntas oficiales (después de la demostración)

- [ ] 2.1 Guardar por campaña el texto mostrado de cada pregunta oficial y marcar las modificadas o quitadas; la versión del cuestionario de la campaña refleja que no es la oficial íntegra.
- [ ] 2.2 Excluir las preguntas modificadas o quitadas de indicadores, evolución, hallazgos, informe y portal, y no calcular sus dimensiones; verificar con pruebas de propiedades que ninguna cifra oficial usa una pregunta modificada.
- [ ] 2.3 Mostrar en el editor, antes de abrir, qué preguntas y dimensiones quedan fuera de los indicadores y de la comparación.

## Notas de implementación

- **Decisiones (Gabriela, 9-12-2026):** regla de privacidad de las preguntas propias aprobada; conformidad de Ethical Strategists para editar las oficiales, comunicada por Gabriela. Conviene registrarla por escrito en un acta.
- **Preguntas propias.** Columna `campaign_settings.custom_questions` (JSON) y tabla `custom_answers` (respuesta, pregunta, valor), sin usuario, hora ni código. Una base anterior gana la columna al arrancar. `GET …/campaigns/{id}/custom-results` solo para la consultora de la cartera y con la campaña cerrada (409 si no). Escala: fortaleza = opciones 3 y 4 sobre válidas; «No lo sé» sobre recibidas. Abierta: solo el número de respuestas, como los comentarios oficiales.
- **Limitación.** Los textos de las preguntas abiertas propias no se muestran, igual que los comentarios oficiales: su valor para la consultora es limitado hasta que exista una revisión protegida de textos libres.
