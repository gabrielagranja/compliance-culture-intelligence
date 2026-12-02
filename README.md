# Compliance Culture Intelligence

Prototipo académico para explorar indicadores agregados relacionados con la cultura de cumplimiento y consultar políticas de ejemplo mediante un asistente de IA que cite sus fuentes.

El proyecto está desarrollado por **Gabriela Granja** como proyecto final de la especialización en inteligencia artificial de **Factoría F5**, con **Ethical Strategists** como contraparte propuesta para la validación funcional.

## Estado actual

**Fase: preparación de datos y definición del MVP.** El repositorio contiene la gobernanza, una propuesta de ingesta de encuestas y las verificaciones básicas del entorno. La fuente para el primer análisis está pendiente de valoración del cliente y validación técnica.

| Componente | Estado |
| --- | --- |
| Gobernanza y alcance | Documentados; la propuesta inicial continúa en revisión. |
| Entorno y verificaciones | Dependencias fijadas, validación de OpenSpec, prueba mínima y flujo de GitHub Actions para PRs hacia `dev`. |
| Datos e ingesta | Candidatos identificados; selección, contrato, carga y análisis exploratorio pendientes. |
| Dashboard | Previsto; todavía no hay interfaz implementada. |
| Asistente documental | Previsto; aún no hay recuperación de documentos ni respuestas con citas implementadas. |
| Modelo y evaluación | Tarea, datos y criterios de evaluación pendientes. La clasificación temática depende de contar con datos etiquetados adecuados y de confirmar su encaje académico. |

En esta fase puede revisarse la documentación y ejecutar las comprobaciones del repositorio. La demostración funcional se evaluará cuando estén implementadas sus capacidades.

## Problema y objetivo

Los profesionales de compliance necesitan interpretar información sobre el entorno organizacional y localizar evidencia en políticas internas. El prototipo busca facilitar esa exploración mediante indicadores trazables y respuestas basadas en documentos de ejemplo.

El objetivo académico es comprobar si una fuente de encuestas puede transformarse en indicadores agregados reproducibles y si un asistente puede responder preguntas sobre políticas mostrando los pasajes que respaldan sus respuestas.

## Alcance previsto del MVP

- **Ingesta y análisis:** evaluar una fuente pública, documentar su procedencia y condiciones de uso, validar sus variables y realizar un análisis exploratorio.
- **Indicadores agregados:** presentar distribuciones y medidas con su fuente, población, denominador y limitaciones.
- **Asistente documental:** consultar de dos a cinco políticas de ejemplo con recuperación documental, citas y abstención cuando falte evidencia.
- **Bienvenida y Pulse:** mostrar un recorrido de demostración con un perfil ficticio y preguntas diferenciadas de percepción y aprendizaje.
- **Clasificación temática:** valorar una línea base si existen datos etiquetados reutilizables y se confirma que responde a los requisitos académicos.

El proyecto se limita a un prototipo académico. El alcance detallado, sus exclusiones y la forma de registrar decisiones están en [la gobernanza](docs/governance.md).

## Datos candidatos

La selección final sigue pendiente de la valoración de Ethical Strategists y de la revisión de relevancia, acceso, licencia, diccionario y calidad. Las fuentes se usan para explorar el prototipo en el contexto de la población que representa cada estudio.

