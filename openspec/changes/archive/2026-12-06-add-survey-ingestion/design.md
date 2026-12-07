# Diseño

## Contexto

El repositorio solo contiene la documentación inicial del prototipo y la configuración de OpenSpec; no existe todavía una capa de ingestión ni un esquema de datos que preservar. El diseño parte de un MVP académico de tres semanas para una persona, por lo que prioriza archivos reproducibles, validaciones explícitas y una superficie operativa pequeña. La motivación y el alcance funcional se describen en `proposal.md`; los contratos observables están en `specs/public-survey-ingestion/spec.md`. Las decisiones de propósito y alcance se consultan en la [gobernanza del proyecto](../../../../docs/governance.md).

## Objetivos / No objetivos

**Objetivos:**

- Crear un flujo repetible que pase de un dataset candidato a un conjunto validado y apto para agregación.
- Mantener un manifiesto de procedencia y decisiones de evaluación junto al dato procesado.
- Separar físicamente y mediante metadatos los datos públicos de los registros simulados de Pulse.
- Producir un primer indicador agregado interpretable: porcentaje de respuestas favorables sobre respuestas válidas para un ítem o variable seleccionada, con su conteo base.
- Hacer que los errores de esquema y calidad sean visibles y bloqueen la publicación de indicadores cuando corresponda.

**No objetivos:**

- Automatizar la búsqueda de datasets o decidir la selección antes de verificar los cinco criterios.
- Inferir causalidad, representatividad poblacional o una tasa de participación cuando el dataset no ofrece un denominador válido.
- Fusionar fuentes, construir un modelo predictivo o convertir Pulse en una fuente analítica del indicador público.
- Resolver todavía autenticación, despliegue, orquestación de producción o una interfaz completa del dashboard.

## Decisiones

### 1. Flujo por capas: candidato, bruto, validado y agregado

Se organizará el flujo en cuatro estados conceptuales: evaluación del candidato, copia bruta inmutable, tabla validada y salida agregada. El dataset bruto no se modifica; las normalizaciones y recodificaciones se aplican en una transformación reproducible hacia la capa validada. Esto facilita auditar el resultado y repetir el cálculo si cambia una regla.

**Alternativa considerada:** transformar directamente el archivo descargado durante la carga. Se descarta porque mezcla procedencia con limpieza y dificulta explicar qué versión produjo un indicador.

### 2. Manifiesto versionado para procedencia y contrato

Cada fuente tendrá un manifiesto de metadatos versionado junto al flujo, con al menos: nombre y URL o referencia de acceso, licencia, fecha o versión consultada, evidencia de relevancia/acceso/diccionario/calidad, columnas obligatorias, variables utilizadas, reglas de validez, mapeos de respuestas favorables y transformaciones. La ausencia de evidencia mantiene la fuente en estado `candidate` y bloquea la agregación.

**Alternativa considerada:** guardar estos datos solo en un README. Se descarta porque no ofrece una estructura comprobable ni permite vincular de forma fiable el indicador con sus entradas.

### 3. Validación con resultado explícito y bloqueo seguro

La validación devolverá un resultado estructurado con estado, errores por columna o registro y conteos de filas recibidas, válidas e inválidas. La falta de columnas obligatorias será un error bloqueante. Los valores inválidos se excluirán únicamente conforme a una regla documentada; si no existe tal regla, el resultado será bloqueante y no habrá indicador publicado.

**Alternativa considerada:** corregir o imputar automáticamente cualquier valor inválido. Se descarta para el MVP porque introduciría supuestos no auditados en un indicador académico.

### 4. Indicador favorable independiente de la tasa de participación

El primer indicador será una proporción de respuestas favorables para un único ítem o variable de cultura de cumplimiento, calculada como `respuestas_favorables / respuestas_validas * 100`. La variable concreta, su recodificación y su denominador se fijarán en el manifiesto después de seleccionar la fuente. La tasa de participación será un campo separado: solo se calcula si el dataset ofrece un denominador válido; de lo contrario se muestran las respuestas válidas y el estado “no calculable”.

**Alternativa considerada:** presentar siempre una tasa usando el total de filas como denominador. Se descarta porque el total de filas no representa necesariamente población invitada, respuestas elegibles ni una base comparable.

### 5. Frontera de datos por origen

Los registros públicos validados y los registros simulados de Pulse permanecerán en conjuntos de datos y consultas de agregación distintos, con un campo de origen obligatorio. El cálculo del indicador público filtrará explícitamente el origen público y rechazará mezclas no declaradas.

**Alternativa considerada:** unificar ambas fuentes en una tabla común y confiar en filtros posteriores. Se descarta porque aumenta el riesgo de contaminación accidental en un prototipo con pocas salvaguardas.

### 6. Ejecución local y artefactos inspeccionables

Para este MVP se priorizará una ejecución local reproducible mediante un script o notebook de ingestión, archivos tabulares y metadatos legibles. La elección concreta de librerías queda subordinada a las dependencias ya disponibles o a una incorporación mínima documentada. Cada ejecución deberá dejar el manifiesto, el resultado de validación y el resumen del indicador suficientes para revisar el resultado sin depender de un servicio remoto.

**Alternativa considerada:** crear desde el inicio una API y una base de datos de producción. Se descarta por coste y por no ser necesaria para validar el concepto académico en tres semanas.

## Riesgos / Compensaciones

- **[Dataset no encontrado que cumpla los cinco criterios]** → Mantener la selección pendiente, registrar los candidatos descartados y permitir que el MVP termine con el contrato y un resultado “sin fuente aprobada”, sin inventar una fuente.
- **[La licencia o el acceso cambian]** → Conservar la referencia, la fecha de consulta y la evidencia; bloquear nuevas ejecuciones si el manifiesto queda obsoleto o la licencia ya no puede verificarse.
- **[El diccionario no permite mapear respuestas favorables]** → Marcar el indicador como no disponible y mostrar la causa, en vez de forzar una recodificación.
- **[El denominador no representa participación]** → Separar el conteo de respuestas válidas de la tasa y mostrar “no calculable”, tal como exige la especificación.
- **[Mezcla accidental con Pulse]** → Mantener rutas o tablas separadas, exigir el campo de origen y añadir una comprobación de que la agregación pública no contiene registros simulados.
- **[Un cambio de regla altera resultados históricos]** → Versionar el manifiesto y conservar el resumen de ejecución asociado a cada versión; no sobrescribir la copia bruta.

## Plan de migración

No hay migración de datos ni despliegue productivo porque el repositorio no tiene todavía una implementación. La adopción prevista es: incorporar el manifiesto y la estructura de datos, ejecutar la evaluación del candidato, cargar una copia bruta, generar la capa validada, revisar el resultado y conectar únicamente el indicador aprobado al dashboard. El rollback consiste en retirar la referencia a la versión de datos o manifiesto en uso y volver a la última ejecución validada, conservando los artefactos rechazados para auditoría.

## Preguntas abiertas

- ¿Qué dataset concreto supera la evaluación y qué variable de encuesta permite definir respuestas favorables? Esta decisión queda pendiente de la verificación prevista y no cambia el contrato de validación ni la separación de fuentes.
- ~~¿Qué formato tabular y herramienta local están ya disponibles para la implementación?~~ Resuelta al comenzar las tareas: Python 3.11 o posterior con dependencias fijadas mediante uv, pandas para datos tabulares, manifiestos y contratos en YAML y pytest para las pruebas. Los CSV brutos se leen como texto para validar exactamente lo que entrega la fuente. Node se mantiene solo para la CLI de OpenSpec. La decisión no modifica el comportamiento especificado.
