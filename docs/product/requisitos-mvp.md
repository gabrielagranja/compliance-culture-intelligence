# Requisitos del MVP y trazabilidad

**Actualizado:** 13-12-2026 (REQ-27 en borrador) · 11-12-2026 (estado de H22) · 9-12-2026 (integración de #47, #48 y #63; REQ-26 y REQ-27) · **Mantiene:** Gabriela Granja

Registro de los requisitos de Ethical Strategists para el MVP del ciclo de consultoría, con su estado, su especificación y su criterio de aceptación. El comportamiento detallado vive en OpenSpec; las decisiones de arquitectura, en `docs/adr/`. Procedencia: [acta del 6-12-2026](../session-notes/2026-12-06-requisitos-mvp-y-decisiones.md).

**Estados:** *confirmado* (requisito del cliente aceptado), *propuesto* (pendiente de ratificación), *pendiente* (decisión abierta), *fuera del MVP*.

## Requisitos

| ID | Requisito | Estado | Especificación o decisión | Criterio de aceptación |
| --- | --- | --- | --- | --- |
| REQ-01 | Ciclo completo de consultoría: cartera del consultor, diagnóstico, hallazgos, recomendaciones, publicación | Confirmado | `add-consultancy-mvp` | Recorrido completo demostrable con la Empresa 1 |
| REQ-02 | Base de datos sintética reproducible (Empresa 1 completa y Empresa 2 mínima) | Confirmado | `synthetic-pilot-data` | Misma semilla y escenario producen una base idéntica; 595 cuestionarios y 7.140 respuestas |
| REQ-03 | Tres dominios de datos separados; los sintéticos no validan el modelo | Confirmado | ADR 0002 | Un cálculo con orígenes mezclados falla |
| REQ-04 | Resultados por campaña, 8 bloques y 12 preguntas | Confirmado | `campaign-analytics` | Coinciden con el cálculo actual del Pulse para las mismas respuestas |
| REQ-05 | Comparación temporal entre campañas, solo con agregados | Confirmado | `campaign-analytics` | Evolución visible sin seguir a personas; segmentos protegidos ocultos en todas las campañas |
| REQ-06a | Segmentación por área y otras variables demográficas: **necesidad confirmada** | Confirmado | `campaign-analytics`, `pulse-indicators` (modificado) | Filtros disponibles bajo las reglas de privacidad |
| REQ-06b | Variables propuestas: género, rango de edad, antigüedad, nivel jerárquico y modalidad de trabajo | Propuesto | `synthetic-pilot-data` | Cada variable figura como «propuesta» o «ratificada» en el catálogo |
| REQ-06c | Conjunto exacto de variables | Pendiente: Ethical Strategists | — | Ratificación escrita registrada en un acta |
| REQ-07 | Controles de privacidad: supresión, deducción por diferencia, cruces restringidos, pregunta abierta | Confirmado | `privacy-controls` | Pruebas de propiedades: ningún grupo oculto de menos del mínimo es reconstruible |
| REQ-08a | Alerta para áreas con plantilla inferior a 10 | Confirmado | `privacy-controls` | Alerta visible al consultor, independiente de la supresión |
| REQ-08b | Supresión de segmentos con menos de 5 respuestas válidas | Confirmado (vigente) | `pulse-indicators`, `privacy-controls` | Sin conteos ni indicadores bajo el mínimo |
| REQ-08c | Umbral definitivo de publicación (¿subir a 10?) | Pendiente: Ethical Strategists | ADR 0004 | Decisión registrada; valor en la configuración central |
| REQ-09 | Hallazgos con evidencia verificable y limitación | Confirmado | `insight-review` | Toda referencia existe y es publicable; si no, el hallazgo se descarta |
| REQ-10 | Revisión humana: aprobar, editar, descartar antes de publicar | Confirmado | `insight-review`, ADR 0001 | Lo descartado nunca llega a la empresa; queda en auditoría |
| REQ-11 | Recomendaciones y plan de acción | Confirmado | `insight-review` | Acciones vinculadas a recomendaciones y evidencias |
| REQ-12 | Portal corporativo con resultados publicados | Confirmado | `client-portal` | Solo contenido publicado de la propia empresa |
| REQ-13 | Descarga del informe aprobado | Confirmado | `client-portal` | Solo versiones aprobadas, con fuentes y limitaciones |
| REQ-14 | Experiencia del empleado al responder el Pulse | Confirmado | `product-experience`, `react-experience` | Respuesta sin identificadores a una campaña abierta |
| REQ-15 | Gestión completa de colaboradores | Confirmado (P1) | Sin especificar | Se especifica después de los requisitos P0 |
| REQ-16 | Compliance Intelligence Copilot conversacional | Confirmado | `compliance-copilot`, ADR 0007 | Evaluado frente a la línea base; presentado como «en evaluación» hasta revisión del cliente |
| REQ-17 | Aislamiento entre empresas, probado con la Empresa 2 | Confirmado | `tenant-access-control` | Batería de aislamiento sin fugas en todas las rutas |
| REQ-18 | Sin entrenamiento con datos de clientes | Confirmado | ADR 0001, `tenant-access-control` | El entrenamiento rechaza orígenes de cliente o sintéticos |
| REQ-19 | Registro de auditoría de acciones administrativas | Confirmado | `tenant-access-control` | Cada publicación y revisión deja registro |
| REQ-20 | Rediseño SaaS conservando logotipo, Dot y paleta | Confirmado | ADR 0008, `product-experience` | Criterios WCAG 2.2 AA verificables y tabla equivalente por gráfico |
| REQ-21 | Dot como identidad del Copilot | Propuesto (exploración) | `product-experience` | Uso confirmado por Ethical Strategists frente a la restricción vigente |
| REQ-22 | Autorización de publicación de activos de marca en GitHub | Autorizado para el piloto y el repositorio privado (7-12-2026); uso público pendiente | `docs/design/autorizacion-activos-marca.md` | Autorización registrada o activos retirados del árbol |
| REQ-23 | Integridad del archivo evaluado (SHA-256) | Confirmado | `add-source-integrity-check` | Un archivo con otro hash no se carga |
| REQ-24 | Evaluación del modelo: discriminación, calibración, subgrupos, usos | Confirmado | `improve-model-evaluation-reporting`, `docs/model/harassment-v1-evaluacion.md` | Brier de referencia, aviso de calibración y muestras insuficientes marcadas |
| REQ-25 | Microsoft Foundry y Azure | Fuera del MVP | ADR 0003 | — |
| REQ-26 | Preguntas propias de cada empresa en una campaña, fuera de indicadores, evolución y hallazgos | Confirmado (Gabriela, 9-12-2026) | `add-campaign-questionnaire-editing` | Resultados solo de toda la empresa y con el mínimo de publicación; indicadores oficiales sin cambios |
| REQ-27 | Editar las 12 preguntas oficiales en una campaña | Confirmado (Gabriela, 9-12-2026, con la conformidad de Ethical Strategists que ella comunica; pendiente de acta) | `add-campaign-questionnaire-editing` | Implementado en borrador (tareas 2.1–2.3, 13-12-2026): una pregunta modificada o quitada y su dimensión quedan fuera de indicadores, evolución, hallazgos, informe y portal. Encuestas abiertas editables con versiones (#93, 13-12-2026). Pendiente: reordenar |
| REQ-29 | Personalizar la bienvenida de la encuesta con el logo y el nombre de cada empresa | Implementado (14-12-2026); decisiones de implementación pendientes de ratificar | `src/cci/company_logo.py`, `tests/test_company_logo.py`, editor (Datos) y banner del Pulse | Un logo por empresa, visible en todas sus encuestas, también las abiertas. Lo cambia la consultora de su cartera, con auditoría. PNG, JPEG o WebP de hasta 300 KB, comprobados por su contenido; sin SVG (puede llevar scripts). Se revisa en la vista previa del editor antes de compartir el enlace. Pendiente de ratificar: un logo por empresa y no por campaña, y que el cambio se aplique de inmediato a las abiertas |

## Trazabilidad de los hallazgos de la auditoría del 6-12-2026

| ID | Hallazgo | Resolución | Estado | Antes de la entrega |
| --- | --- | --- | --- | --- |
| H01 | OpenSpec sin fuente de verdad | 4 cambios corregidos y archivados; 2 sustituidos; `add-react-experience` actualizado | Hecho (F1) | Sí |
| H02 | Documentación desfasada | README, gobernanza, documentos de frontend, dependencias y evaluación actualizados; actas con notas | Hecho (F1) | Sí |
| H03 | Afirmaciones de Inicio que exceden lo verificado | `add-react-experience` tarea 2.2 | Hecho (7-12-2026) | Sí |
| H04 | Supresión complementaria incompleta | `harden-privacy-controls` (`src/cci/privacy.py`) | Hecho: integrado en `dev` con #47 (7-12-2026) | Sí |
| H05 | Segmentación frente a la regla «solo área» | REQ-06a/b/c; nota en `docs/pulse/cuestionario-v2.md` | Especificado; ratificación pendiente | Sí |
| H06 | Umbrales y priorización en el frontend; sin alerta < 10 | Umbrales y alerta: `harden-privacy-controls` (integrado con #47; el frontend lee los umbrales del backend). Priorización: `campaign-analytics` | Parcial | Sí |
| H07 | Pruebas ligadas a cifras del dataset | `add-react-experience` tarea 2.3 | Hecho (7-12-2026) | Sí |
| H08 | Verificación y CI incompletos | README con las tres verificaciones; alineación de CI propuesta | Parcial (ver decisiones) | Sí |
| H09 | PR #44 sin integrar | Integrada en `dev` el 6-12-2026 (`2a412d3`) con los tres checks del CI en verde, verificado con `gh`. Las ramas apiladas sobre ella se integran en `dev` sin rebase | Hecho | Sí |
| H10 | Activos de marca en Git | `docs/design/autorizacion-activos-marca.md` | Autorizado para el piloto y el repositorio privado (7-12-2026) | Sí |
| H11 | `.agents/` sin seguimiento | `.agents/skills/` versionado; `blueprint/` en `.gitignore` | Hecho | No |
| H12 | Texto del LLM no verificado | `compliance-copilot`, ADR 0007 | Especificado | Sí |
| H13 | Afirmación errónea sobre A10 | `docs/assistant/evaluacion-extractiva-v1.md` corregido | Hecho (F1) | Sí |
| H14 | Temperatura 0 no aplicada en Claude ni OpenAI | Nota de cierre en el cambio archivado | Hecho (F1) | Sí |
| H15 | Calibración del modelo | `improve-model-evaluation-reporting`; documentado en `docs/model/`. Brier de referencia y aviso de calibración en el panel, sin reentrenar | Hecho: integrado con #63 (7-12-2026). El modelo sigue sin calibrar; el aviso lo hace visible | Sí |
| H16 | España y subgrupos con muestra insuficiente | Igual que H15: España y los grupos por debajo de `min_positives` quedan marcados | Hecho: integrado con #63 (7-12-2026) | Sí |
| H17 | `selection_metric` muerto; prevalencia ponderada | Nota de cierre en el cambio archivado | Hecho (F1) | No |
| H18 | Sin comprobación del hash evaluado | `add-source-integrity-check`; con él se corrige la contradicción del manifiesto de Malasia (muestreo por conveniencia) y se regenera el panel | Hecho: integrado con #48 (7-12-2026); panel regenerado desde una carpeta vacía con valores sin cambios | Sí |
| H20 | Indicadores públicos sin mínimo de grupo en el código | Decisión pendiente (no hay umbral aprobado para fuentes públicas) | Pendiente | No |
| H21 | Participación de OSH con 28.204 respuestas junto a indicadores de España y la UE-27 | Corregir el texto en el panel | Pendiente (F3) | Sí |
| H22 | API sin autenticación | Mitigado solo para la demo: roles y aislamiento comprobados en el servidor e identidad de demostración rotulada como tal (`tenant-access-control`); las personas empleadas no la usan, responden por el enlace o el QR de la campaña. La autenticación real no está especificada: `tenant-access-control` solo exige no presentar la identidad de demo como autenticación, y ADR 0005 elige el stack sin decidir método, sesión, invitaciones ni recuperación de contraseña | Pendiente: especificar (antes figuraba «Especificado») | Sí |
| H23 | Revisión en navegador real | `add-react-experience` tarea 2.4 | Hecho (7-12-2026), salvo la prueba con lector de pantalla real | Sí |
| H24 | Recuentos de comentarios bajo el mínimo | `harden-privacy-controls` | Hecho: integrado con #47 (7-12-2026) | Sí |
| H25 | Vulnerabilidades de herramientas de desarrollo | `docs/development-dependency-review.md` actualizado | Documentado | No |
| H26 | Riesgo de plazo | ADR 0003, incrementos en `add-consultancy-mvp` | Seguimiento | Sí |
| H27 | Prueba intermitente `test_server[415]` en Windows (`ConnectionAborted`, 1 de cada 3 ejecuciones aisladas) | Confirmado con un diagnóstico de 300 peticiones: sin leer el cuerpo, 23 fallos (415) y 75 (cuerpo de 64 KiB); leyéndolo, 0. El servidor descarta el cuerpo rechazado hasta 64 KiB y cierra la conexión si es mayor; prueba de regresión repetida. El 7-12-2026 reapareció en `test_unknown_routes_and_methods`: 404 a POST y 405 a PUT, DELETE y PATCH tampoco leían el cuerpo (11 y 15 fallos de 200; 0 tras descartarlo). Corregido y añadido a la misma prueba | Corregido | Sí |
| P01–P06 | Deuda técnica menor (CLI, duplicación, EDA desactualizado, escrituras no atómicas, reglas de alcance, auditoría Python) | Después de la entrega | Registrado | No |
