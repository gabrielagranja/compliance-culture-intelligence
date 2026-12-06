# Sesión de trabajo: decisión de datos de Ethical Strategists

**Fecha:** 2026-12-03 (hora de Madrid)  
**Estado:** decisión del cliente recibida; verificación técnica pendiente  
**Seguimiento:** [Issue #3: Seleccionar y validar el primer dataset](https://github.com/gabrielagranja/compliance-culture-intelligence/issues/3)  
**Antecedente:** [Sesión del 2 de diciembre: selección de datos y acceso a GESIS](2026-12-02-datasets-y-acceso-gesis.md)

## Propósito

Registrar la valoración de Ethical Strategists sobre las fuentes presentadas el 2 de diciembre y lo que queda por verificar antes de aprobar cada fuente en el flujo de ingesta.

## Decisión del cliente

| Fuente | Papel acordado | Indicaciones del cliente |
| --- | --- | --- |
| [Cultura ética en pymes de Malasia](https://data.mendeley.com/datasets/xrhfp865fh/1) | Base de los indicadores de cultura ética. | Usar los bloques de sistemas formales, sistemas informales y liderazgo. Excluir el bloque de religiosidad y las preguntas B8, C4 y D5, por ser muy específicas del contexto malasio. En las preguntas F2, G5 e I4, redactadas en sentido inverso, la respuesta favorable es estar en desacuerdo. G1–G5 corresponden al bloque de «representación fiel» de la información financiera. |
| [OSH Pulse 2025](https://search.gesis.org/research_data/ZA9142?doi=10.4232/1.14869) (GESIS ZA9142) | Contexto para España sobre presión, acoso y voz. | El cliente ya tiene acceso a los microdatos y los compartirá en breve. Cubre la dimensión de «viabilidad» del modelo de Kaptein que se utilizará. |
| [Comunicación laboral en Rumanía](https://zenodo.org/records/23503832) | Sin papel asignado en esta valoración. | El cliente no la menciona. Se mantiene como alternativa documentada y no se usa para indicadores mientras no se decida otra cosa. |

Esta valoración fija la orientación de los datos. Según el flujo de `add-survey-ingestion`, una fuente solo se aprueba para calcular indicadores después de documentar con evidencia los cinco criterios: relevancia, acceso, licencia, diccionario de variables y calidad.

## Consecuencias para el proyecto

- **Malasia:** la evaluación de la fuente y su manifiesto (tareas 1.2 y 1.3) recogerán los bloques incluidos, las exclusiones y las preguntas inversas. En F2, G5 e I4, los valores favorables serán los de desacuerdo de la escala, sin recodificar los datos brutos.
- **OSH Pulse:** se usará como contexto separado para España. Sus indicadores no se combinarán con los de Malasia en un mismo cálculo, porque las poblaciones, los cuestionarios y los diseños muestrales son distintos. El diseño de ingesta ya excluye fusionar fuentes.
- **Modelo de Kaptein:** el cliente enmarca los indicadores en el modelo de Kaptein. La correspondencia entre cada bloque o ítem y las dimensiones del modelo se documentará con su referencia bibliográfica antes de presentarla en el panel.

## Verificaciones pendientes

- **Malasia:**
  - Confirmar con el cuestionario qué letras corresponden a los bloques de sistemas formales, sistemas informales, liderazgo y religiosidad.
  - Localizar B8, C4, D5, F2, G5 e I4 en el CSV.
  - Comprobar la escala de respuesta y los valores faltantes.
  - Resolver la diferencia ya detectada: el CSV incluye G1–G5 y el cuestionario muestra una pregunta G6.
  - Confirmar con Ethical Strategists si el bloque G de representación fiel forma parte de los indicadores de cultura ética o queda como variable financiera aparte.
- **OSH Pulse:** cuando llegue el acceso, revisar las condiciones de uso de GESIS, los ítems de presión, acoso y voz, la ponderación y la correspondencia con el resultado publicado para España (49 % en el CSV agregado de presión de tiempo).
- **Kaptein:** acordar con el cliente qué versión del modelo y qué dimensiones se usarán, y con qué referencia.

## Próximos pasos

- **Gabriela:** guardar en la carpeta local `raw/`, fuera del repositorio, el CSV y el cuestionario de Malasia, y los microdatos de OSH Pulse cuando estén disponibles.
- **Proyecto:** evaluar la fuente de Malasia y redactar su manifiesto (tareas 1.2 y 1.3 de `add-survey-ingestion`), y después calcular los primeros indicadores con `cci indicator`.
- **Proyecto:** actualizar el estado de OSH Pulse cuando se reciban los microdatos.

## Resolución posterior

*Nota del 6-12-2026:* las verificaciones pendientes de Malasia y OSH Pulse quedaron resueltas en las evaluaciones aprobadas de `sources/` (incluida la reproducción del 49,05 % de España con pesos). La correspondencia con el modelo de Kaptein sigue pendiente.
