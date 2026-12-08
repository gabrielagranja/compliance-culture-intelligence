# Revisión de pantallas y recorrido completo (8-12-2026)

Revisión previa a la fase de revisión con Alejandro. Rama `feat/consultancy-login` (PR #68, sin integrar).

## Referencias

Las capturas aprobadas disponibles cubren: acceso, inicio de Alejandro, sesión cerrada, Resumen, Áreas, 12 preguntas, 8 bloques, Evolución e Informes.

No hay captura aprobada de Empresas, Campañas Pulse, Portal del cliente, Copilot IA, Equipo ni Configuración. En estas pantallas se aplicaron los componentes de las capturas aprobadas:

- la cabecera con «← Regresar · Espacio de trabajo» y los chips de contexto;
- tarjetas, tablas, listas, botones y enlaces con «→».

**Pendiente:** validarlas con Alejandro o aportar su captura.

## Ajustes aplicados (sin cambios de API, contratos ni reglas de privacidad)

- **Copilot flotante:**
  - En las vistas de análisis, hallazgos, planes e informes queda compacto (solo Dot); se despliega al pasar el ratón o con el foco del teclado.
  - En las demás pantallas se reduce al desplazarse.
  - En móvil se oculta, porque el menú ya ofrece «Copilot IA».
  - El foco del teclado nunca queda debajo del botón (`scroll-padding`).
  - Se midió en 8 vistas a 1440, 1280 y 390 px: ya no tapa ningún enlace, botón ni campo, ni en reposo ni al desplazarse.
- **Empresas, Campañas, Portal, Copilot, Equipo y Configuración:** llevan la cabecera y los componentes aprobados.
- **Equipo y Configuración:** eran la misma pantalla. Ahora cada una muestra su contenido.
- **Campañas:** la tabla va de la más reciente a la más antigua.
- **Identificadores de campaña:** se muestran como mes y año («junio de 2026») en el Portal y en las citas del Copilot.
- **Persona empleada:**
  - Inicio lleva a «Responder el Pulse»;
  - se retiran el menú «Empresas» y el buscador de empresas, que no podía usar.
- **Portal:** la línea «Vista previa» solo la ve la consultora. Los subtítulos tienen la jerarquía correcta y los plurales están corregidos («1 acción»).
- **Copilot:** el ejemplo del campo es ahora una pregunta que el enrutado actual responde.

## Recorrido completo con datos sintéticos

Se probó en un entorno aislado: API en el puerto 8790 sobre una copia de la base original y Vite en 5174. La base de demostración no se tocó.

| Paso | Resultado |
|---|---|
| Acceso, inicio y cartera; Campañas | Correcto |
| Análisis: 5 pestañas, detalle de pregunta y de área | Correcto |
| Revisión: cambio de estado, aprobación y publicación del hallazgo | Correcto |
| Planes: crear, aprobar y publicar acción | Correcto, tras el bloqueo 1 |
| Informes: generar PDF y aprobar versión | Correcto |
| Portal (consultora y empresa): resultados, hallazgo, plan, informe y descarga | Correcto, tras el bloqueo 2 |
| Consultora colaboradora | No ve «Aprobar» ni «Publicar». El servidor deniega publicar resultados (403) y el acceso a Empresa 2. |
| Empresa cliente | Solo ve lo publicado. Se le deniega el análisis y la otra empresa. |
| Campaña: abrir, respuesta anónima del empleado, cerrar | Correcto. Con 1 respuesta los resultados quedan protegidos (umbral de 5). |
| Pulse con la campaña ya cerrada | Entra en modo prueba («Finalizar la prueba») y no guarda nada |
| Accesibilidad (axe, WCAG 2.2 AA) | Sin incidencias en todas las vistas revisadas |

## Bloqueos y diferencias que requieren decisión

1. **Falta la interfaz para editar un hallazgo.** Las propuestas del motor no traen recomendaciones, y las acciones solo se crean desde una recomendación. Desde la interfaz no se puede crear ningún plan de acción. La API ya lo permite (`POST …/insights/{id}/versions`); en la prueba se usó directamente.
2. **Falta la interfaz para publicar resultados en el Portal.** Sin ella, el Portal nunca muestra resultados. La API ya lo permite (`POST …/results-publications`), con permiso solo de publicación. Hay que decidir qué dimensiones se publican y si se incluyen las áreas, y esa es una decisión de privacidad.
3. **Enrutado del Copilot.** «¿Cómo ha evolucionado la claridad?» se abstiene (busca en políticas), mientras que «¿Qué resultado tiene la claridad?» responde con los resultados publicados. El cambio corresponde a la API.
4. **Textos del Pulse.**
   - Tras un envío real, el título es «Gracias por probar el Pulse»; conviene revisar ese texto.
   - Al responder, el empleado sale del espacio de trabajo hacia la experiencia pública del Pulse, que coincide con la captura aprobada.
5. **Siguen pendientes:**
   - la distribución de las cinco opciones (requiere un cambio de API);
   - el modo oscuro;
   - la ratificación de Dot en el botón del Copilot por parte de Ethical Strategists.

## Resolución de los bloqueos 1, 2 y 4 (8-12-2026, rama `feat/ui-edit-and-publish-results`)

Sin cambios de API, contratos, umbrales ni reglas de privacidad.

1. **Edición del hallazgo** (Hallazgos y Planes): «Editar hallazgo y recomendaciones» edita el título, la observación, las limitaciones y las recomendaciones.
   - Crea una versión nueva con `POST …/insights/{id}/versions`.
   - Solo se envían los campos cambiados; las evidencias no se envían, de modo que no se pueden quitar.
   - Un hallazgo aprobado vuelve a revisión y hay que aprobarlo de nuevo.
   - Avisa si una acción queda vinculada a una recomendación retirada.
   - Puede editar la consultora colaboradora; solo Alejandro aprueba.
   - Recorrido real verificado: propuesta del motor sin recomendaciones → recomendación añadida → aprobación de la versión 2 → acción creada y aprobada → aparece en Planes.
2. **Publicación de resultados en el Portal** (Informes y publicación): solo la ve quien tiene permiso de publicar, porque es una decisión explícita de Alejandro.
   - No hay nada preseleccionado: Alejandro elige las dimensiones y si incluye áreas y evolución.
   - Antes de publicar ve un resumen («Confirma lo que verá la empresa») con las áreas protegidas, que aparecen solo como «protegida».
   - Publica con `POST …/results-publications` y puede retirar la publicación.
   - El servidor recorta la instantánea a partir de las salidas protegidas, con el umbral de 5 y la supresión complementaria, y deniega la publicación a quien no tiene permiso.
   - Si los resultados de la empresa están protegidos (por ejemplo, una campaña con 1 respuesta), no ofrece publicar.
   - La consultora colaboradora solo ve el estado de la publicación.
   - Verificado en navegador: la empresa ve en su portal las dimensiones publicadas. axe no encuentra incidencias en la selección ni en el resumen.
3. **Texto final del Pulse:**
   - tras un envío real: «Respuesta enviada · Gracias por tu respuesta»;
   - en la prueba local: «Prueba completada · Gracias por probar el Pulse».

**Capturas aprobadas de Empresas, Campañas, Portal, Copilot, Equipo y Configuración:** no llegaron con el mensaje del 8-12 y no están en disco (las capturas de las 12:43 son de Análisis e Informes). La comparación queda pendiente de recibirlas.
