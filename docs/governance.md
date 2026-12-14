# Gobernanza de Compliance Culture Intelligence

**Estado:** vigente; actualizado el 6-12-2026 con los requisitos del MVP de consultoría.<br>
**Responsable de mantener este documento:** Gabriela Granja.

Este documento es la fuente de verdad del **propósito, el público, el alcance y las responsabilidades** de Compliance Culture Intelligence. El README enlaza a este documento. Los requisitos del cliente y su trazabilidad están en [requisitos del MVP](product/requisitos-mvp.md); las decisiones de arquitectura, en [ADR](adr/README.md); el comportamiento verificable, en OpenSpec.

## Para qué existe

El proyecto final de la especialización en IA de Factoría F5 busca validar si es posible convertir datos de encuestas en indicadores agregados, trazables y reproducibles, entrenar y evaluar un modelo de aprendizaje automático útil para compliance, y responder preguntas sobre políticas internas de ejemplo con un asistente de IA que cite sus fuentes. El resultado esperado es un prototipo académico ejecutable y evaluado, desarrollado por Gabriela Granja en tres semanas.

Desde el 6 de diciembre de 2026, a petición de Ethical Strategists, el MVP debe representar además el ciclo completo de su consultoría de cultura de cumplimiento con datos sintéticos: cartera de empresas, campañas Pulse, evolución, segmentación protegida, hallazgos revisados por una persona y publicación a la empresa.

## Para quién se construye

| Público | Necesidad o papel |
| --- | --- |
| Profesional de compliance | Usuario objetivo. Consulta los indicadores, entiende de dónde proceden y decide qué hallazgos merecen revisión. Necesita responder tres preguntas: si existen indicios de posibles incumplimientos, si las personas confían en los canales de comunicación (canal ético, Dirección o Compliance) y si perciben que la actuación de la empresa es coherente con sus valores declarados. |
| Ethical Strategists | Contraparte propuesta para la validación funcional. Ayuda a revisar la utilidad del prototipo, la interpretación de los indicadores y los casos del asistente. |
| Factoría F5 | Evalúa el proyecto académico. Queda pendiente confirmar el encaje con su rúbrica y los entregables obligatorios. |
| Empleado ficticio | Perfil de demostración para recorrer la bienvenida, responder Pulse y consultar el asistente. |
| Consultor de Ethical Strategists | Gestiona su cartera de empresas, revisa y valida los hallazgos y publica resultados y recomendaciones. |
| Usuario corporativo ficticio | Consulta solo los resultados publicados de su empresa y descarga el informe aprobado. |

## Qué incluye el MVP

| Capacidad | Resultado esperado |
| --- | --- |
| Ingesta de datos públicos | Cargar y validar un dataset real. Documentar fuente, versión, condiciones de reutilización, variables y transformaciones. |
| Dashboard | Mostrar distribuciones e indicadores agregados, organizados según las tres preguntas del profesional de compliance y presentados como **fortalezas** y **oportunidades de mejora**. Mostrar la participación de cada fuente pública en su ficha, separada de los indicadores, y la de la plantilla en el Pulse cuando exista un denominador válido. Comparar periodos cuando la fuente permita una comparación defendible. |
| Asistente documental | Consultar entre dos y cinco políticas de ejemplo mediante recuperación documental. Mostrar la fuente que respalda cada respuesta y abstenerse cuando falte evidencia. Evaluarlo con al menos diez consultas, incluidas preguntas sin respaldo documental. |
| Bienvenida y Pulse | Demostrar un recorrido web con un perfil ficticio, un paquete de bienvenida y preguntas diferenciadas de percepción y aprendizaje. El cuestionario Pulse de Ethical Strategists tiene 12 preguntas con enfoque positivo, cuatro opciones propias por pregunta (de 1 a 4, sin punto medio) y «No lo sé» aparte. El MVP usa registros simulados; la aplicación en una empresa real queda para un piloto posterior. |
| Modelo de aprendizaje automático | **Entregable obligatorio** desde la decisión de alcance del 3 de diciembre de 2026. Clasificador de la exposición declarada a acoso o intimidación entre asalariados de OSH Pulse 2025, comparado con una línea base, evaluado sobre datos reservados con métricas adecuadas al desbalance y revisado por equidad. Se usa solo para identificar en agregado las condiciones asociadas; nunca para puntuar o señalar a personas. La clasificación temática de textos queda como posible ampliación si aparece un corpus etiquetado adecuado. |
| Ciclo de consultoría | Base sintética multiempresa con campañas, comparación temporal, segmentación protegida, hallazgos con evidencia y revisión humana, portal corporativo, informe aprobado y Compliance Intelligence Copilot. Requisitos y criterios de aceptación en [requisitos del MVP](product/requisitos-mvp.md); especificación en `openspec/changes/add-consultancy-mvp`. |

