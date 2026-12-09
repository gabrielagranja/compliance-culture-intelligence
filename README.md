# Compliance Culture Intelligence

Prototipo académico de inteligencia artificial para el ciclo de consultoría en cultura de cumplimiento: encuestas Pulse por campañas con resultados agregados y protegidos, hallazgos con revisión humana, portal para la empresa cliente, indicadores de encuestas públicas, un modelo de factores asociados al acoso y un asistente que cita sus fuentes. Funciona solo con datos públicos y sintéticos.

**Autora:** Gabriela Granja · **Evaluación académica:** Factoría F5 · **Cliente propuesto para validación:** Ethical Strategists

> **La versión de trabajo está en la rama [`dev`](https://github.com/gabrielagranja/compliance-culture-intelligence/tree/dev).** Esta rama `main` solo presenta el proyecto: no contiene todavía el código de la aplicación. Para revisar, probar o ejecutar la demo, usa `dev` y su [README](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/README.md).

## Visión del proyecto

Los profesionales de compliance necesitan comprender el entorno en el que se aplican las políticas y encontrar información que respalde sus decisiones. El proyecto combina encuestas internas por campañas, datos públicos de referencia y consultas a documentos de ejemplo, de manera que cada resultado pueda interpretarse en su contexto y rastrearse a su fuente.

El 6-12-2026 Ethical Strategists amplió el MVP del prototipo inicial (panel de indicadores y asistente documental) al ciclo completo de su consultoría.

## Estado actual

**Fase: MVP del ciclo de consultoría, implementado y verificado con datos sintéticos.** Pendiente la evaluación y validación con el cliente y la rúbrica.

| Área | Estado en `dev` |
| --- | --- |
| Datos públicos | Malasia y OSH Pulse 2025 aprobadas; carga inmutable con comprobación del archivo evaluado, validación y 38 indicadores trazables |
| Modelo | Clasificador de factores asociados al acoso (PR-AUC 0,255 frente a 0,075 de la línea base), solo en agregado; la interfaz avisa de que no está calibrado y de la muestra insuficiente de España |
| Pulse y campañas | Cuestionario v2 de 12 preguntas; campañas por empresa con respuesta anónima, mínimo de 5 respuestas válidas, protección por diferencia y alerta de áreas de menos de 10 personas |
| Ciclo de consultoría | Cartera, análisis y evolución entre campañas, hallazgos con revisión humana, planes de acción, informe PDF aprobado, publicación y portal de solo lectura para la empresa, Copilot con respuestas verificadas |
| Interfaz | Espacio de trabajo con tres experiencias (consultora, empresa cliente y persona empleada) y páginas públicas del Pulse, referencias y asistente; WCAG 2.2 AA comprobada con herramientas automáticas y teclado |
| Calidad | CI obligatorio (OpenSpec, backend y frontend) en cada integración a `dev`; aislamiento entre empresas probado |

**Limitaciones principales:** identidad de demostración sin autenticación real; datos sintéticos con tendencias diseñadas; filtros demográficos desactivados y umbral definitivo de publicación pendientes de Ethical Strategists; sin prueba con lector de pantalla real. La lista completa está en el [README de `dev`](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/README.md#limitaciones-conocidas) y en el [cierre del MVP](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/product/cierre-mvp.md).

## Datos

| Fuente | Uso | Estado |
| --- | --- | --- |
| [Cultura ética en pymes de Malasia](https://data.mendeley.com/datasets/xrhfp865fh/1) | Indicadores de referencia | Aprobada (CC BY 4.0) |
| [OSH Pulse 2025](https://doi.org/10.4232/1.14869) | Contexto de España y la UE-27 y datos del modelo | Aprobada (GESIS ZA9142 v2.0.0) |
| Empresa 1 y Empresa 2 (sintéticas) | Campañas Pulse de demostración | Generadas desde un escenario versionado; solo verifican la plataforma |

Los datos públicos, sintéticos y de clientes conservan su origen y no se combinan en los cálculos. Las muestras públicas no permiten diagnosticar la cultura de una empresa concreta. El proyecto no trata datos de empleados reales.

## Cómo revisar y ejecutar la versión de trabajo

Desde un clon con acceso al repositorio:

```bash
git switch dev
```

En `dev`, el README explica:

- **Verificaciones** (OpenSpec, backend y frontend), sin credenciales de IA ni microdatos: [cómo revisar el proyecto](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/README.md#cómo-revisar-el-proyecto).
- **Demo local con datos sintéticos** y las identidades para entrar como consultora, empresa cliente o persona empleada: [demo local](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/README.md#demo-local-con-datos-sintéticos) y [experiencias de usuario](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/README.md#experiencias-de-usuario).

## Documentación y seguimiento

- [Gobernanza: propósito, alcance, responsabilidades y decisiones pendientes](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/governance.md).
- [Requisitos del MVP y trazabilidad](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/product/requisitos-mvp.md) · [Cierre del MVP](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/product/cierre-mvp.md).
- [Decisiones de arquitectura (ADR)](https://github.com/gabrielagranja/compliance-culture-intelligence/tree/dev/docs/adr) · [Especificaciones OpenSpec](https://github.com/gabrielagranja/compliance-culture-intelligence/tree/dev/openspec).
- [Evaluación del modelo](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/docs/model/harassment-v1-evaluacion.md).
- [Actas de trabajo](https://github.com/gabrielagranja/compliance-culture-intelligence/tree/dev/docs/session-notes) · [Issues](https://github.com/gabrielagranja/compliance-culture-intelligence/issues) · [Flujo de contribución](https://github.com/gabrielagranja/compliance-culture-intelligence/blob/dev/AGENTS.md).

Microsoft Foundry y Azure son roadmap posterior al MVP. Los cambios se preparan en ramas propias y se revisan mediante pull requests. Los microdatos, las credenciales, los secretos y los archivos temporales se mantienen fuera del repositorio.
