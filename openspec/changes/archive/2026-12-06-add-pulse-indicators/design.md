# Diseño

## Contexto

El texto del cuestionario y las reglas proceden de Ethical Strategists (versión 2, 3 de diciembre de 2026; página de Notion «Información para Gabriela») y se conservan literalmente en [docs/pulse/cuestionario-v2.md](../../../../docs/pulse/cuestionario-v2.md). El frontend tiene dos copias del borrador anterior, `frontend/pulse.js` y `frontend/react/src/questionnaire.json`, con escala 1–5, favorable 4–5 y dimensión calculada como media de porcentajes. El backend ya ofrece la separación de orígenes (`cci.origin`, `cci.storage` con `data/pulse_simulated/`) y el patrón de salidas trazables sin marcas de tiempo. La motivación está en `proposal.md` y los contratos observables en `specs/pulse-indicators/spec.md`.

## Objetivos / No objetivos

**Objetivos:**

- Una sola fuente de verdad del cuestionario, legible por Python y por el frontend.
- Un cálculo agregado que aplique las reglas del cliente y proteja los grupos pequeños antes de que los datos salgan del backend.
- Reglas pendientes de confirmar aisladas en configuración, para cambiarlas sin tocar el código.

**No objetivos:**

- Recoger respuestas reales, autenticar a quien responde o desplegar un servicio: eso corresponde al piloto posterior.
- Analizar los textos de la pregunta abierta o publicarlos literalmente.
- Calcular un índice global de cultura, rankings u objetivos numéricos.
- Cruces distintos del área: las reglas de diseño establecen el área como único dato de contexto.

## Decisiones

### 1. Definición del cuestionario en JSON compartido

El cuestionario se guarda en `shared/pulse/questionnaire-v2.json`. Incluye la versión, la introducción, las dimensiones, la escala de frecuencia compartida, las 12 preguntas con su dimensión y sus cuatro etiquetas (o la referencia a la escala de frecuencia), la etiqueta de «No lo sé», la pregunta abierta y el aviso del canal ético. Python lo valida al cargarlo y el frontend lo importa. Un cambio de texto tras la prueba previa crea una versión nueva sin modificar la estructura.

**Alternativa considerada:** mantener una copia en Python y otra en el frontend. Se descarta porque ya produjo divergencia: el frontend conserva el borrador anterior.

### 2. Módulo `cci.pulse` con configuración explícita de reglas

El módulo carga el cuestionario, valida respuestas y calcula los agregados. Las dos reglas pendientes se pasan como configuración con valores por defecto iguales a la propuesta del cliente:

- `dont_know`: «separado sobre las recibidas»;
- `dimension_method`: `pooled` (fortalezas sobre todas las respuestas válidas de la dimensión), con `mean_of_questions` disponible para comparar.

La configuración utilizada se registra en cada salida.

**Alternativa considerada:** fijar las reglas en el código. Se descarta porque el cliente aún no las ha confirmado y cada cambio exigiría modificar el código.

### 3. Validación estricta con lista de campos permitidos

Una respuesta solo puede contener `area`, las 12 claves `P01`–`P12` y, opcionalmente, `comment`. Cualquier otro campo provoca un rechazo, así que nunca se almacenan por error correo, nombre, IP o tokens. Los valores aceptados son `1`–`4` y `dont_know`.

**Alternativa considerada:** ignorar los campos desconocidos. Se descarta porque un campo identificativo ignorado podría seguir almacenado aguas arriba sin que nadie lo advierta.

### 4. Protección de grupos pequeños en el backend

La supresión se calcula en Python antes de generar la salida:

- un área con menos de 5 respuestas recibidas se oculta por completo; un área sin ninguna respuesta se marca como «sin respuestas» y no activa la supresión complementaria, porque no tiene datos que proteger;
- si queda exactamente un área oculta, también se oculta la siguiente área publicable más pequeña (supresión complementaria);
- en un área publicable, una pregunta con menos de 5 respuestas válidas oculta su indicador y el de su dimensión;
- el número de comentarios abiertos solo se publica en áreas publicables.

El frontend solo recibe los agregados ya protegidos.

**Alternativa considerada:** aplicar la supresión en el navegador, como hace la maqueta actual. Se descarta para datos reales porque los conteos llegarían al cliente.

### 5. Comentarios abiertos fuera de la salida en el MVP

Los textos abiertos se validan (longitud máxima) y se cuentan, pero no se publican literalmente: pueden identificar a personas o contener hechos que deben ir al canal ético. El bloque «Lo que hemos escuchado / Lo que vamos a hacer» es contenido editorial redactado por la organización y no se genera a partir de las respuestas.

**Alternativa considerada:** mostrar los comentarios de grupos de cinco o más. Se descarta para el MVP: requiere revisión humana y criterios de anonimización que corresponden al piloto.

### 6. Registros simulados y contrato de salida

Un generador determinista (con semilla) crea respuestas simuladas por área a partir de las plantillas de áreas ficticias. Se guardan en `data/pulse_simulated/` con origen `pulse_simulated`. La salida JSON del panel contiene:

- las versiones del cuestionario y de la configuración;
- la empresa (participación, preguntas y dimensiones);
- las áreas, con su estado (`published` o `protected`), sus indicadores y la diferencia con la empresa.

No incluye marcas de tiempo ni respuestas individuales.

**Alternativa considerada:** que el frontend genere su propio fixture. Se descarta porque duplicaría las reglas de cálculo.

## Riesgos / Compensaciones

- **[El cliente cambia el tratamiento de «No lo sé» o el método por dimensión]** → Ambos son configuración; las pruebas cubren los dos métodos de dimensión.
- **[La prueba previa cambia textos]** → Nueva versión del JSON con la misma estructura; las salidas registran la versión usada.
- **[Áreas muy pequeñas en la empresa del piloto]** → La supresión complementaria puede ocultar varias áreas; la salida indica que se agruparon u ocultaron, nunca muestra ceros.
- **[El frontend sigue con el borrador anterior]** → Tarea de integración explícita y una prueba que compara las etiquetas del frontend con la definición compartida.
- **[Media de empresa dominada por las áreas grandes]** → Se documenta que la referencia de empresa agrega todas las respuestas válidas, no la media de las áreas.

## Plan de migración

1. Incorporar el JSON y el módulo de cálculo con pruebas.
2. Generar los agregados simulados.
3. Adaptar el frontend para que lea el JSON y los agregados, retirando sus copias y los criterios provisionales.

Para volver atrás basta con que el frontend use su maqueta anterior: el backend no altera ningún otro flujo.

## Preguntas abiertas

- Confirmación del cliente sobre «No lo sé» (aparte, sobre las recibidas) y sobre el indicador por dimensión (agrupado). Se resuelven por configuración sin cambiar la estructura.
- Plantillas por área para la participación en la demostración: se usarán las áreas ficticias actuales del frontend, salvo que el cliente proponga otras.
