# Gobernanza de Compliance Culture Intelligence

**Estado:** propuesta inicial para revisión.<br>
**Responsable de mantener este documento:** Gabriela Granja.

Este documento es la fuente de verdad del **propósito, el público, el alcance y las responsabilidades** de Compliance Culture Intelligence. El README enlaza a este documento. OpenSpec define el comportamiento verificable de cada capacidad y enlaza aquí cuando un cambio depende de una decisión de alcance.

## Para qué existe

El proyecto final de la especialización en IA de Factoría F5 busca validar si es posible convertir datos de encuestas en indicadores agregados, trazables y reproducibles, y responder preguntas sobre políticas internas de ejemplo con un asistente de IA que cite sus fuentes. El resultado esperado es un prototipo académico ejecutable y evaluado, desarrollado por Gabriela Granja en tres semanas.

## Para quién se construye

| Público | Necesidad o papel |
| --- | --- |
| Profesional de compliance | Usuario objetivo. Consulta los indicadores, entiende de dónde proceden y decide qué hallazgos merecen revisión. |
| Ethical Strategists | Contraparte propuesta para la validación funcional. Ayuda a revisar la utilidad del prototipo, la interpretación de los indicadores y los casos del asistente. |
| Factoría F5 | Evalúa el proyecto académico. Queda pendiente confirmar el encaje con su rúbrica y los entregables obligatorios. |
| Empleado ficticio | Perfil de demostración para recorrer la bienvenida, responder Pulse y consultar el asistente. |

## Qué incluye el MVP

| Capacidad | Resultado esperado |
| --- | --- |
| Ingesta de datos públicos | Cargar y validar un dataset real. Documentar fuente, versión, condiciones de reutilización, variables y transformaciones. |
| Dashboard | Mostrar distribuciones e indicadores agregados. Calcular participación cuando exista un denominador válido y comparar periodos cuando la fuente permita una comparación defendible. |
| Asistente documental | Consultar entre dos y cinco políticas de ejemplo mediante recuperación documental. Mostrar la fuente que respalda cada respuesta y abstenerse cuando falte evidencia. Evaluarlo con al menos diez consultas, incluidas preguntas sin respaldo documental. |
| Bienvenida y Pulse | Demostrar un recorrido web con un perfil ficticio, un paquete de bienvenida y preguntas diferenciadas de percepción y aprendizaje. |
| Clasificación temática | Incluirla si hay datos etiquetados reutilizables y se confirma su encaje con la rúbrica. Si faltan datos adecuados, documentar la limitación y valorar el etiquetado manual acotado y una línea base. |

El MVP excluye la auditoría y certificación, los juicios de conformidad normativa, el asesoramiento jurídico, el perfilado individual, el uso disciplinario y la gestión de denuncias. También quedan fuera las integraciones con sistemas corporativos y el despliegue comercial.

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
| Dataset para `add-survey-ingestion` | Orientación acordada con Ethical Strategists el 3 de diciembre de 2026: la encuesta de cultura ética en pymes de Malasia será la base de los indicadores (bloques de sistemas formales, sistemas informales y liderazgo, con exclusiones y preguntas inversas indicadas por el cliente). OSH Pulse 2025 servirá como contexto separado para España sobre presión, acoso y voz. Cada fuente queda pendiente de la evaluación con evidencia de los cinco criterios; en OSH Pulse, además, de recibir los microdatos, confirmar las condiciones de reutilización y verificar la ponderación frente al resultado publicado para España. Detalle en el [acta del 3 de diciembre](session-notes/2026-12-03-decision-de-datos-del-cliente.md). |
| Validación funcional del asistente | Acordar con Ethical Strategists qué políticas de ejemplo y preguntas se usarán para evaluar las respuestas y las abstenciones. |
| Evaluación académica | Confirmar con Factoría F5 el alcance de tres semanas y una desarrolladora, la obligatoriedad del modelo propio y las exigencias de entrega. |

**Documento de partida:** propuesta de proyecto final *Compliance Culture Intelligence* para Factoría F5, 21 de noviembre de 2026.
