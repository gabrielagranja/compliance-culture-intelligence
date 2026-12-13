# Tareas

Cada incremento termina integrado, probado y demostrable. Requisitos previos: `harden-privacy-controls`, `add-source-integrity-check` e `improve-model-evaluation-reporting`.

## 1. Empresa 1 con una campaña, de extremo a extremo

- [x] 1.1 Aprobar el stack de backend (ADR 0005).
- [x] 1.2 Definir el esquema y el escenario versionado; ampliar el generador del Pulse a empresa y campaña; verificar determinismo, totales y ausencia de relación entre respuestas y usuarios.
- [x] 1.3 Crear la API con identidad de demo, roles y aislamiento; verificar la batería de aislamiento con la Empresa 2.
- [x] 1.4 Exponer los resultados de una campaña; verificar que coinciden con el cálculo actual.
- [x] 1.5 Cargar el panel de la Empresa 1 desde la API con router; verificar con fixtures.

### Notas del incremento 1

- Módulos `src/cci/pilot.py` (esquema SQLAlchemy Core, generación y lectura) y `src/cci/api.py` (FastAPI, prefijo `/api/v1`, puerto 8788 para no chocar con el servidor documental en 8787).
- Frontend: vista «Consultoría» con router mínimo (`wouter` 3.13.0 y rutas hash `#/consultoria/<empresa>/<campaña>`); reutiliza `Results` con los datos de la API y se prueba con fixtures, no con cifras del escenario.
- El usuario corporativo recibe 403 en los resultados de campaña hasta que exista el flujo de publicación (incrementos 4 y 5).
- Las variables de segmentación se generan como propuestas; el catálogo es de solo lectura y no hay filtros (véase el incremento 3).

## 2. Evolución entre campañas

- [x] 2.1 Generar las tres campañas; verificar la participación del 72 %, 80 % y 86 % y las tendencias del escenario.
- [x] 2.2 Comparación temporal agregada con gráfico y tabla equivalente; verificar la protección entre campañas.

### Notas del incremento 2

- `cci.analytics.campaign_evolution` compara solo las salidas agregadas y protegidas de cada campaña: no lee respuestas ni sigue a nadie entre campañas, y no compara versiones distintas del cuestionario.
- Un grupo protegido en alguna campaña se protege en toda la comparación; un valor no publicado es un hueco, nunca un número.
- `GET /api/v1/companies/{id}/evolution`, solo para la consultora; la batería de aislamiento la cubre automáticamente.
- La base registra la tendencia declarada de cada dimensión (`pilot-generator-2`) y la vista la muestra como escenario diseñado.
- Frontend: Recharts 3.11.3 (con `react-is` 19.3.1) cargado de forma diferida; una sola serie, color validado, y tabla equivalente con todos los valores.

## 3. Segmentación protegida

- [x] 3.1 Catálogo de variables con su estado (propuesta o ratificada) y cruces permitidos; verificar las pruebas de propiedades de privacidad sobre filtros.

### Notas del incremento 3

- `cci.segmentation` protege los cruces área × variable reutilizando `cci.privacy` y el cálculo del Pulse. Aplica supresión primaria, supresión complementaria por filas y columnas hasta un punto fijo y una auditoría por programación lineal (`scipy`, HiGHS). La auditoría acota cada valor oculto inferior al mínimo con todo lo publicado: totales de área, categoría y empresa, subtotales, válidas por pregunta y lo que revela cada motivo de protección. El valor queda protegido solo si su cota inferior es 0 o su intervalo mide al menos el mínimo. Si ocultar celdas no basta, se ocultan también los totales de categoría implicados; si nada lo resuelve, se oculta todo el cruce.
- Las celdas ocultas llevan un único motivo genérico («protegido»): distinguir «pequeño» de «complementario» estrecharía las cotas. Los cruces no publican recuentos de comentarios.
- Comparación temporal: lo protegido en alguna campaña se protege en todas (`align_across_campaigns`).
- API: `GET /api/v1/companies/{id}/campaigns/{campaña}/segments/{variable}` y `GET /api/v1/companies/{id}/segments/{variable}/evolution`, solo para la consultora, con el aislamiento entre empresas habitual. Responden 403 salvo que la variable esté ratificada y el cruce `("area", variable)` figure en `allowed_crossings`. Hoy no se cumple para ninguna variable, de modo que los filtros siguen desactivados (`filters_enabled: false` en el catálogo) y el frontend no los muestra.
- Pruebas: casos adversariales (rectángulo 2×2, totales y subtotales, filtros sucesivos, área pequeña, categoría pequeña), 600 tablas aleatorias contrastadas con un enumerador entero independiente de la auditoría, cruces sobre respuestas del Pulse y una puerta de la API con una base copiada en la que la variable figura como ratificada.
- Sin la auditoría, la supresión solo por líneas dejaba valores deducibles en 93 de 521 tablas aleatorias; con la auditoría y la ocultación de totales de categoría, en ninguna de 600.
- Umbral 5 y alerta por debajo de 10 sin cambios. En la Empresa 1 se publican entre 7 y 15 de las 24 celdas por variable y campaña.

## 4. Hallazgos y revisión humana

