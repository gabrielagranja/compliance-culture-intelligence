# Sesión de trabajo: preguntas de alerta, participación y cuestionario Pulse

**Fecha:** 2026-12-03 (hora de Madrid)  
**Estado:** decisiones de Ethical Strategists recibidas; dos puntos del Pulse pendientes  
**Antecedente:** [Necesidades del cliente e indicios](2026-12-03-necesidades-del-cliente-e-indicios.md)

## Hallazgo presentado al cliente

Al calcular las preguntas F2, G5 e I4 de la fuente de Malasia como indicadores de alerta, entre el 73,5 % y el 82,3 % de las respuestas quedaban del lado del acuerdo con afirmaciones como «alto potencial de contabilidad creativa para evitar impuestos». La evidencia indica que ese valor no refleja un riesgo real:

- Las tres preguntas se correlacionan positivamente con las preguntas redactadas en sentido favorable de su mismo bloque. En el bloque G, la correlación de Spearman de G5 con G1–G4 va de +0,18 a +0,29; en el bloque I, la de I4 con I1–I3 va de +0,35 a +0,47. Si se leyeran en sentido negativo, cabría esperar correlaciones negativas.
- Sus medias en la escala 1–7 (F2 5,02; G5 5,23; I4 5,31) son similares a las del resto de preguntas de la sección (5,41–5,85).
- El artículo de datos (Zainal et al., 2024, *Data in Brief* 57, 110868) no menciona preguntas inversas ni su recodificación, e indica que ya se descartaron 26 respuestas en línea recta.

La interpretación más probable es un **sesgo de aquiescencia**: muchas personas respondieron «de acuerdo» sin atender al sentido de cada pregunta.

## Decisiones de Ethical Strategists

| N.º | Decisión |
| --- | --- |
| 1 | **F2, G5 e I4 no se muestran como indicadores.** Se documentan como hallazgo de calidad del dato (probable sesgo de aquiescencia) con la evidencia anterior. Además, pertenecen a la parte financiera de la encuesta, que queda fuera del MVP. Escribir a los autores es opcional, en paralelo y sin bloquear el trabajo. Esta decisión sustituye a la decisión 3 del acta de necesidades del cliente. |
| 2 | **La participación se muestra en la ficha de la fuente**, no junto a los indicadores, para no confundirla con la participación de la plantilla en el Pulse. Formulación acordada: 546 cuestionarios enviados, 218 respondidos (39,9 %) y 181 válidos (33,2 % de los enviados), con muestreo de conveniencia. |
| 3 | **Nuevo cuestionario Pulse.** Las 12 preguntas se han reescrito con un enfoque positivo, en el que todas las respuestas son igualmente válidas. Se abandona el formato de acuerdo y desacuerdo: cada pregunta tiene sus propias cuatro opciones ordenadas de menos a más, sin punto medio, codificadas de 1 a 4, y una opción «No lo sé» aparte. |
| 4 | **Vocabulario del panel:** se hablará de **«fortalezas»** y **«oportunidades de mejora»** en lugar de «favorable» y «riesgo». En el código, «fortaleza» equivale al indicador favorable actual: las dos opciones de la derecha (3 y 4). |

## Pendiente del cliente

- Confirmar el tratamiento de «No lo sé». Su propuesta es mostrarlo aparte, fuera de la base del indicador, como ya hace el cálculo con las respuestas no sustantivas.
- Hacer la prueba previa del cuestionario con 5 o 6 personas.

## Referencias

- La tabla de preguntas, las respuestas y el cálculo de los indicadores del Pulse están en la página de Notion «Información para Gabriela», de Ethical Strategists. Su contenido se incorporará al cambio OpenSpec del cuestionario cuando se disponga del texto.

## Próximos pasos

- **Proyecto:** retirar F2, G5 e I4 del manifiesto de Malasia y registrarlas como hallazgo de calidad en la evaluación de la fuente y en el EDA.
- **Proyecto:** añadir la ficha de la fuente con las cifras de participación acordadas.
- **Proyecto:** cuando se disponga del cuestionario, abrir el cambio OpenSpec del Pulse con las 12 preguntas, la escala de 1 a 4, «No lo sé» fuera de la base y el vocabulario de fortalezas y oportunidades de mejora.
- **Opcional:** escribir a la autora de contacto del estudio para confirmar el tratamiento de las preguntas inversas.

## Resolución posterior

*Nota del 6-12-2026:* F2, G5 e I4 se retiraron de los indicadores, la ficha de la fuente muestra la participación acordada y el cuestionario Pulse v2 está implementado (`shared/pulse/questionnaire-v2.json`). Siguen pendientes la confirmación de «No lo sé» y la prueba previa.
