# React: contrato de las etapas 1–3

> **Estado a 6-12-2026.** Este documento registra el contrato de las etapas 1–3 y se conserva como histórico. Desde entonces:
>
> - el prototipo estático se retiró (`9c80eed`);
> - Resultados y Asistente están implementados;
> - existe la API local del asistente (`uv run cci serve`), servida a través del proxy de Vite.
>
> Los requisitos vigentes están en `openspec/changes/add-react-experience`; la evolución hacia una arquitectura con API, en [ADR 0006](../adr/0006-evolucion-incremental-del-frontend.md); el diseño, en [identidad visual](../design/identidad-visual.md). Las reglas de seguridad por capas de abajo siguen vigentes.

Base remota: dev 5c3ae7295c88c844bc2fa7ca8a28f41f1f881186. Migración gradual: el prototipo anterior permanece disponible; React se ejecuta en frontend/react.

## Decisión técnica
React, TypeScript estricto y Vite. CSS y activos originales del blueprint. Sin biblioteca de componentes, fuentes remotas, analítica ni servicios externos. La compilación genera archivos estáticos. No se afirma que exista API o autenticación.

## Mapa de experiencia
Resumen → Pulse (área ficticia, tres bloques, revisión, finalización). Resultados → integración pendiente, etapa 4. Fuentes → separación de Malasia y OSH. Asistente → servicio pendiente, etapa 5. Navegación con hash y foco en encabezado. El borrador sobrevive al cambio de vista y se borra al finalizar o recargar.

## Decisiones abiertas
Redacción definitiva, criterios de cálculo, taxonomía del modelo, corpus RAG, contratos API, usuarios autorizados, alojamiento y retención. Las perspectivas empleado y profesional no representan roles autenticados implementados.

## Seguridad por capas
- React representa texto como datos; no usar HTML dinámico, eval ni scripts generados a partir de respuestas.
- Validación de opciones permitidas y longitud del comentario. Ningún secreto, token privado o microdato en variables VITE ni assets.
- Sin persistencia de respuestas en URL, cookies o almacenamiento del navegador. Sin telemetría ni peticiones de envío en la demo.
- API futura: autenticación y autorización por recurso, aislamiento por organización, validación independiente, límites de tasa/tamaño, supresión directa y complementaria antes de entregar resultados. La interfaz nunca es frontera de permisos.
- Sesiones futuras: preferir cookies HttpOnly/Secure/SameSite y protección CSRF según arquitectura. CORS con orígenes permitidos. No implementar roles ficticios ocultando botones.
- Hosting: HTTPS; configurar y verificar CSP, frame-ancestors, nosniff y Referrer-Policy en el servidor. No declarar estas cabeceras activas desde un archivo de documentación. Ajustar connect-src a la API aprobada.
- RAG futuro: documentos y respuestas no confiables; citas con destinos permitidos, ningún HTML arbitrario, sin secretos o ejecución de instrucciones de documentos.
- CI: lockfile, compilación TypeScript, pruebas de interacción, revisión de dependencias. Evitar datos personales en logs y evidencias.

## Verificación
npm ci --prefix frontend/react
npm run build --prefix frontend/react
npm test --prefix frontend/react

Pendiente: revisión visual real a 320/768/1440 px, zoom 200 %, teclado y lector de pantalla. No confundir pruebas de DOM con accesibilidad certificada. Los estados de carga y fallo de red se implementarán con operaciones reales; no se simula una API existente.
