# Diseño

> **Nota de cierre (6-12-2026).** Este diseño describe el estado previo a la implementación y se conserva como registro. Diferencias con lo implementado: la temperatura cero solo se aplica en Ollama, no en Claude ni OpenAI; el texto `answer` que redacta un modelo de lenguaje no se verifica, solo sus citas (ver A09 en `docs/assistant/comparacion-generadores.md`). Las dos cuestiones se retoman en `add-consultancy-mvp`.

## Contexto

El repositorio todavía no tiene código del asistente. La base de Python del proyecto (paquete `cci` con uv, pytest y un comando de línea de órdenes) se introduce con `add-survey-ingestion` en una pull request pendiente de fusión, y este cambio se implementará sobre ella. El corpus es pequeño, de dos a cinco políticas, y la prioridad es que cada respuesta sea comprobable y que la verificación del repositorio funcione sin secretos. La motivación está en `proposal.md` y los contratos observables en `specs/policy-assistant/spec.md`. El alcance y los límites de uso se rigen por la [gobernanza del proyecto](../../../../docs/governance.md).

## Objetivos / No objetivos

**Objetivos:**

- Un flujo de respuesta en etapas separadas y comprobables: control de alcance, recuperación, generación y verificación de citas.
- Un modo de respuesta extractivo, sin modelo de lenguaje, que sirva como línea base y permita probar todo el flujo sin credenciales.
- Un proveedor de modelo intercambiable detrás de una interfaz pequeña, para fijarlo cuando se resuelvan las decisiones pendientes.
- Un informe de evaluación que permita revisar cada consulta con Ethical Strategists.

**No objetivos:**

- Interfaz web del asistente; el recorrido de bienvenida y la integración visual se tratarán en su propio cambio.
- Conversación con memoria entre preguntas; cada pregunta se responde de forma independiente.
- Ajuste fino o entrenamiento de modelos.
- Ingesta de documentos reales de una organización o de formatos como PDF o Word.

## Decisiones

### 1. Políticas en Markdown con metadatos y secciones numeradas

Cada política será un archivo Markdown en `policies/` con un bloque inicial de metadatos (identificador, título, versión y `fictitious: true`). Las secciones citables serán los encabezados numerados (`## 3.2 Regalos y hospitalidad`), y su identificador será `<política>#<número>`, por ejemplo `POL-REGALOS#3.2`. La versión del corpus será un hash del contenido de todos los archivos, que se registra en cada informe.

**Alternativa considerada:** JSON o YAML con una entrada por sección. Se descarta porque dificulta que Ethical Strategists lea y corrija las políticas, y el Markdown con encabezados numerados ya da identificadores estables.

### 2. Recuperación léxica BM25 sobre secciones

Se indexará cada sección por separado con BM25, con normalización para español: minúsculas, eliminación de tildes y palabras vacías. Con cinco políticas como máximo, una recuperación léxica es determinista, explicable y no necesita servicios ni modelos de embeddings. La recuperación quedará detrás de una interfaz para poder sustituirla si la evaluación muestra fallos por sinónimos.

**Alternativa considerada:** embeddings densos con una base vectorial. Se descarta para el MVP porque añade dependencias, coste y no determinismo sin una ventaja demostrada sobre un corpus tan pequeño. Se reconsiderará solo si la evaluación lo justifica.

### 3. Abstención en tres puntos del flujo

- **Antes de recuperar:** un control de alcance basado en reglas detecta peticiones de asesoramiento jurídico, juicios de conformidad, casos individuales, medidas disciplinarias y denuncias, y se abstiene sin consultar el modelo.
- **Después de recuperar:** si ninguna sección supera un umbral de puntuación, el asistente se abstiene por falta de evidencia sin consultar el modelo. El umbral se calibra con el conjunto de evaluación y se registra en el informe.
- **Durante la generación:** el modelo puede abstenerse explícitamente si las secciones recuperadas no responden la pregunta.

Las reglas de alcance son deliberadamente conservadoras: es preferible una abstención de más que una respuesta fuera de alcance.

**Alternativa considerada:** delegar toda la abstención en las instrucciones del modelo. Se descarta porque no sería verificable sin credenciales y haría depender un límite de gobernanza del comportamiento de un modelo externo.

### 4. Salida estructurada y verificación de citas posterior

El generador recibirá solo las secciones recuperadas y devolverá una estructura con: abstención (sí/no), motivo, respuesta y lista de citas, donde cada cita incluye el identificador de sección y un fragmento literal. La verificación posterior comprueba que cada identificador pertenece a las secciones recuperadas y que el fragmento aparece literalmente en esa sección. Si alguna cita falla, se descarta la respuesta y se devuelve una abstención por evidencia no verificable.

**Alternativa considerada:** respuesta en texto libre con referencias entre corchetes. Se descarta porque obliga a interpretar el texto y no permite exigir el fragmento literal que hace comprobable la cita.

**Ajuste tras probar un modelo local (4 de diciembre de 2026).** Con `qwen2.5:3b-instruct`, pedir al modelo que copiara el fragmento produjo respuestas contradictorias (marcaba abstención y a la vez devolvía la cita correcta) y abstenciones injustificadas. Por eso los generadores con modelo de lenguaje reciben las frases de las secciones recuperadas **numeradas** (`[S1]`, `[S2]`…) y devuelven los números de las frases que respaldan la respuesta. El fragmento literal se toma del corpus a partir de ese número, y la verificación posterior sigue comprobando que pertenece a una sección recuperada; un número inexistente provoca una abstención por evidencia no verificable. La verificación tolera solo diferencias de formato (comillas alrededor, espacios repetidos o el punto final) y exige un fragmento de al menos 20 caracteres.

