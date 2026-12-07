# Sesión de trabajo: requisitos del MVP de consultoría y decisiones de la auditoría

**Fecha:** 2026-12-06 (hora de Madrid)  
**Estado:** requisitos recibidos y decisiones adoptadas; ratificaciones pendientes indicadas  
**Antecedentes:** [alertas, participación y Pulse](2026-12-03-alertas-participacion-y-pulse.md)

## Requisitos recibidos de Ethical Strategists

Ethical Strategists pide pasar de un prototipo de capacidades a un MVP que represente el ciclo completo de su consultoría:

- Cartera del consultor y varias empresas aisladas.
- Una Empresa 1 sintética de 250 personas en 8 áreas, con tres campañas Pulse (febrero, junio y noviembre de 2026; 180, 200 y 215 respuestas).
- Comparación temporal agregada.
- Segmentación protegida.
- Hallazgos con evidencia, revisión humana, recomendaciones y plan de acción.
- Portal corporativo e informe aprobado.
- Experiencia del empleado y un asistente conversacional.

Se distinguen tres dominios de datos (públicos, sintéticos del piloto y privados de clientes) y cuatro principios: aislamiento entre empresas, no entrenar con datos de clientes, revisión humana y privacidad por diseño. La lista completa, con su estado y su criterio de aceptación, está en [requisitos del MVP](../product/requisitos-mvp.md).

## Decisiones adoptadas por Gabriela Granja

| N.º | Decisión |
| --- | --- |
| 1 | **Segmentación demográfica.** Ethical Strategists confirma la necesidad de segmentar por área y por otras variables demográficas. La regla anterior del cuestionario («el área es el único dato de contexto») queda como antecedente de un requisito en evolución. El conjunto exacto de variables está pendiente de ratificación. Los datos sintéticos pueden incluir las variables propuestas, identificadas como tales, sin que ello autorice a recogerlas de empleados reales. |
| 2 | **PR #44.** Se integra en `dev` solo si el alcance es correcto, no hay conflictos y el CI es satisfactorio. Si no se puede verificar el estado remoto, se informa del bloqueo. |
| 3 | **Activos de marca.** La autorización de uso y publicación queda pendiente. No se añaden activos nuevos ni se eliminan los existentes, ni se reescribe el historial, sin autorización expresa. |
| 4 | **Privacidad.** Se corrige la supresión complementaria antes de añadir campañas y filtros, incluidos los recuentos de comentarios y la deducción entre segmentos. Las reglas se centralizan en el backend. Los umbrales no se modifican. |
| 5 | **Modelo.** Se revisan la calibración y la interpretación, con un predictor de referencia correcto en el conjunto de prueba y sin ajustar nada con él. Las probabilidades no se presentan como riesgo individual. |
| 6 | **Integridad de fuentes.** El SHA-256 del archivo cargado debe coincidir con el evaluado. |
| 7 | **Copilot.** No se renuncia a él. El modo extractivo se conserva como línea base y respaldo, con integración generativa con evidencia verificable. No se presenta como capacidad validada. |
| 8 | **Ejecución.** Incrementos verticales sin congelación del alcance. La congelación la decide Gabriela. Foundry y Azure quedan como roadmap posterior. |
| 9 | **Identidad visual.** Se conservan solo el logotipo, Dot y la paleta. El blueprint no es vinculante. Se explora Dot como identidad del Copilot. La autorización de los activos se documenta aparte. |
| 10 | **Fase F1.** Se autoriza la consolidación documental, sin cambios funcionales. |

## Pendiente

- **Ethical Strategists:**
  - ratificar el conjunto de variables de segmentación y el umbral definitivo de publicación;
  - confirmar el uso de Dot como identidad del Copilot;
  - autorizar la publicación de los activos de marca.
- **Gabriela:**
  - aprobar el stack de backend (ADR 0005);
  - comprobar la PR #44 en GitHub.

## Nota de resolución (6-12-2026, cierre de F1)

Gabriela aprueba la consolidación F1 y decide:

- ADR 0005 aceptado (FastAPI, Pydantic, SQLAlchemy, SQLite, Recharts, router mínimo y Alembic solo si hace falta), con dependencias introducidas de forma progresiva.
- `blueprint/` se excluye en `.gitignore`; se versionan solo las skills compartidas de `.agents/skills/`.
- Las versiones de Node y los nombres de jobs de CI no cambian hasta verificar compatibilidad y protección de ramas.
- Dot sigue siendo la mascota de Ethical Strategists; el Copilot usa una identidad neutra hasta confirmar la autorización de marca.
- Siguen pendientes de ratificación las variables demográficas, el umbral definitivo de publicación y la autorización de activos; no bloquean el desarrollo con datos sintéticos.
- La prueba intermitente `test_server[415]` se registra (H27) y se investiga con una comprobación específica antes de corregirla.
- La contradicción metodológica del manifiesto de Malasia se corrige con `add-source-integrity-check` y su regeneración.
- Siguiente incremento: `harden-privacy-controls`.
