# Diseño

## Límites

El cambio prepara una interfaz revisable, no un piloto real. Se mantiene HTML/CSS/JavaScript sin dependencias nuevas. El asistente documental permanece desactivado hasta contar con corpus y servicio. Las respuestas individuales se mantienen en una variable de memoria de la pestaña; nunca se añaden a URL, cookies, almacenamiento del navegador, logs ni solicitudes de red. El servidor estático solo sirve archivos y puede tener sus propios logs de acceso; esta maqueta no garantiza el anonimato de una infraestructura futura.

## Separación de responsabilidades

- `tokens.css`: colores y roles visuales compartidos del blueprint; sin fuentes remotas.
- `pulse.js`: borrador versionado de preguntas, validación de respuestas y cálculo del fixture ficticio; puede probarse con Node.
- `pulse-ui.js`: renderizado de formularios, errores, foco y resultados; el texto abierto se asigna a `textarea.value`, nunca se interpola como HTML.
- `app.js`: navegación del shell y filtros de fuentes existentes.

El PNG se extrae de la imagen incrustada anterior sin modificar sus bytes. El manifiesto de assets registra origen, dimensiones y SHA-256. No se incorporan retratos, fuentes binarias ni interpretaciones nuevas de Dot.

## Criterios de demostración

La versión `client-draft-2026-12-03` utiliza las doce preguntas propias propuestas por Ethical Strategists. Todas aceptan 1–5 o `unknown`. El área también es ficticia. La pregunta abierta es opcional, con límite de 600 caracteres y aviso del canal ético. Finalizar la prueba borra área, respuestas y texto antes de mostrar la confirmación; recargar también borra el estado.

El panel usa conteos agregados generados de forma determinista para cuatro áreas ficticias. Los criterios provisionales son 4–5 favorable, desconocidos fuera del denominador favorable y media de porcentajes por pregunta para cada dimensión. Participación usa respuestas recibidas sobre plantilla ficticia. No se calcula un índice global de cultura ni se simulan predicciones del modelo.

Un área con menos de cinco respuestas se oculta junto con otra área cuando aquella sea el único grupo oculto y pueda deducirse por diferencia. El filtro conserva las áreas protegidas para que el revisor pueda comprobar su estado, sin mostrar sus conteos, participación o indicadores. Una pregunta con menos de cinco respuestas válidas impide mostrar la dimensión. Esta lógica solo opera sobre el fixture público ficticio: las garantías reales deben aplicarse antes de entregar datos al navegador.

## Verificación

Pruebas de navegación y filtros, contrato del borrador, valores inválidos, supresión directa/complementaria, bases separadas y cálculos de ejemplo. OpenSpec estricto y suite Python existente como regresión. La revisión visual, de teclado y lector de pantalla se registra por separado en `frontend/QA.md`; no se declara accesibilidad completa por pruebas sin renderizado.