- [x] 4.1 Motor estadístico y plantillas de hallazgos con evidencia verificada y limitación.
- [x] 4.2 Flujo proponer, editar, aprobar o descartar y publicar, con registro de auditoría; verificar que lo descartado nunca llega a la empresa.
- [x] 4.3 Hipótesis con LLM opcional limitado a identificadores de evidencia existentes; verificar el rechazo de referencias inventadas.
- [x] 4.4 Recomendaciones y acciones.

### Notas de la tarea 4.1

- **Motor y plantillas.** `cci.findings` (motor 1) trabaja solo con las salidas agregadas y protegidas de cada campaña. Las plantillas versionadas están en `shared/findings/templates-v1.json`, pendientes de validar con Ethical Strategists.
- **Tipos de hallazgo:**
  - fortalezas y oportunidades por pregunta y bloque;
  - mejora, deterioro y estabilidad frente a la campaña anterior y la primera, en puntos porcentuales;
  - áreas que se apartan del resto de la empresa.
- **Contenido de cada hallazgo:** separa la observación (hechos) de las hipótesis (posibilidades), e incluye limitaciones obligatorias y líneas de intervención.
- **Estadística:**
  - intervalos de Wilson para proporciones, y de Newcombe y prueba z de dos proporciones para diferencias;
  - corrección de Holm por familia;
  - cada bloque se contrasta con un tamaño efectivo conservador: sus respuestas válidas divididas por su número de preguntas;
  - solo se declara estabilidad por equivalencia (intervalo dentro de ±5 p.p.); en otro caso, «sin cambio concluyente», que no genera hallazgo;
  - no se comparan versiones distintas del cuestionario.
- **Umbrales** (`FindingRules`: fortaleza ≥ 70 %, oportunidad < 50 %, cambio relevante 5 p.p., margen de estabilidad 5 p.p., α = 0,05): propuesta pendiente de ratificar, como el umbral de publicación.
- **Prioridades** calculadas en el backend con orden reproducible:
  1. oportunidad con deterioro;
  2. oportunidad;
  3. deterioro.

  Dentro de cada grupo, de menor a mayor fortaleza. Cada prioridad se vincula a las preguntas del cliente.
- **Evidencias.** Un catálogo construido solo con valores publicados (empresa, campaña, población, indicador, valor, denominador e intervalo) y con los cambios entre campañas comparables. `verify_finding` descarta, con su motivo, cualquier hallazgo que:
  - cite evidencias inexistentes, protegidas o de otra empresa;
  - formule una hipótesis como causa, predicción o certeza.

  Es el contrato que usarán la revisión humana (4.2) y el LLM opcional (4.3). Esquema JSON en `shared/contracts/findings-v1.schema.json`.
- **Contexto externo.** Solo a través del mapa versionado de preguntas del cliente y de fuentes declaradas pertinentes.
  - OSH Pulse (personas asalariadas) sirve de contexto temático, nunca como comparación.
  - Malasia no se usa como contexto automático de hallazgos sobre la plantilla, porque mide la visión de propietarios-gerentes y contables con muestreo por conveniencia. En 4.2 se conserva como evidencia externa independiente.
  - Los factores del modelo aparecen como asociaciones en datos públicos, sin probabilidades ni riesgo para la empresa.
- **API.** `GET /api/v1/companies/{id}/campaigns/{campaña}/findings`, solo para la consultora; todo lo que devuelve tiene estado «propuesto». Los filtros demográficos siguen desactivados.
- **Resultado en la Empresa 1 (2026-11):**
  - 7 fortalezas, 3 oportunidades, 4 mejoras y 1 divergencia (Comercial en P03);
  - prioridades: P11 y P06.
  - Los descensos diseñados en Viabilidad y Sancionabilidad (≈ −6 a −7 p.p. en el agregado) no son concluyentes con unas 200 respuestas por campaña.

### Notas de la tarea 4.2

- **Persistencia.** `cci.review` guarda hallazgos e hipótesis en sus propias tablas de la base del piloto, con metadatos separados: no alteran el resumen (digest) de los datos sintéticos, que no cambian.
  - Las versiones son inmutables y la 1 conserva la propuesta original.
  - Una edición nunca elimina evidencias, solo añade otras verificadas.
  - Las hipótesis y recomendaciones llevan su origen (`motor_estadistico`, `manual` o `llm`).
- **Contrato y verificación.** Las propuestas del motor, las creaciones manuales y las futuras propuestas del copiloto (`ReviewStore.save_proposal`, `change_kind="propuesta_llm"`) usan el mismo contrato y la misma verificación de 4.1.
  - Una propuesta rechazada no se guarda y su motivo queda en el registro.
  - Importar las propuestas del motor es idempotente.
- **Estados:** propuesto, en revisión, requiere investigación, descarte propuesto, aprobado y descartado.
  - Editar un hallazgo aprobado lo devuelve a revisión.
  - No se aprueba lo que requiere investigación.
  - Un hallazgo publicado no se descarta sin retirar antes la publicación.
- **Roles.** Las personas colaboradoras preparan, editan, comentan, agrupan, cambian el estado de revisión y proponen descartes justificados (estado `descarte_propuesto`, nota obligatoria). Solo Alejandro descarta de forma definitiva y reabre lo descartado (decisión del 7-12-2026, aplicada en 4.3). Solo Alejandro (identidad de demostración `alejandro`, permisos `aprobar` y `publicar`) aprueba, publica y retira publicaciones. Los intentos denegados también quedan en el registro.
- **Aprobación y publicación son acciones distintas.**
  - La aprobación fija una versión.
  - La publicación congela una instantánea de esa versión con los valores de sus evidencias.
  - Lo publicado no cambia hasta que se aprueba y publica una versión nueva.