| Fuente | Aportación | Situación |
| --- | --- | --- |
| [Cultura ética en pymes de Malasia](https://data.mendeley.com/datasets/xrhfp865fh/1) | 181 respuestas de gerentes-propietarios y contables sobre sistemas éticos, liderazgo y calidad de la información financiera. | Candidata recomendada para la primera consulta con el cliente; CSV y cuestionario disponibles bajo CC BY 4.0. Pendiente comprobar la correspondencia completa entre preguntas y columnas. |
| [Comunicación laboral en Rumanía](https://zenodo.org/records/23503832) | 286 respuestas sobre comunicación, ambiente laboral, satisfacción y desempeño declarado. | Fuente complementaria disponible bajo CC BY 4.0; muestra de conveniencia. |
| [OSH Pulse 2025](https://search.gesis.org/research_data/ZA9142?doi=10.4232/1.14869) | Encuesta europea sobre condiciones de trabajo y riesgos psicosociales, con cobertura de España. | Microdatos pendientes de acceso en GESIS. Existe un CSV agregado del barómetro como referencia por país. |

Las muestras de Malasia y Rumanía no representan a Ethical Strategists ni permiten por sí solas diagnosticar a una empresa. Los datos públicos, los registros ficticios y cualquier futuro dato de cliente deben conservar su origen identificable y su tratamiento diferenciado.

La consulta al cliente y la incidencia de GESIS están registradas en [el acta del 2 de diciembre de 2026](docs/session-notes/2026-12-02-datasets-y-acceso-gesis.md). La propuesta técnica para seleccionar y preparar la fuente se encuentra en [OpenSpec](openspec/changes/add-survey-ingestion/proposal.md).

## Criterios para evaluar el prototipo

Cuando las funcionalidades estén implementadas, la evaluación prevista incluirá:

1. **Datos e indicadores:** comprobar la fuente, licencia, versión, pregunta, transformaciones, respuestas válidas y denominador de cada indicador.
2. **Trazabilidad:** reproducir un indicador desde una entrada validada y mantener separados los datos públicos y los registros simulados.
3. **Asistente:** evaluar al menos diez consultas sobre políticas de ejemplo, incluidas preguntas sin respaldo documental, y revisar las citas y abstenciones.
4. **Validación funcional:** contrastar con Ethical Strategists la utilidad y la interpretación de los resultados.
5. **Evaluación académica:** confirmar con Factoría F5 la rúbrica, los entregables y los requisitos sobre un posible modelo propio.

Estos son criterios previstos, no resultados ya alcanzados. La propuesta de ingesta incluye [escenarios verificables](openspec/changes/add-survey-ingestion/specs/public-survey-ingestion/spec.md) y [tareas pendientes](openspec/changes/add-survey-ingestion/tasks.md).

## Verificación local del repositorio

### Requisitos

- Node.js `22.20.0` o posterior y npm.
- Acceso a las dependencias de desarrollo indicadas en `package-lock.json`.

Desde la raíz del repositorio:

```bash
npm ci
npm run check
```

`npm run check` ejecuta `npm run lint`, que valida los cambios de OpenSpec con la CLI `2.2.0` en modo estricto, y `npm test`, que ejecuta la prueba mínima del entorno. Estas comprobaciones revisan la base documental y la configuración actual. No requieren credenciales de IA ni descargar microdatos.

GitHub Actions ejecuta los mismos comandos en las pull requests dirigidas a `dev` con Node.js `22.20.0`. La revisión de los avisos pendientes de dependencias de desarrollo está en [docs/development-dependency-review.md](docs/development-dependency-review.md).

## Organización y trabajo

| Ubicación | Contenido |
| --- | --- |
| [`docs/governance.md`](docs/governance.md) | Fuente de verdad del propósito, público, alcance y responsabilidades. |
| [`docs/session-notes/`](docs/session-notes/) | Actas de trabajo y decisiones registradas. |
| [`openspec/changes/add-survey-ingestion/`](openspec/changes/add-survey-ingestion/) | Propuesta, diseño, especificación y tareas de la futura ingesta. |
| [`test/`](test/) y [`.github/workflows/`](.github/workflows/) | Prueba mínima y verificaciones automatizadas. |

El trabajo se realiza en ramas propias creadas desde `dev`, con pull requests hacia esa rama. Los microdatos, las credenciales, los secretos y los archivos temporales se mantienen fuera del repositorio. Consulta [AGENTS.md](AGENTS.md) para el flujo de contribución.
