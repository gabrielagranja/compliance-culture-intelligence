# Sesión de trabajo: selección de datos y acceso a GESIS

**Fecha:** 2026-12-02 (hora de Madrid)  
**Estado:** consulta al cliente pendiente  
**Seguimiento:** [Issue #3: Seleccionar y validar el primer dataset](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/3)

## Propósito

Documentar la preparación de la primera consulta con Ethical Strategists sobre los datos que alimentarán el MVP de Compliance Culture Intelligence.

## Decisión de la sesión

Se enviaron al cliente las opciones de datasets para su valoración. La selección de la fuente principal y de los indicadores para el MVP **sigue pendiente de esa valoración y de la validación técnica**.

La recomendación de trabajo presentada al cliente es evaluar primero la encuesta sobre cultura ética en pymes de Malasia, mantener la encuesta de comunicación laboral de Rumanía como alternativa complementaria y conservar OSH Pulse 2025 como candidato europeo pendiente de acceso. Esta recomendación no constituye una aprobación del cliente ni modifica por sí sola el alcance de la gobernanza.

## Opciones presentadas

| Fuente | Aportación | Estado y límites conocidos |
| --- | --- | --- |
| [Cultura ética en pymes de Malasia](https://data.mendeley.com/datasets/xrhfp865fh/1) | 181 respuestas de gerentes-propietarios y contables sobre sistemas formales e informales, liderazgo y calidad de la información financiera. | Se han descargado e inspeccionado el CSV y el cuestionario. La ficha declara CC BY 4.0. Es una muestra pequeña de pymes malasias; el CSV incluye G1–G5 y el cuestionario muestra una pregunta G6, por lo que queda pendiente verificar la correspondencia completa. |
| [Comunicación laboral en Rumanía](https://zenodo.org/records/23503832) | 286 respuestas sobre comunicación, ambiente laboral, satisfacción y desempeño declarado. | CSV y diccionario verificados; la ficha declara CC BY 4.0. La muestra es de conveniencia y no mide directamente compliance. |
| [OSH Pulse 2025](https://search.gesis.org/research_data/ZA9142?doi=10.4232/1.14869) | Encuesta europea con cobertura de España sobre condiciones de trabajo, diálogo y riesgos psicosociales. | Los microdatos en GESIS siguen sin estar disponibles para el proyecto por un problema de acceso. Se descargó un CSV agregado del barómetro sobre presión de tiempo, útil como referencia, sin sustituir a los microdatos. |

La usuaria informó que los archivos de Rumanía y el CSV agregado de OSH Pulse se encuentran en la carpeta local `raw`. Su presencia en ese equipo no se ha verificado desde esta sesión. Los microdatos se mantienen fuera del repositorio conforme a `AGENTS.md`.

## Incidencia de acceso a GESIS

- GESIS solicita iniciar sesión para descargar el archivo de microdatos ZA9142.
- La página indicó que enviaría instrucciones por correo, pero al revisar el Gmail conectado no se encontró un mensaje de GESIS, incluido en spam y papelera.
- En la página de acceso revisada no se mostró una opción de registro. No se ha determinado la causa de la incidencia.
- El 2 de diciembre se envió una consulta al soporte de GESIS y la página confirmó la recepción. La respuesta queda pendiente.

## Próximos pasos

- **Ethical Strategists:** valorar en la consulta prevista para el 3 de diciembre las fuentes, las dimensiones y los indicadores útiles para la primera demostración. La respuesta del cliente queda pendiente.
- **Gabriela:** registrar el resultado de esa consulta y contrastar la fuente elegida con su documentación y condiciones de uso.
- **Proyecto:** completar la validación del cuestionario y las columnas, definir una variable objetivo apropiada para cualquier línea base de aprendizaje automático y documentar las limitaciones antes de entrenar.
- **Proyecto:** revisar la respuesta de GESIS cuando llegue y actualizar el estado de OSH Pulse.

## Resolución posterior

*Nota del 6-12-2026:* la consulta al cliente se resolvió el 3-12-2026 ([decisión de datos](2026-12-03-decision-de-datos-del-cliente.md)) y el acceso a OSH Pulse en GESIS quedó documentado (disponibilidad 0) en `sources/osh_pulse_2025/evaluation.yaml`.