- **Grupos.** Agrupan hallazgos relacionados de una campaña; cada miembro conserva sus evidencias y el grupo muestra su unión.
- **Registro de auditoría:** usuario, fecha UTC, acción, versión y detalle de cada operación.
- **Empresa.** `GET /api/v1/companies/{id}/published-insights` devuelve solo las instantáneas publicadas, sin borradores, comentarios, historial ni propuesta original. El resto de rutas de revisión son exclusivas de la consultora. La batería de aislamiento recorre ahora todos los métodos de todas las rutas.
- **Malasia** se conserva en el catálogo como evidencia externa independiente: puede citarse aparte, como contexto independiente, pero la verificación impide que sustente hechos sobre la plantilla.
- **Recomendaciones y propuestas de intervención** forman parte del hallazgo y se versionan con él. Las acciones con responsable, prioridad y plazo quedan para 4.4.
- **Pendiente:** la interfaz de revisión y la vista corporativa (8.1).

### Notas de la tarea 4.3

- **Alcance.** El modelo solo propone hipótesis; los hechos (observación, estadística, limitaciones) siguen siendo los del motor de 4.1. `POST /api/v1/companies/{id}/insights/{insight}/llm-hypotheses` (solo consultora) guarda las hipótesis verificadas como un **borrador nuevo** (`origin: llm`, `change_kind: propuesta_llm`) mediante `ReviewStore.save_proposal`; el hallazgo original no cambia y nada se publica sin la revisión de 4.2.
- **Revisión (#96, 2026-12-13).** Para evitar borradores duplicados en cada ejecución, el endpoint ya no crea un borrador nuevo: registra la ejecución con las afirmaciones verificadas y el hallazgo solo cambia cuando la consultora añade una idea concreta (`POST …/llm-hypotheses/{run}/adopt`), que entra como versión nueva del mismo hallazgo (`change_kind: hipotesis_llm`, `origin: llm`), con el texto tomado del registro del servidor y sin aprobar ni publicar nada. Requisito «Hipótesis propuestas por un modelo de lenguaje» actualizado con los escenarios «Idea añadida por una persona» y «Ejecuciones repetidas»; la evaluación (`cci hypotheses-eval`) deja de contar borradores. Comprobado con pruebas (`tests/test_grounding.py`): ninguna ejecución crea hallazgos, la idea añadida conserva su origen, se rechazan duplicados (409), ideas no aceptadas (422) e inexistentes (404). Pendiente de validación por Gabriela.
- **Reutilizable por el copiloto.** `cci.grounding` concentra el contexto, el contrato de salida y la verificación; `cci.hypotheses` solo aporta las instrucciones y la tarea. Los adaptadores existentes (`cci.llm`, `cci.llm_claude`, `cci.llm_openai`) ganan `complete_json` con esquema y métricas, sin duplicar clientes.
- **Contexto autorizado.** Solo evidencias del catálogo de la empresa seleccionada (las del hallazgo, su contexto y los valores de empresa de los mismos indicadores en otras campañas) con alias `E1`, `E2`… Nunca otra empresa ni valores protegidos. Malasia aparece marcada como INDEPENDIENTE.
- **Verificación de cada afirmación**, antes de guardar nada:
  - al menos una cita, todas existentes en el contexto y al menos un resultado de la empresa;
  - ninguna cifra que no sea un valor de las evidencias citadas;
  - sin causalidad (tampoco vínculos atenuados como «lo que podría explicar»), predicciones, riesgo o probabilidad para la empresa, ni comparaciones entre la empresa y estudios públicos;
  - formulada como posibilidad; las afirmaciones de tipo «hecho» se rechazan;
  - **coherencia semántica**: una referencia válida no basta. La afirmación debe tratar del indicador, bloque o área citados, no mencionar áreas no citadas y concordar con la dirección del cambio y el nivel del valor.
  - Un juez opcional (segunda llamada al modelo, `--judge`) solo puede rechazar, nunca rescatar.
- **Registro.** Cada ejecución queda en `llm_runs` y en el registro de auditoría (`hipotesis_llm`) con las afirmaciones, sus motivos de rechazo, latencia, tokens y coste estimado (0 en local; precio publicado para Claude; desconocido se deja vacío). `GET /api/v1/companies/{id}/llm-runs`.
- **Respaldo determinista.** Sin modelo configurado o si el proveedor falla, se registra la ejecución en modo `determinista` y se mantienen las hipótesis del motor. Por defecto `cci api` no usa ningún modelo (`--hypotheses-generator none`).
- **Pruebas simuladas** (`tests/test_grounding.py`, modelo falso): rechazo de referencias inventadas, cifras, causalidad, predicciones y comparaciones; coherencia semántica; métricas; respaldo; borrador sin publicar; 403 para el usuario corporativo.
- **Prueba real** (`tests/test_grounding_real.py`, marcador `real_llm`, solo con `CCI_REAL_LLM`; nunca en CI). Ejecutada el 7-12-2026 con Ollama local `qwen2.5:3b-instruct` y datos sintéticos (nada sale del equipo), sobre tres hallazgos de Empresa 1:
  - Primera ejecución: 3 afirmaciones en un hallazgo; 2 aceptadas contenían «lo que podría explicar» y una comparación con el contexto público. Se endureció la verificación y se añadieron como casos de regresión.
  - Segunda ejecución: dos abstenciones y tres afirmaciones rechazadas (causalidad, cifras de OSH Pulse inventadas para la empresa, sin resultado de la empresa); ningún borrador guardado. Latencia de 36 a 81 s por llamada, unos 1.300 tokens de entrada y de 66 a 537 de salida, coste 0.
  - Claude y OpenAI **no se han verificado con un proveedor real**: no hay credenciales autorizadas en este entorno.
- **Limitación.** Un modelo local de 3B aporta pocas hipótesis útiles; la verificación evita que lleguen errores, no suple la calidad. Valorar un modelo mayor cuando haya credenciales autorizadas.

### Notas de la tarea 4.4

- **Diseño.** Las recomendaciones siguen siendo parte del hallazgo y se aprueban con él. Su plan de acción vive en tablas propias (`cci.actions`: `action_plans` y `action_plan_revisions`), porque el responsable, la prioridad, el plazo y el estado cambian durante la ejecución, y esos cambios no deben crear versiones del hallazgo ni devolver a revisión lo aprobado.
- **Vínculos.** Cada acción se crea solo desde una recomendación de la **versión aprobada** y guarda:
  - el hallazgo, la versión aprobada y el índice y texto de la recomendación;
  - las evidencias de esa versión (todas o un subconjunto; nunca otras).
  - Si el hallazgo se edita después, la acción sigue ligada a lo aprobado e indica si la recomendación sigue en la versión vigente (`recommendation_current`) y el estado del hallazgo.
- **Campos:** título, descripción, responsable (persona o rol), prioridad (`alta`, `media`, `baja`), plazo (fecha, no pasada al fijarla) y estado (`pendiente`, `en_curso`, `bloqueada`, `completada`, `cancelada`).
- **Revisiones.** Cada cambio es una revisión nueva con autor, fecha, campos cambiados y nota; `base_revision` evita sobrescrituras (409). Bloquear, cancelar y reabrir una acción cerrada exigen nota. Todo queda en el registro de auditoría (`crear_accion`, `actualizar_accion`).
- **Seguimiento.** `GET /api/v1/companies/{id}/actions` (filtros por estado y hallazgo) ordena el trabajo abierto por prioridad y plazo, cuenta por estado y marca las acciones vencidas. El detalle del hallazgo incluye sus acciones.
- **Acceso.** Solo la consultora edita los planes; las rutas entran en la batería de aislamiento.
- **Decisiones del 7-12-2026 (aplicadas en 5.1):** la empresa ve los planes que Alejandro aprueba y publica expresamente; las personas colaboradoras proponen cancelaciones (`cancelacion_propuesta`, con nota) y solo Alejandro cancela de forma definitiva o reabre una acción cancelada, con justificación y auditoría.

## 5. Portal corporativo e informe

- [x] 5.1 Portal con solo contenido publicado; verificar con pruebas de aislamiento y de publicación.
- [x] 5.2 Informe versionado descargable solo cuando está aprobado.

### Personalización del informe (#95, 13-12-2026)

- **Inventario del flujo.** Selección de resultados y publicación en el portal (solo Alejandro) → conclusiones y planes publicados → borrador del informe (cualquier consultor) → aprobación (solo Alejandro) → descarga de la versión aprobada por la empresa. El PDF se dibuja de nuevo al aprobar con su fecha; el contenido del borrador no cambia.
- **Qué se puede personalizar ahora.** Al generar cada versión se elige, entre lo ya publicado de esa campaña: los resultados y su evolución, qué conclusiones entran, los planes de acción y una nota de Ethical Strategists (hasta 600 caracteres, al inicio del informe). La selección queda en la versión y se lista; la auditoría registra qué se eligió, sin el texto de la nota.
- **Límites.** No se puede añadir nada sin publicar ni dejar el informe vacío. Una versión aprobada no se modifica: cada cambio es una versión nueva en borrador. Alejandro aprueba la nota junto con el informe. Protección de grupos, aislamiento y permisos no cambian.
- **Pendiente de definir con Alejandro.** Editar el texto de las conclusiones dentro del informe, el orden de las secciones y la imagen de marca del PDF (activos autorizados, #103). Cualquier capacidad nueva se decide antes de implementarla.

### Notas de la tarea 5.2

- `cci.campaign_report` arma el informe de una campaña **solo** con las instantáneas del portal (resultados publicados, hallazgos publicados y sus planes publicados) y lo dibuja en PDF con matplotlib, que ya era dependencia.
- La consultora genera borradores versionados; solo Alejandro los aprueba. La aprobación vuelve a dibujar el PDF con su fecha; el contenido no cambia. Se guarda el SHA-256 de cada PDF y todo queda en la auditoría.
- La empresa lista y descarga solo versiones aprobadas: un borrador le responde 404. En la interfaz, la revisión de cada campaña incluye «Informe de la campaña» y el portal, «Informes aprobados».
- Limitación: el PDF es un documento de texto sin gráficos ni identidad visual de marca (pendiente de los activos autorizados).

### Notas de la tarea 5.1

- **Solo lectura y solo instantáneas.** `GET /api/v1/companies/{id}/portal` reúne lo que Alejandro publicó: resultados seleccionados, conclusiones (hallazgos), recomendaciones y planes de acción. El portal nunca calcula nada para la empresa; los resultados en vivo siguen respondiendo 403 al usuario corporativo. Una prueba recorre todas las rutas de escritura con el usuario corporativo: todas responden 403.
- **Resultados seleccionados** (`cci.portal`). Alejandro publica, por campaña, las dimensiones elegidas (con sus preguntas), con o sin áreas y con o sin la evolución hasta esa campaña. La instantánea sale de las salidas agregadas y protegidas: un área o una pregunta suprimidas conservan solo su estado, y la alerta de áreas con menos de 10 personas viaja con las áreas. Una publicación nueva sustituye a la anterior.
- **Planes de acción** (`cci.actions`). Alejandro aprueba una revisión concreta y la publica como instantánea. Solo se publica si el hallazgo de origen está publicado y la recomendación forma parte de esa publicación; si se retira el hallazgo, sus acciones dejan de verse. Las revisiones posteriores no cambian lo publicado hasta que se aprueba y publica otra.
- **Trazabilidad.** Cada instantánea conserva su versión o revisión y sus evidencias; publicar, retirar y los intentos denegados quedan en el registro de auditoría.
- **Interfaz.** En «Consultoría», el usuario corporativo solo ve el enlace al portal; la consultora ve una vista previa idéntica. Las tablas muestran fortaleza, oportunidad de mejora y evolución; las hipótesis se rotulan como «para contrastar (no son conclusiones)».
- **Revisión (#94, 2026-12-13).** El portal se organiza en «Visión general», «Resultados», «Lo que hemos escuchado», «Lo que vamos a hacer» e «Informe», con una evaluación elegida entre las publicadas. «Resultados» reutiliza el gráfico de puntos aprobado con su tabla alternativa: filtro de ámbito solo con las áreas publicadas (las protegidas no aparecen; las de menos de 10 personas llevan aviso), detalle por pregunta con el texto solo si la versión del cuestionario coincide, y evolución solo si la instantánea la trae comparable y publicada para ese ámbito. Todo sale de las instantáneas publicadas; la API no cambia. El Copilot se rotula como BETA con su limitación. Pruebas nuevas: aislamiento del portal entre empresas y valores ausentes en áreas y series protegidas.
- **Cierre de #94 (PR #102, 2026-12-13).** El portal queda organizado en resumen, resultados, conclusiones de Ethical Strategists (rotuladas «Observación revisada» mientras no exista «Tu conclusión»), recomendaciones y próximos pasos, informe y Copilot BETA compacto. Cada tarjeta se abre y se cierra. El aviso de origen se calcula por evaluación y el método de cálculo solo aparece si la publicación lo registra.
  - **Bloqueante antes de usarlo con un cliente:** Alejandro debe revisar la recomendación sobre «equipos con menor valoración», que no tiene respaldo por área publicado. Está señalada en la revisión y en la vista previa; la empresa no ve la señal.
  - Las validaciones pendientes se siguen en #103.
- **Evaluación del LLM preparada (sin ejecutar).** `uv run cci hypotheses-eval --generator claude --model claude-sonnet-5-5 --limit 6 --max-cost-usd 0.5` recorre el mismo camino que el producto, con los mismos controles, sobre una base sintética nueva. El informe (fuera de Git, en `data/hypotheses_eval/`) recoge aceptación, motivos de rechazo, latencia, tokens y coste, y una hoja de calidad para que la consultora valore pertinencia, respaldo y utilidad. Antes de llamar al proveedor estima el coste máximo (0,10 USD para 6 llamadas con Sonnet) y se detiene si supera el límite o si no hay credenciales. Probado solo con un modelo simulado.

## 6. Pulse del empleado conectado

- [x] 6.1 Reutilizar el recorrido actual para responder una campaña abierta sin identificadores; verificar el rechazo de campos identificativos.
- [x] 6.2 Preparar la campaña en borrador (nombre, bienvenida y fecha prevista de cierre; el cuestionario no se edita), previsualizarla y abrirla con un enlace anónimo por campaña para copiar, en QR o en un correo preparado; generar a petición el enlace de una campaña abierta antes de que existieran; verificar aislamiento, idempotencia y anonimato.
- [x] 6.3 Editor de la campaña: pasos (Personaliza, Revisa, Envía) a la izquierda y vista previa en vivo a la derecha; editar todos los textos no metodológicos (introducción, pregunta abierta y mensaje final, además de los de 6.2), con vuelta al texto oficial; verificar que las preguntas y los avisos fijos no se editan.

### Notas de la tarea 6.1

- **Campañas** (`cci.pulse_campaign`). Una consultora de la cartera abre una campaña (una sola a la vez y siempre posterior a la última) y la cierra. La campaña hereda las áreas y plantillas de la anterior. Abrir y cerrar quedan en la auditoría; al cerrar se registra solo el número de respuestas.
- **Respuesta anónima.** `GET /api/v1/pulse/campaign` da a la persona empleada solo la campaña abierta de su empresa y sus áreas, sin plantillas ni datos. `POST /api/v1/pulse/responses` valida con `cci.pulse.validate_response`: cualquier campo distinto del área, las doce preguntas y el comentario se rechaza con 422 nombrando el campo, y no se guarda nada. Lo guardado es lo mismo que en el piloto (empresa, campaña, área, respuestas y comentario), sin usuario, hora, IP ni identificador. Origen `pulse_simulated`: solo datos sintéticos.
- **Nada se calcula con una campaña abierta.** Resultados, hallazgos, revisión, publicaciones, informes y evolución responden 409 o la excluyen hasta que se cierra. Después se aplican las reglas de siempre: con menos de 5 respuestas válidas, el resultado queda protegido.
- **Interfaz.** «Responder el Pulse» es el mismo recorrido. Con la API activa y una campaña abierta, rotula la campaña, usa sus áreas y envía la respuesta anónima. Sin API o sin campaña abierta, sigue siendo la prueba local que no envía nada. En «Consultoría», la consultora abre y cierra la campaña.
- **Nota de resolución (11-12-2026).** Desde 6.2 una campaña se responde solo por su enlace anónimo o su QR. `GET /api/v1/pulse/campaign` y `POST /api/v1/pulse/responses`, que respondían con la identidad de demo de la persona empleada, se retiran: ninguna ruta responde el Pulse con una identidad. `#/pulse` vuelve a ser la práctica de `react-experience` («Recorrido local del Pulse»), rotulada como tal, que nunca pide una campaña ni envía nada. Las validaciones de la respuesta (campos identificativos, área, valores y preguntas propias) se prueban ahora por el enlace.
- **Variables de segmentación.** No se recogen: ninguna está ratificada y los filtros demográficos siguen desactivados.
- **Limitaciones.**
  - La identidad de demo no impide responder dos veces; evitarlo sin enlazar la respuesta con la persona requiere invitaciones con tokens de un solo uso no vinculables, fuera del MVP.
  - El comentario libre se guarda tal cual, con el aviso de no incluir datos identificativos, pero no se filtra automáticamente.

### Notas de la tarea 6.2

- **Borrador.** Una campaña nueva nace en borrador: no se responde, no se analiza y la empresa cliente no la ve. Solo se personalizan el nombre, la bienvenida y la fecha prevista de cierre (`PUT …/settings`); el cuestionario es el oficial para que las campañas sigan siendo comparables. Un borrador se puede descartar.
- **Enlace anónimo.** Abrir (`POST …/open`) crea un código aleatorio por campaña en `campaign_settings`, tabla aparte que se añade al arrancar sin modificar las del piloto. `/api/v1/pulse/link/{código}` responde sin identidad y deja de funcionar al cerrar; el código no se guarda con la respuesta.
- **Compartir.** Copiar el enlace, QR generado en el navegador (`qrcode`, sin servicios externos) y «Preparar correo con el enlace» (`mailto:` sin destinatarios): la plataforma no guarda direcciones.
- **Campañas abiertas antes de los enlaces.** `POST …/link` crea el enlace a petición de la consultora, queda en la auditoría y es idempotente.
- **Ruta.** La preparación, la vista previa y el envío son una sola página (`#/consultoria/<empresa>/campanas/<campaña>`); la antigua `…/vista-previa` abre la misma.
- **Limitación.** Cualquiera con el enlace puede responder, también más de una vez; un uso real necesita códigos de un solo uso no vinculables.

### Notas de la tarea 6.3

- **Textos editables.** Introducción (600), pregunta abierta (200) y mensaje final (300), además de nombre, bienvenida y fecha. `NULL` significa texto oficial: dejarlo vacío o reescribir el oficial lo restablece. La plantilla los recibe en `/pulse/campaign` y en el enlace.
- **Fijos.** Las 12 preguntas y su escala (comparabilidad entre campañas), el aviso de anonimato y el del canal ético. `PUT …/settings` rechaza cualquier otro campo (422).
- **Migración.** Una base con `campaign_settings` anterior gana las columnas nuevas al arrancar (`ALTER TABLE … ADD COLUMN`); no se borra ni se cambia nada.
- **Preguntas propias y edición de las oficiales:** decididas el 9-12-2026 y especificadas en `add-campaign-questionnaire-editing` (REQ-26 y REQ-27).

## 7. Compliance Intelligence Copilot

- [x] 7.1 Verificación de afirmaciones de la respuesta generativa y respaldo extractivo.
- [x] 7.2 Evaluación del proveedor generativo frente a la línea base: Ollama local para la demo; Claude y GPT preparados por configuración, con su evaluación pendiente de credenciales autorizadas (antes tarea 5.2 de `add-policy-assistant`).
- [x] 7.3 Consulta de resultados agregados publicados de la empresa del usuario.

### Notas de las tareas 7.1 y 7.3

- **7.1 Verificación de afirmaciones** (`cci.assistant.verify_claims`). Cada frase de una respuesta generada debe estar cubierta por las citas verificadas: al menos el 70 % de sus términos (raíces de cinco letras), ninguna cifra ausente de las citas y ninguna negación que las citas no contengan. Si falla, si las citas no son verificables o si el proveedor no responde, la respuesta pasa a `extractivo_respaldo`: la frase literal de la política, con el generador pedido y el motivo. Pruebas con modelo simulado: el caso A09 (afirmación apoyada en una cita de otra sección), cifra inventada, negación, paráfrasis respaldada, proveedor caído y modo extractivo. La evaluación de 18 casos registra el modo, el motivo y las afirmaciones detectadas.
- **7.3 Copiloto contextual** (`cci.copilot`, `POST /api/v1/companies/{id}/copilot`, lector de la empresa). Las preguntas de resultados se responden **sin modelo**: los valores se copian de la instantánea publicada por Alejandro (modo `determinista`), con la campaña citada. Sin publicación responde «sin publicar»; un área protegida responde «grupo protegido» sin valores; una dimensión no publicada no recibe cifra. El resto de preguntas va al asistente de políticas con sus reglas de alcance (por ejemplo, las denuncias se derivan). El aislamiento entre empresas y el 404 del empleado se prueban. No guarda preguntas ni respuestas.
- **Interfaz.** El portal (y su vista previa) incluye el panel del copiloto con la fuente (políticas o resultados publicados), el modo rotulado (determinista, extractivo, generativo verificado o respaldo extractivo) y las citas.
- **Limitación.** Las preguntas de resultados no usan el modelo: es deliberado, para que ninguna cifra dependa de la generación.
- **7.2 Evaluación frente a la línea base** (`docs/assistant/ollama-modelo-local.md` y `docs/assistant/comparacion-generadores.md`).
  - **Modelo y ejecución.** `qwen2.5:7b-instruct` sustituye al 3B como modelo por defecto. Se ejecutó una vez cada evaluación existente.
  - **Asistente.** 15 de 18 aciertos (la línea base logra 16), sin respuestas no respaldadas mostradas. La verificación de 7.1 detectó un error de fondo (el límite de regalos).
  - **Hipótesis.** 5 de 18 afirmaciones aceptadas; cuatro atribuían causas de forma atenuada. La verificación se endureció con esos casos reales.
  - **Claude y GPT.** Siguen preparados por configuración. Su evaluación queda **pendiente** de credenciales autorizadas, por decisión aprobada.

## 8. Experiencia de producto

- [x] 8.1 Arquitectura de información por roles y rediseño visual con logotipo, Dot y paleta.
- [x] 8.2 Revisión de accesibilidad WCAG 2.2 AA en navegador real. Queda una excepción, el lector de pantalla: ver «Cierre de 8.1 y 8.2».

### Avance de 8.1: integración visual de la revisión y los planes

- «Consultoría» → «Revisión de hallazgos y planes» (por campaña): importar las propuestas del motor, revisar cada hallazgo (estado con nota, observaciones, historial), pedir hipótesis al modelo (se muestran como borrador pendiente de revisión) y planificar acciones desde las recomendaciones aprobadas.
- La interfaz ofrece a cada identidad solo lo que puede hacer, según `GET /me` (que ahora incluye los permisos): las colaboradoras proponen descartes y cancelaciones; Alejandro descarta, cancela, aprueba y publica. El servidor sigue comprobando cada acción y su mensaje de rechazo se muestra tal cual.
- Copiloto contextual integrado en el portal (7.3).
- Pendiente de 8.1: el rediseño por roles y la revisión en navegador real (8.2).

### Avance de 8.1: dirección creativa B, «Human Culture» (7-12-2026)

**Aplicado sobre el frontend existente,** sin cambiar rutas, contratos ni backend:
- **Navegación horizontal** fija bajo la cabecera, con el logotipo original y composición editorial: columna ancha, filetes en lugar de tarjetas, sin degradados.
- **Público de cada vista** en el encabezado: persona empleada, Compliance, consultora o empresa cliente.
- **Dot** solo en la bienvenida y en el inicio del Pulse, según el manifiesto de activos.
- **Copiloto contextual al lado del análisis** de Alejandro (resultados de campaña, evolución y revisión), con un aviso propio: las cifras se copian de lo publicado.
- **Gráficos.** Siguen leyendo la API y no usan ninguna cifra ni dimensión de las referencias. El eje del gráfico de evolución muestra ahora todas las campañas.

**Corregido durante la revisión visual:**
- los campos de texto del copiloto quedaban colapsados por la regla de los botones de opción;
- una abstención del copiloto se rotulaba como «valores copiados»;
- el marco de foco aparecía al enfocar el título por programa.

**Verificación en navegador real.** Microsoft Edge 158 sin interfaz, dirigido por el protocolo DevTools:
- Recorrido de Alejandro: cartera → campaña → pregunta al copiloto (respuesta con Ollama, rotulada «redactado por el modelo local y verificado») → evolución → revisión.
- Recorrido de la empresa: portal y copiloto con abstención correcta, porque no hay nada publicado.
- Pulse a 360 y 320 px, sin desbordamiento horizontal.
- Sin errores de consola. Capturas fuera de Git.

**Pendiente:**
- **Fotografía editorial.** El componente `EditorialPhoto` está colocado en inicio, Pulse, resultados y portal. No muestra nada hasta que haya fotografías con licencia y autorización registradas en `docs/design/autorizacion-activos-marca.md`: no se añaden activos sin autorización. Sin ellas, la dirección B queda incompleta.
- **Imágenes de referencia.** Ver el apartado siguiente: aplicadas salvo fotografía, Dot en consultoría y cabecera en azul.
- **Pruebas manuales en navegador** (8.2): lector de pantalla, zoom al 200 %, recorrido completo con teclado, y el Pulse respondiendo a una campaña abierta (probado solo con pruebas automáticas).

### Avance de 8.1: referencias visuales aprobadas por Alejandro (7-12-2026)

Se recibieron las tres imágenes adjuntas en la sesión. La carpeta `blueprint/referencias-human-culture/` y su README no están en el disco. Las imágenes no se suben a Git.

**Aplicado,** con las cifras y los bloques que devuelve la API, nunca los de las imágenes:
- **Bienvenida del Pulse:** «Tu voz importa.» con subrayado verde, número real de preguntas, empresa y campaña, botón principal «Comenzar cuestionario →» y la línea «Participación voluntaria · Respuestas anónimas y agregadas». Dot sigue en el inicio del Pulse. *Actualización 12-12-2026 (Gabriela): se retiran esa línea y la palabra «ficticia» de lo que ve la plantilla; el anonimato se explica en el aviso de privacidad.*
- **Entrada de la consultora:** «La cultura se construye.», selector de empresa en pestañas, botón «Explorar {empresa} →» hacia la evolución, «Entorno de demostración · Datos sintéticos» y, debajo, las campañas de la empresa elegida.
- **«El pulso de la cultura»** (evolución):
  - empresa y participación de la última campaña;
  - gráfico de puntos de los bloques por campaña: rampa verde de claro a oscuro, anillo azul en cada punto, leyenda, título emergente y la tabla equivalente;
  - columna «Hallazgos y siguientes pasos», con enlaces a revisión, resultados, comparativa y vista previa del portal, y el botón «Consultar al copiloto →», que despliega el copiloto existente.
- **Botón principal** en verde de texto (#365C19): el verde de marca con texto blanco no alcanza el contraste AA.

**No aplicado,** pendiente de decisión de Gabriela y Alejandro:
- **Fotografías.** Las de las referencias son composiciones con Dot y no tienen licencia registrada. `EditorialPhoto` sigue vacío.
- **Dot en la entrada de consultoría.** El manifiesto de activos lo limita a la bienvenida y al inicio del Pulse. Que Alejandro haya aprobado las referencias no basta para ampliar ese uso sin registrarlo en `docs/design/autorizacion-activos-marca.md`.
- **Cabecera azul con el logotipo en blanco.** Solo existe la versión positiva del logotipo.

**Verificación en Edge sin interfaz (protocolo DevTools):**
- Las tres pantallas, a 1440 y 360 px.
- En móvil no hay desbordamiento horizontal: el gráfico de puntos y la tabla se desplazan dentro de su propio contenedor.
- Sin errores de consola.

### Cierre de 8.1 y 8.2 (7-12-2026)

Este apartado sustituye a los «Pendiente» y «No aplicado» de los avances anteriores.

**8.1, decisiones aprobadas y aplicadas:**
- **Fotografías generadas para el piloto,** registradas en `docs/design/autorizacion-activos-marca.md` y en el manifiesto de activos, sin licencia de stock:
  - `cartera.webp` en la bienvenida de consultoría;
  - `pulse.webp` en el inicio del Pulse;
  - `analisis.webp` como banda de resultados y del portal.
- **El inicio queda sin fotografía.** El README de los activos no le asigna ninguna.
- **Dot original** en la bienvenida de consultoría, además de la bienvenida y el inicio del Pulse. No aparece en ninguna pantalla de análisis (`Consultancy.test.tsx`).
- **Logotipo original** en positivo sobre fondo claro.
- **Pulse y campaña abierta.** El Pulse vuelve a consultar si hay una campaña abierta cada vez que se muestra antes de empezar. Antes, una campaña abierta durante la demo no se veía hasta recargar la página (`Pulse.campaign.test.tsx`).

**8.2, revisión en Microsoft Edge 158 sin interfaz,** dirigido por el protocolo DevTools:
- **WCAG 2.2 A y AA automáticas.** axe-core 4.14 sin infracciones en las diez vistas: inicio, Pulse, resultados, referencias, asistente, entrada de consultoría, evolución, campaña, revisión y portal; a 1440 y 320 px. La revisión corrigió tres fallos:
  - el gráfico de Recharts se podía enfocar dentro de un contenedor `aria-hidden`;
  - el gráfico de puntos y las tablas con desplazamiento no se alcanzaban con el teclado; ahora son regiones enfocables con nombre;
  - la tabla de revisión desbordaba a 320 px.
- **Reflujo y zoom.** Sin desplazamiento horizontal de la página a 320, 360 y 640 px. 640 px equivalen a un 200 % de zoom en una ventana de 1280 px.
- **Teclado.**
  - El Pulse completo se responde solo con el teclado, desde la elección del área hasta «Finalizar la prueba».
  - En la entrada de consultoría el orden de tabulación sigue el visual.
  - El copiloto se abre con Intro.
  - Todos los elementos enfocados muestran foco visible.
- **Recorrido completo con datos sintéticos:**
  - Alejandro abre una campaña desde la interfaz;
  - el Pulse la muestra sin recargar y envía una respuesta anónima, con confirmación;
  - antes de la prueba se hizo una copia de la base de demostración, que después se restauró (SHA-256 `fcf305a2…`, idéntica).
  - El cierre de la campaña está cubierto por las pruebas de la API (`tests/test_pulse_campaign.py`).
- **Sin errores de consola.** Las capturas quedan fuera de Git.

**No verificado: lector de pantalla.** No hay NVDA ni JAWS en el equipo, y el Narrador no se puede dirigir sin interfaz. La estructura que usa un lector está comprobada (nombres accesibles, regiones, encabezados y estados con `role="status"`), pero falta una prueba con lector real hecha por una persona. Se recomienda hacerla antes del piloto con empresas.