El MVP excluye la auditoría y certificación, los juicios de conformidad normativa, el asesoramiento jurídico, el perfilado individual, el uso disciplinario y la gestión de denuncias. También quedan fuera las integraciones con sistemas corporativos, el despliegue comercial, la recogida de datos de empleados reales y la implementación en Microsoft Foundry o Azure, que forman parte del roadmap posterior ([ADR 0003](adr/0003-ejecucion-incremental-sin-congelacion.md)).

**Indicios de posible incumplimiento.** Son señales de riesgo agregadas que orientan qué áreas merecen revisión por un profesional. No acreditan un incumplimiento ni sustituyen una investigación, y nunca se atribuyen a personas. La encuesta no es un canal de denuncias: quien quiera comunicar un hecho concreto debe ser redirigido al canal interno de información de la organización.

**Piloto en una empresa real.** Queda fuera del MVP. Antes de aplicarlo deberán definirse la información a los participantes, el anonimato y la supresión de grupos pequeños, los plazos de conservación y la evaluación de impacto en protección de datos que corresponda.

## Cómo tratamos los datos y las respuestas de IA

- **Procedencia.** Registrar la cita, los permisos de reutilización y la correspondencia entre las variables analizadas y el cuestionario. Los registros simulados se identifican en la demo y se mantienen fuera de los cálculos sobre datos públicos.
- **Privacidad.** Trabajar con los campos necesarios para el indicador. Mantener credenciales y datos identificativos de empleados fuera del repositorio. Si se publican desgloses, documentar la supresión de grupos pequeños y la supresión complementaria cuando los totales permitan deducir un dato oculto.
- **Interpretación.** Mostrar qué población y pregunta representa cada indicador. Calcularlo con reglas reproducibles y describirlo como percepción declarada cuando corresponda. Informar de los límites de la muestra, los pesos y los valores faltantes cuando afecten al resultado.
- **Asistente documental.** Usar las políticas de ejemplo acordadas para la demo. Comprobar que las citas sostienen las respuestas y que el asistente se abstiene cuando la documentación es insuficiente.
- **Principios del MVP de consultoría** ([ADR 0001](adr/0001-principios-de-arquitectura.md)):
  - aislamiento entre empresas;
  - sin entrenar con datos de clientes;
  - revisión humana antes de publicar;
  - privacidad por diseño, con reglas aplicadas en el backend ([ADR 0004](adr/0004-privacidad-centralizada-en-backend.md)).
- **Dominios de datos** ([ADR 0002](adr/0002-dominios-de-datos.md)): públicos, sintéticos del piloto y privados de clientes, nunca combinados. Los sintéticos solo verifican la plataforma.

## Cómo se ejecuta el proyecto

- **Incrementos verticales:** se avanza mediante incrementos verificables y trazables.
- **Sin congelación ni recortes por calendario:** no se recorta por calendario ni se sacrifican seguridad, privacidad, calidad o rigor metodológico. Los riesgos de plazo se comunican con estimaciones.
- **La congelación la decide Gabriela:** solo ella congela una versión, y lo comunica expresamente ([ADR 0003](adr/0003-ejecucion-incremental-sin-congelacion.md)).
- **Ingeniería asistida por IA:** los agentes siguen [AGENTS.md](../AGENTS.md). Actúan como colaboradores con criterio, someten a revisión los cambios sustanciales de requisitos y cierran cada fase con una revisión crítica. Este documento no duplica esas instrucciones.

## Quién decide y cómo queda registrado

Gabriela mantiene esta página, verifica la evidencia y registra las decisiones técnicas. Se propone que Ethical Strategists revise la pertinencia de los datos, la redacción de los indicadores y los materiales funcionales. A Factoría F5 le corresponde confirmar los requisitos académicos. Las revisiones de ambas partes se registran cuando se produzcan.

Cuando una decisión cambie el propósito, el público, el alcance o las responsabilidades, se actualiza este documento en la misma pull request que las especificaciones afectadas. La pull request registra la decisión, su motivo, la evidencia y las personas que la revisaron. Los detalles de implementación y los escenarios de aceptación viven en OpenSpec.

## Decisiones pendientes

