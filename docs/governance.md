# Gobernanza de Compliance Culture Intelligence

**Estado:** propuesta inicial para revisión.<br>
**Responsable de mantener este documento:** Gabriela Granja.

Este documento es la fuente de verdad del **propósito, el público, el alcance y las responsabilidades** de Compliance Culture Intelligence. El README enlaza a este documento. OpenSpec define el comportamiento verificable de cada capacidad y enlaza aquí cuando un cambio depende de una decisión de alcance.

## Para qué existe

El proyecto final de la especialización en IA de Factoría F5 busca validar si es posible convertir datos de encuestas en indicadores agregados, trazables y reproducibles, entrenar y evaluar un modelo de aprendizaje automático útil para compliance, y responder preguntas sobre políticas internas de ejemplo con un asistente de IA que cite sus fuentes. El resultado esperado es un prototipo académico ejecutable y evaluado, desarrollado por Gabriela Granja en tres semanas.

## Para quién se construye

| Público | Necesidad o papel |
| --- | --- |
| Profesional de compliance | Usuario objetivo. Consulta los indicadores, entiende de dónde proceden y decide qué hallazgos merecen revisión. Necesita responder tres preguntas: si existen indicios de posibles incumplimientos, si las personas confían en los canales de comunicación (canal ético, Dirección o Compliance) y si perciben que la actuación de la empresa es coherente con sus valores declarados. |
| Ethical Strategists | Contraparte propuesta para la validación funcional. Ayuda a revisar la utilidad del prototipo, la interpretación de los indicadores y los casos del asistente. |
| Factoría F5 | Evalúa el proyecto académico. Queda pendiente confirmar el encaje con su rúbrica y los entregables obligatorios. |
| Empleado ficticio | Perfil de demostración para recorrer la bienvenida, responder Pulse y consultar el asistente. |

## Qué incluye el MVP

| Capacidad | Resultado esperado |
| --- | --- |
| Ingesta de datos públicos | Cargar y validar un dataset real. Documentar fuente, versión, condiciones de reutilización, variables y transformaciones. |
| Dashboard | Mostrar distribuciones e indicadores agregados, organizados según las tres preguntas del profesional de compliance y presentados como **fortalezas** y **oportunidades de mejora**. Mostrar la participación de cada fuente pública en su ficha, separada de los indicadores, y la de la plantilla en el Pulse cuando exista un denominador válido. Comparar periodos cuando la fuente permita una comparación defendible. |
| Asistente documental | Consultar entre dos y cinco políticas de ejemplo mediante recuperación documental. Mostrar la fuente que respalda cada respuesta y abstenerse cuando falte evidencia. Evaluarlo con al menos diez consultas, incluidas preguntas sin respaldo documental. |
| Bienvenida y Pulse | Demostrar un recorrido web con un perfil ficticio, un paquete de bienvenida y preguntas diferenciadas de percepción y aprendizaje. El cuestionario Pulse de Ethical Strategists tiene 12 preguntas con enfoque positivo, cuatro opciones propias por pregunta (de 1 a 4, sin punto medio) y «No lo sé» aparte. El MVP usa registros simulados; la aplicación en una empresa real queda para un piloto posterior. |
| Modelo de aprendizaje automático | **Entregable obligatorio** desde la decisión de alcance del 3 de diciembre de 2026. Clasificador de la exposición declarada a acoso o intimidación entre asalariados de OSH Pulse 2025, comparado con una línea base, evaluado sobre datos reservados con métricas adecuadas al desbalance y revisado por equidad. Se usa solo para identificar en agregado las condiciones asociadas; nunca para puntuar o señalar a personas. La clasificación temática de textos queda como posible ampliación si aparece un corpus etiquetado adecuado. |

El MVP excluye la auditoría y certificación, los juicios de conformidad normativa, el asesoramiento jurídico, el perfilado individual, el uso disciplinario y la gestión de denuncias. También quedan fuera las integraciones con sistemas corporativos y el despliegue comercial.

**Indicios de posible incumplimiento.** Son señales de riesgo agregadas que orientan qué áreas merecen revisión por un profesional. No acreditan un incumplimiento ni sustituyen una investigación, y nunca se atribuyen a personas. La encuesta no es un canal de denuncias: quien quiera comunicar un hecho concreto debe ser redirigido al canal interno de información de la organización.

