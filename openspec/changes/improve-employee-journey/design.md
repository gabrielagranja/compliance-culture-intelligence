# Diseño: recorrido de la persona empleada

Se aplican las decisiones de experiencia aprobadas en la issue #70 (12-12-2026). Este documento recoge lo implementado y lo que necesita una decisión antes de implementarse. La issue pide expresamente documentar alternativas y riesgos antes de implementar.

## Implementado

- **Progreso.** Total = preguntas base + preguntas propias + 1 (la abierta opcional). Las preguntas de escala cuentan al responderse; las abiertas, cuando tienen texto. El área no cuenta como pregunta: aparece como primer paso de «Área · Parte 1 · Parte 2 · Parte 3 · Último paso».
- **Envío.**
  - El agradecimiento solo aparece tras la respuesta 201 del servidor.
  - Si falla, las respuestas siguen en pantalla y el aviso toma el foco.
  - Mensajes por caso: campaña cerrada (404), respuesta no válida (422), y error del servidor o de conexión (resto).
  - El texto técnico del servidor nunca se muestra.
- **Enlace no disponible.** Un código inexistente y una campaña cerrada dan el mismo mensaje, a propósito: el servidor no revela si un código existió. Se añade qué hacer: pedir el enlace actualizado.
- **Identidad.**
  - Se muestran el nombre de la empresa y Ethical Strategists en la cabecera.
  - El hueco «Logo» se retira porque simulaba un logotipo inexistente. El logotipo llegará con REQ-29, cuando exista y esté autorizado.
- **Sin cambios:**
  - textos oficiales del cuestionario;
  - aviso del canal ético, que sigue junto a la pregunta abierta: «Esta encuesta no es un canal de denuncias»;
  - aviso de privacidad, umbrales, backend y almacenamiento.

## Pendiente de decisión 1: «Prefiero no indicarlo» en el área

**Situación actual.**
- El área es obligatoria: `responses.area_id` no admite nulos y debe ser un área de la empresa.
- Los resultados por área forman una partición cuyo total se publica (la empresa).
- `privacy.suppress_partition` oculta las celdas por debajo del mínimo de publicación. Oculta además otras celdas mientras lo oculto sume menos que el mínimo, para que no pueda deducirse por diferencia.

**Alternativas.**

| | Regla | Efecto | Riesgo |
| --- | --- | --- | --- |
| A | Celda «Sin indicar» dentro de la partición de áreas: cuenta en el total de la empresa y en la supresión complementaria, pero nunca se publica como grupo. | Los resultados de empresa incluyen a todos. Las áreas siguen protegidas: si «Sin indicar» es pequeña, se oculta otra área por supresión complementaria. | Más áreas ocultas cuando pocas personas eligen la opción. La participación por área se subestima (quien no indica área no se atribuye). |
| B | Excluir esas respuestas de todo resultado. | Ninguno por diferencia. | Pierde respuestas válidas y sesga el total de la empresa. Contradice la promesa de que toda respuesta cuenta. |
| C | Publicar «Sin indicar» como un grupo más cuando alcanza el mínimo. | Igual que A, más una fila propia. | Grupo autoseleccionado sin significado comparable; invita a interpretarlo. |

**Recomendación: A.** Necesita:
- un valor reservado por campaña (o `area_id` nulo con la restricción revisada);
- tratarlo en la validación, la participación, los hallazgos, la segmentación y el portal;
- pruebas de propiedades de que ninguna celda por debajo del mínimo se deduce por diferencia.

Toca el cálculo y la protección, así que no se implementa sin aprobación (Gabriela y Ethical Strategists). El mínimo de publicación sigue en 5 y pendiente de decisión (5 o 10); no se cambia aquí.

## Pendiente de decisión 2: guardar y retomar más tarde

**Situación actual.** Las respuestas viven solo en memoria. Se conservan al ir y volver entre partes, pero se pierden al recargar o cerrar la página. No se guarda nada en el dispositivo ni en el servidor hasta el envío.

| | Alternativa | Ventaja | Riesgo |
| --- | --- | --- | --- |
| A | Solo memoria (actual). | Ningún rastro. | Recargar o perder la conexión obliga a empezar de nuevo. |
| B | `sessionStorage` de la pestaña, con caducidad y borrado al enviar. | Sobrevive a una recarga; se borra al cerrar la pestaña. | En un dispositivo compartido, otra persona podría ver respuestas si la pestaña queda abierta. |
| C | `localStorage` en el mismo dispositivo, solo con consentimiento explícito («Guardar en este dispositivo»). Caduca al cerrar la campaña o a las 72 horas, lo que llegue antes, y se puede borrar. | Retomar otro día en el mismo dispositivo sin servidor. | Dispositivos compartidos: requiere aviso claro y no activarse por defecto. Cifrarlo no protege frente a quien usa el mismo navegador. |
| D | Borrador en el servidor con un código para retomar. | Cambiar de dispositivo. | Crea un registro parcial vinculable al código y a metadatos de red, y contradice «no guardamos quién responde ni cuándo». Descartado. |

**Recomendación:** B por defecto y C opcional con consentimiento. El aviso de privacidad debe decir que lo guardado queda en el dispositivo y cómo borrarlo. No se implementa hasta aprobar la alternativa y el texto.

## Condiciones antes de uso real del enlace y del QR

- **Registros de acceso.** La API local arranca con `log_level="warning"`, sin líneas de acceso. Un despliegue real (proxy, hosting o CDN) no debe conservar IP, hora y código de enlace junto a los envíos; si no, la promesa «no guardamos quién responde ni cuándo» no se cumple.
- **Una persona, una respuesta.** El enlace no impide enviar varias veces. Hay que decidir si se acepta, como en muchas encuestas anónimas, o cómo limitarlo sin identificar a nadie.
- **Difusión del enlace.** Quien tenga el enlace puede responder. Conviene distribuirlo solo por canales internos, y cerrar la campaña o cambiar el enlace si se filtra.
- **Gobernanza.** Información a participantes, supresión de grupos pequeños con el mínimo definitivo, plazos de conservación y evaluación de impacto (`docs/governance.md`, «Piloto en una empresa real»).

## Prueba previa con 5 o 6 personas (#5)

**Objetivo.** Comprobar que el recorrido se entiende sin ayuda, en móvil y en escritorio, antes de presentarlo al cliente.

**Preparación.**
- Una campaña de prueba en una copia de la base de datos, o el modo práctica.
- Datos ficticios; nunca respuestas reales sobre su empresa.
- Consentimiento verbal para observar.

**Tareas para cada persona.**
1. Abrir el enlace o el QR.
2. Elegir área.
3. Responder las tres partes.
4. Volver atrás y cambiar una respuesta.
5. Dejar el comentario en blanco o escribir uno.
6. Enviar.

Una persona con teclado y, si es posible, una con lector de pantalla.

**Qué observar.**
- Dudas en la escala o en «No lo sé».
- Si entienden qué se guarda y qué no.
- Si confunden la encuesta con un canal de denuncias.
- Tiempo total (objetivo: 3 minutos) y abandonos.
- Qué entienden del progreso.

**Resultado.** Una lista de ajustes priorizada para revisar con el cliente. Los cambios de textos oficiales del cuestionario no se aplican sin su aprobación.