| Decisión | Estado y evidencia pendiente |
| --- | --- |
| Dataset para `add-survey-ingestion` | Orientación acordada con Ethical Strategists el 3 de diciembre de 2026: la encuesta de cultura ética en pymes de Malasia será la base de los indicadores (bloques de sistemas formales, sistemas informales y liderazgo, con exclusiones y preguntas inversas indicadas por el cliente). OSH Pulse 2025 servirá como contexto separado para España sobre presión, acoso y voz. Ambas fuentes están evaluadas con evidencia de los cinco criterios y aprobadas (ver `sources/`). En OSH Pulse se documentó la disponibilidad 0 de GESIS (datos y documentos para todo el mundo) y se reprodujo con los pesos el resultado publicado para España. Detalle en el [acta del 3 de diciembre](session-notes/2026-12-03-decision-de-datos-del-cliente.md). |
| Preguntas del cliente e indicios | Decidido el 3 de diciembre de 2026: los indicios son señales agregadas para revisión profesional, el caso real queda como piloto posterior. Por decisión posterior de Ethical Strategists, F2, G5 e I4 de la fuente de Malasia **no se muestran como indicadores**: se documentan como hallazgo de calidad del dato (probable sesgo de aquiescencia), y la parte financiera de esa encuesta queda fuera del MVP. Pendiente de que Ethical Strategists valide la asignación de ítems a cada pregunta. Detalle en el [acta de necesidades del cliente](session-notes/2026-12-03-necesidades-del-cliente-e-indicios.md) y en el [acta de alertas, participación y Pulse](session-notes/2026-12-03-alertas-participacion-y-pulse.md). |
| Cuestionario Pulse | Ethical Strategists ha reescrito las 12 preguntas (enfoque positivo, cuatro opciones de 1 a 4 sin punto medio y «No lo sé» aparte), implementadas en `shared/pulse/questionnaire-v2.json`. Pendientes: confirmar que «No lo sé» se muestra aparte y fuera de la base del indicador, y la prueba previa con 5 o 6 personas. La especificación de referencia está en la página de Notion «Información para Gabriela». |
| Validación funcional del asistente | Acordar con Ethical Strategists qué políticas de ejemplo y preguntas se usarán para evaluar las respuestas y las abstenciones. |
| Evaluación académica | El modelo propio es obligatorio (decisión de alcance del 3 de diciembre de 2026). Queda por confirmar con Factoría F5 el encaje del clasificador de acoso y de sus métricas con la rúbrica, y las exigencias de entrega. |
| Variables de segmentación | Necesidad confirmada por Ethical Strategists (6-12-2026). Variables propuestas: género, rango de edad, antigüedad, nivel jerárquico y modalidad de trabajo. Pendiente: ratificar el conjunto exacto. Sustituye como requisito en evolución a la regla «el área es el único dato de contexto» del cuestionario v2. |
| Umbrales de los hallazgos | Propuesta de trabajo en `cci.findings.FindingRules` (7-12-2026): fortaleza ≥ 70 %, oportunidad < 50 %, cambio relevante y margen de estabilidad de 5 puntos, α = 0,05 con corrección de Holm. Pendiente de ratificar con Ethical Strategists, junto con las plantillas de `shared/findings/templates-v1.json` y la exclusión de la fuente de Malasia como contexto de hallazgos sobre la plantilla. |
| Revisión de hallazgos | Decidido el 7-12-2026: solo Alejandro aprueba, publica y descarta de forma definitiva; las personas colaboradoras preparan y revisan borradores y pueden proponer un descarte justificado. Las hipótesis de un LLM son siempre borradores pendientes de esta revisión. Planes de acción: la empresa ve solo las revisiones que Alejandro aprueba y publica; las colaboradoras proponen cancelaciones y solo Alejandro cancela, con justificación y auditoría. El portal corporativo es de solo lectura. |
| Umbral definitivo de publicación | Vigente: 5 respuestas válidas. Pendiente: decidir con Ethical Strategists si se eleva a 10 ([ADR 0004](adr/0004-privacidad-centralizada-en-backend.md)). |
| Activos de marca y Dot | Autorización de publicación de los activos corporativos pendiente ([política](design/autorizacion-activos-marca.md)). Dot sigue siendo la mascota de Ethical Strategists; el Copilot usa una identidad neutra hasta que se confirme la autorización de marca ([identidad visual](design/identidad-visual.md)). |
| Catálogo de acciones del Copilot | Decidido el 14-12-2026: la demo usa el catálogo de ejemplo (`shared/findings/acciones-v0.json`, contenido sintético) y la revisión humana sigue siendo previa a incorporar una recomendación. **Alejandro validará el catálogo definitivo; la fecha queda pendiente de acordar con él.** No se incorporan recomendaciones reales de clientes hasta contar con su autorización y con una regla de anonimización. Detalle en [catálogo de acciones](assistant/catalogo-de-acciones.md). |
| Uso con datos reales | Antes de cualquier piloto: base jurídica, información a la plantilla, evaluación de impacto (EIPD), contrato de encargado del tratamiento, región de alojamiento en la UE y conservación. Además, evaluar y documentar por qué el sistema, que trabaja con agregados y con revisión humana, queda fuera del anexo III (punto 4) del Reglamento de IA. |

**Documento de partida:** propuesta de proyecto final *Compliance Culture Intelligence* para Factoría F5, 21 de noviembre de 2026.
