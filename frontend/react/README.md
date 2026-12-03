# Frontend React — migración gradual

Desde la raíz: `npm ci --prefix frontend/react` y `npm run dev --prefix frontend/react`.

`npm run build --prefix frontend/react` verifica TypeScript y genera dist. `npm test --prefix frontend/react` ejecuta la regresión del recorrido Pulse.

El prototipo estático anterior conserva el panel ficticio. Esta aplicación implementa las etapas 1–3; el panel React ya permite explorar agregados ficticios; la API sigue pendiente. Consulta docs/frontend/react-stages-1-3.md para contratos, límites de seguridad y decisiones abiertas.

Etapa 4: Resultados muestra participación, comparación con empresa y detalle por pregunta. El archivo results-demo.json se reproduce con node frontend/react/export-demo.cjs desde la raíz. Los grupos protegidos se exportan solo con su estado. No contiene microdatos ni resultados de Malasia u OSH.

### Consulta documental
Por defecto solo se pueden explorar ejemplos editoriales (sin red). El formulario libre permanece desactivado. Para integrar un servicio de desarrollo, servir la aplicación y la API bajo el mismo origen y compilar con VITE_DOCUMENTAL_API=enabled. Contrato propuesto: POST /api/policy-assistant, cuerpo {question:string}; salida {status:"answered",answer:string,citations:[{section:string,quote:string}]} o {status:"abstained",reason:string}. Una respuesta sin citas se descarta. El backend debe validar los pasajes literales contra el corpus, controlar alcance y acceso y evitar registrar preguntas sensibles. No hay un servidor documental implementado en dev en esta revisión.
