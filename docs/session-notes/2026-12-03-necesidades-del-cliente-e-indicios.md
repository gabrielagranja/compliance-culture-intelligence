# Sesión de trabajo: necesidades del cliente e indicios de riesgo

**Fecha:** 2026-12-03 (hora de Madrid)  
**Estado:** decisiones tomadas por Gabriela Granja  
**Antecedente:** [Decisión de datos del cliente](2026-12-03-decision-de-datos-del-cliente.md)

## Necesidad planteada por Ethical Strategists

Para el cliente es crítico que, en la empresa donde se aplique el caso real, la herramienta permita:

1. **Encontrar indicios de posibles incumplimientos** normativos o legales.
2. Saber si las personas encuestadas **confían en los canales de comunicación**: el canal ético o la posibilidad de trasladar la información a la Dirección o a Compliance.
3. Saber si los empleados perciben que **la actuación de la empresa es coherente con sus valores declarados**.

## Decisiones

| N.º | Decisión | Motivo |
| --- | --- | --- |
| 1 | Los **indicios** se definen como **señales de riesgo agregadas** que el profesional de compliance revisa y prioriza. No son juicios de conformidad ni conclusiones de incumplimiento. | Responde a la necesidad del cliente sin contradecir la exclusión de juicios de conformidad normativa, asesoramiento jurídico, perfilado individual y uso disciplinario. |
| 2 | El **caso real** en una empresa queda como **piloto posterior al MVP**. El MVP lo demuestra con datos públicos y registros simulados de Pulse. | Aplicar la herramienta a empleados reales exige garantías que no caben en el prototipo académico: información a los participantes, anonimato, conservación mínima y, probablemente, una evaluación de impacto en protección de datos. |
| 3 | En la fuente de Malasia, **F2, G5 e I4 se incorporan como indicadores de alerta**: el porcentaje de acuerdo (5–7 en la escala 1–7) señala un posible riesgo. | Son las preguntas inversas que señaló el cliente. Tratan de recortes en contabilidad y auditoría a costa de la calidad (F2), contabilidad creativa para evitar impuestos (G5) y ajustes de la dirección a los informes financieros sin conflicto (I4). |

## Correspondencia con los datos públicos

Los datos públicos sirven para construir y validar la metodología y para ofrecer referencias de comparación. No describen la empresa del caso real.

| Pregunta del cliente | Malasia (percepción de la dirección) | OSH Pulse 2025 (percepción de trabajadores) |
| --- | --- | --- |
| Indicios de posible incumplimiento | F2, G5, I4 como indicadores de alerta | Acoso o intimidación (`b1_3`), violencia de terceros (`b1_2`), ausencia de consulta sobre riesgos psicosociales (`e1_3`), monitorización digital personal (`a2_1`, `a2_5`) |
| Confianza en los canales | B2, B6, B7, C1, C2, C3, C7 | Comodidad para hablar con el responsable (`e2_2`), temor a consecuencias en la carrera (`e2_1`), comunicación deficiente (`b1_4`) |
| Coherencia entre actuación y valores | B3, B9, C5, C6, D1, D3, D4, D6, D8, D9, D10 | Sin pregunta directa; falta de reconocimiento (`b1_6`) como aproximación indirecta |

La asignación de cada ítem a una pregunta es una propuesta de trabajo pendiente de validar con Ethical Strategists y de contrastar con las dimensiones del modelo de Kaptein.

**Huecos que los datos públicos no cubren:** confianza en el canal ético y en su confidencialidad, temor a represalias y confianza en Compliance. Además, la fuente de Malasia refleja la visión de propietarios-gerentes y contables, no la de la plantilla. Estos huecos se cubrirán con el cuestionario Pulse de la empresa del piloto.

## Garantías para el cuestionario del piloto

- Tres bloques alineados con el modelo de Kaptein: coherencia con los valores, confianza en los canales y conducta observada por categorías, sin pedir nombres ni detalles.
- Solo resultados agregados, con supresión de grupos pequeños y supresión complementaria.
- **La encuesta no es un canal de denuncias.** Quien quiera comunicar un hecho concreto será redirigido al canal interno de información, que tiene sus propias garantías conforme a la Ley 2/2023, de protección de las personas que informen sobre infracciones normativas.
- Ninguna respuesta se usa para identificar, evaluar o sancionar a personas.

## Próximos pasos

- **Proyecto:** añadir los indicadores de alerta y agrupar los indicadores de Malasia por las tres preguntas del cliente.
- **Proyecto:** ETL de OSH Pulse con indicadores ponderados para España.
- **Proyecto:** abrir el cambio OpenSpec del cuestionario Pulse con los tres bloques y las garantías anteriores.
- **Ethical Strategists:** validar la asignación de ítems a cada pregunta y la versión del modelo de Kaptein.

## Resolución posterior

*Nota del 6-12-2026:* la decisión 3 fue sustituida por la decisión 1 del [acta de alertas, participación y Pulse](2026-12-03-alertas-participacion-y-pulse.md). El caso real sigue fuera del MVP; los requisitos de consultoría con datos sintéticos están en el [acta del 6-12-2026](2026-12-06-requisitos-mvp-y-decisiones.md).