### 5. Generador intercambiable y modo extractivo

Habrá dos implementaciones de la misma interfaz de generación:

- **Extractiva:** devuelve como respuesta el fragmento más relevante de la mejor sección, con su cita. Es determinista, no necesita credenciales, se usa en las pruebas y es la línea base de la evaluación.
- **Con modelo de lenguaje:** un adaptador para el proveedor que se elija, que lee la credencial de una variable de entorno, usa temperatura cero y registra el identificador exacto del modelo.

Las pruebas automáticas usarán solo el modo extractivo o generadores simulados.

**Alternativa considerada:** fijar ya un proveedor y probar contra su API. Se descarta porque el proveedor depende de decisiones pendientes y porque las pruebas necesitarían secretos.

**Proveedores implementados (decisión de Gabriela Granja, 4 de diciembre de 2026).** Los tres comparten instrucciones, esquema de salida y verificación, de modo que la evaluación los compara en igualdad de condiciones:

- **Claude** (`cci.llm_claude`, SDK `anthropic`): modelo `claude-opus-5-5` por defecto (`CCI_CLAUDE_MODEL`), salida estructurada con esquema JSON, esfuerzo `low` y respaldo del servidor ante rechazos (`fallbacks: "default"`). Credencial: `ANTHROPIC_API_KEY`.
- **GPT** (`cci.llm_openai`, SDK `openai`, API Responses): salida estructurada estricta. El modelo se indica obligatoriamente con `CCI_OPENAI_MODEL`. Credencial: `OPENAI_API_KEY`.
- **Ollama** (`cci.llm`): modelo local (`CCI_OLLAMA_MODEL`, por defecto `qwen2.5:3b-instruct`), temperatura 0 y semilla fija. Nada sale del equipo, por lo que es la alternativa prevista para un piloto con preguntas de empleados reales.

Las APIs externas solo reciben la pregunta y frases de políticas ficticias. Antes de evaluar, cada adaptador comprueba con una llamada sin coste de tokens que la credencial y el modelo existen, y si falla nombra la variable de entorno que hay que corregir.

### 6. Evaluación declarada en YAML e informe por ejecución

Las consultas se declararán en `evaluation/policy-assistant/cases.yaml` con: identificador, pregunta, tipo (`answerable`, `no_evidence` u `out_of_scope`), resultado esperado y citas esperadas. El ejecutor validará primero el conjunto (al menos diez consultas y al menos una sin respaldo) y después generará un informe JSON y un resumen Markdown con las métricas de la spec y las versiones del corpus, del conjunto, del generador y del umbral. Los informes se guardarán en `data/` (ignorado por Git), y solo se versionará el informe revisado que se presente.

**Alternativa considerada:** evaluar manualmente en una hoja de cálculo. Se descarta porque no sería reproducible ni permitiría comparar el modo extractivo con el modelo.

### 7. Aislamiento respecto de la ingesta

El módulo del asistente no importará los módulos de ingesta ni leerá rutas de `data/public/` o `data/pulse_simulated/`. Una prueba comprobará esa frontera para que no se rompa por accidente.

## Riesgos / Compensaciones

- **[La recuperación léxica no encuentra sinónimos]** → Incluir en la evaluación preguntas con vocabulario distinto al de las políticas, revisar los fallos y, si son frecuentes, sustituir el recuperador sin cambiar la interfaz.
- **[Umbral ajustado en exceso a diez consultas]** → Reservar algunas consultas que no se usen para calibrar e informar del resultado por separado.
- **[Cita válida que no respalda la afirmación]** → El fragmento literal reduce el riesgo, pero no lo elimina; la revisión con Ethical Strategists valora si cada respuesta se sostiene en su cita.
- **[Variabilidad del modelo entre ejecuciones]** → Temperatura cero, identificador exacto del modelo en el informe y comparación con la línea base extractiva.
- **[Envío de contenido a un proveedor externo]** → Solo se envían políticas ficticias y la pregunta; el control de alcance rechaza preguntas sobre personas concretas antes de llamar al modelo.
- **[Reglas de alcance demasiado amplias]** → Las abstenciones de más se ven en el informe como respuestas esperadas no obtenidas y se ajustan con casos de evaluación.

## Plan de migración

No hay datos ni despliegues previos. La adopción será: incorporar el corpus de políticas acordado, implementar recuperación, alcance y verificación con el modo extractivo, ejecutar la evaluación base, añadir el adaptador del modelo elegido y repetir la evaluación para comparar. Para volver atrás basta con seleccionar de nuevo el modo extractivo, que no depende de servicios externos.

## Preguntas abiertas

- ~~¿Qué proveedor y modelo de lenguaje se usarán?~~ Resuelta: Claude, GPT y un modelo local con Ollama, comparados con la línea base extractiva (ver decisión 5).
- ¿Qué políticas concretas formarán el corpus y qué canal de consultas o denuncias citan? Se acordará con Ethical Strategists. Mientras tanto se puede trabajar con borradores ficticios que cumplan el formato.
