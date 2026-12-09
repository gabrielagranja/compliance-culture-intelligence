# Cierre del MVP

**Fecha:** 7-12-2026 · **Actualizado:** 9-12-2026 (estado de integración de #47, #48 y #63) · **Demostración:** 10-12-2026 · **Datos:** exclusivamente sintéticos y fuentes públicas

Este documento resume qué entrega el MVP, cómo se ha verificado y qué queda fuera. El detalle de cada tarea está en `openspec/changes/*/tasks.md`. La trazabilidad de requisitos y hallazgos está en [requisitos del MVP](requisitos-mvp.md).

## Qué entrega

| Bloque | Estado | Dónde |
| --- | --- | --- |
| Pulse de 12 preguntas, local o respondiendo a una campaña abierta de forma anónima | Hecho | `add-consultancy-mvp` 6.1 |
| Resultados agregados con mínimo de 5 respuestas válidas y alerta de áreas con menos de 10 personas | Hecho | `add-consultancy-mvp` 1.4 |
| Evolución entre campañas («El pulso de la cultura») y comparativa | Hecho | `add-consultancy-mvp` 2 |
| Revisión de hallazgos, aprobación y publicación por Alejandro; planes de acción | Hecho | `add-consultancy-mvp` 4 |
| Informe PDF de campaña | Hecho | `add-consultancy-mvp` 5.2 |
| Portal corporativo de solo lectura con lo publicado | Hecho | `add-consultancy-mvp` 5.1 |
| Copiloto con Ollama (`qwen2.5:7b-instruct`), afirmaciones verificadas y modo extractivo de respaldo; hipótesis generativas solo como borrador para revisión | Hecho | `add-consultancy-mvp` 7.1–7.3 |
| Referencias públicas y modelo de factores asociados, con avisos de calibración y de muestra (el modelo sigue sin calibrar) | Hecho | `improve-model-evaluation-reporting` (#63) |
| Reglas de privacidad centralizadas: protección por diferencia con varios grupos, por pregunta y en los recuentos de comentarios | Hecho | `harden-privacy-controls` (#47) |
| Comprobación del SHA-256 del archivo evaluado y manifiesto de Malasia corregido (muestreo por conveniencia) | Hecho | `add-source-integrity-check` (#48) |
| Rediseño «Human Culture» y accesibilidad WCAG 2.2 AA | Hecho, con una excepción (abajo) | `add-consultancy-mvp` 8.1–8.2 |

## Verificación

- **Pruebas automáticas:**
  - `npm run check`;
  - `uv run pytest`;
  - `npm test --prefix frontend/react`;
  - `npm run build --prefix frontend/react`;
  - CI obligatorio en verde en cada integración a `dev`.
- **Navegador real:** Microsoft Edge 158 sin interfaz, a 320, 360, 640 y 1440 px.
  - Auditoría axe-core sin infracciones WCAG 2.2 A ni AA en las diez vistas.
  - Teclado completo en el Pulse.
  - Recorrido «abrir campaña → responder el Pulse → confirmación».
  - Resultado en `add-consultancy-mvp/tasks.md`, «Cierre de 8.1 y 8.2».

## Lo que no se ha verificado

- **Prueba con lector de pantalla real (NVDA, JAWS o Narrador).** No se ha hecho; conviene hacerla antes de un piloto con empresas.

## Decisiones vigentes que la demostración respeta

- **Filtros demográficos desactivados.** Se mantienen así hasta verificar su protección y ratificar las variables autorizadas (REQ-06c).
- **Umbrales sin cambios.** El mínimo de publicación sigue en 5 respuestas válidas y la alerta, en áreas de menos de 10 personas (REQ-08c pendiente).
- **Fuera del MVP por decisión.** Microsoft Foundry y la evaluación de proveedores comerciales por API.
- **Activos de marca y fotografías.** Autorizados solo para el piloto y el repositorio privado. Las fotografías son imágenes generadas, sin licencia de stock ([registro](../design/autorizacion-activos-marca.md)).

## Pendiente fuera del MVP

- **Decisiones de Ethical Strategists:**
  - variables de segmentación (REQ-06c);
  - umbral definitivo de publicación (REQ-08c);
  - umbrales de los hallazgos;
  - asignación de ítems a las preguntas del cliente.
- **Producción:**
  - autenticación real de la API (H22, ADR 0005);
  - mínimo de grupo para los indicadores públicos (H20);
  - texto de participación de OSH (H21).
- **Uso público de los activos.** Necesita una autorización expresa.
