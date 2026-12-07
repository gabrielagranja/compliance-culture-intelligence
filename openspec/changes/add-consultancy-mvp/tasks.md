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
- Las variables de segmentación se generan como propuestas; el catálogo es de solo lectura y no hay filtros (tarea 3.1).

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

- [ ] 3.1 Catálogo de variables con su estado (propuesta o ratificada) y cruces permitidos; verificar las pruebas de propiedades de privacidad sobre filtros.

## 4. Hallazgos y revisión humana

- [ ] 4.1 Motor estadístico y plantillas de hallazgos con evidencia verificada y limitación.
- [ ] 4.2 Flujo proponer, editar, aprobar o descartar y publicar, con registro de auditoría; verificar que lo descartado nunca llega a la empresa.
- [ ] 4.3 Hipótesis con LLM opcional limitado a identificadores de evidencia existentes; verificar el rechazo de referencias inventadas.
- [ ] 4.4 Recomendaciones y acciones.

## 5. Portal corporativo e informe

- [ ] 5.1 Portal con solo contenido publicado; verificar con pruebas de aislamiento y de publicación.
- [ ] 5.2 Informe versionado descargable solo cuando está aprobado.

## 6. Pulse del empleado conectado

- [ ] 6.1 Reutilizar el recorrido actual para responder una campaña abierta sin identificadores; verificar el rechazo de campos identificativos.

## 7. Compliance Intelligence Copilot

- [ ] 7.1 Verificación de afirmaciones de la respuesta generativa y respaldo extractivo.
- [ ] 7.2 Evaluación con Claude y GPT frente a la línea base (antes tarea 5.2 de `add-policy-assistant`).
- [ ] 7.3 Consulta de resultados agregados publicados de la empresa del usuario.

## 8. Experiencia de producto

- [ ] 8.1 Arquitectura de información por roles y rediseño visual con logotipo, Dot y paleta.
- [ ] 8.2 Revisión de accesibilidad WCAG 2.2 AA en navegador real.