**Piloto en una empresa real.** Queda fuera del MVP. Antes de aplicarlo deberán definirse la información a los participantes, el anonimato y la supresión de grupos pequeños, los plazos de conservación y la evaluación de impacto en protección de datos que corresponda.

## Cómo tratamos los datos y las respuestas de IA

- **Procedencia.** Registrar la cita, los permisos de reutilización y la correspondencia entre las variables analizadas y el cuestionario. Los registros simulados se identifican en la demo y se mantienen fuera de los cálculos sobre datos públicos.
- **Privacidad.** Trabajar con los campos necesarios para el indicador. Mantener credenciales y datos identificativos de empleados fuera del repositorio. Si se publican desgloses, documentar la supresión de grupos pequeños y la supresión complementaria cuando los totales permitan deducir un dato oculto.
- **Interpretación.** Mostrar qué población y pregunta representa cada indicador. Calcularlo con reglas reproducibles y describirlo como percepción declarada cuando corresponda. Informar de los límites de la muestra, los pesos y los valores faltantes cuando afecten al resultado.
- **Asistente documental.** Usar las políticas de ejemplo acordadas para la demo. Comprobar que las citas sostienen las respuestas y que el asistente se abstiene cuando la documentación es insuficiente.

## Quién decide y cómo queda registrado

Gabriela mantiene esta página, verifica la evidencia y registra las decisiones técnicas. Se propone que Ethical Strategists revise la pertinencia de los datos, la redacción de los indicadores y los materiales funcionales. A Factoría F5 le corresponde confirmar los requisitos académicos. Las revisiones de ambas partes se registran cuando se produzcan.

Cuando una decisión cambie el propósito, el público, el alcance o las responsabilidades, se actualiza este documento en la misma pull request que las especificaciones afectadas. La pull request registra la decisión, su motivo, la evidencia y las personas que la revisaron. Los detalles de implementación y los escenarios de aceptación viven en OpenSpec.

## Decisiones pendientes

| Decisión | Estado y evidencia pendiente |
| --- | --- |
| Dataset para `add-survey-ingestion` | Orientación acordada con Ethical Strategists el 3 de diciembre de 2026: la encuesta de cultura ética en pymes de Malasia será la base de los indicadores (bloques de sistemas formales, sistemas informales y liderazgo, con exclusiones y preguntas inversas indicadas por el cliente). OSH Pulse 2025 servirá como contexto separado para España sobre presión, acoso y voz. Ambas fuentes están evaluadas con evidencia de los cinco criterios y aprobadas (ver `sources/`). En OSH Pulse se documentó la disponibilidad 0 de GESIS (datos y documentos para todo el mundo) y se reprodujo con los pesos el resultado publicado para España. Detalle en el [acta del 3 de diciembre](session-notes/2026-12-03-decision-de-datos-del-cliente.md). |
| Preguntas del cliente e indicios | Decidido el 3 de diciembre de 2026: los indicios son señales agregadas para revisión profesional, el caso real queda como piloto posterior. Por decisión posterior de Ethical Strategists, F2, G5 e I4 de la fuente de Malasia **no se muestran como indicadores**: se documentan como hallazgo de calidad del dato (probable sesgo de aquiescencia), y la parte financiera de esa encuesta queda fuera del MVP. Pendiente de que Ethical Strategists valide la asignación de ítems a cada pregunta. Detalle en el [acta de necesidades del cliente](session-notes/2026-12-03-necesidades-del-cliente-e-indicios.md) y en el [acta de alertas, participación y Pulse](session-notes/2026-12-03-alertas-participacion-y-pulse.md). |
| Cuestionario Pulse | Ethical Strategists ha reescrito las 12 preguntas (enfoque positivo, cuatro opciones de 1 a 4 sin punto medio y «No lo sé» aparte). Pendientes: confirmar que «No lo sé» se muestra aparte y fuera de la base del indicador, y la prueba previa con 5 o 6 personas. La especificación de referencia está en la página de Notion «Información para Gabriela». |
| Validación funcional del asistente | Acordar con Ethical Strategists qué políticas de ejemplo y preguntas se usarán para evaluar las respuestas y las abstenciones. |
| Evaluación académica | El modelo propio es obligatorio (decisión de alcance del 3 de diciembre de 2026). Queda por confirmar con Factoría F5 el encaje del clasificador de acoso y de sus métricas con la rúbrica, y las exigencias de entrega. |

**Documento de partida:** propuesta de proyecto final *Compliance Culture Intelligence* para Factoría F5, 21 de noviembre de 2026.
