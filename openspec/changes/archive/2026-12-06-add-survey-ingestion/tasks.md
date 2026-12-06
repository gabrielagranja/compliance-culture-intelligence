# Tareas

## 1. Evaluación de la fuente y contrato de datos

- [x] 1.1 Crear el registro de evaluación de candidatos con los criterios de relevancia, acceso, licencia, diccionario de variables y calidad, incluyendo evidencias y estado `candidate`/`approved`/`rejected`; verificar que una evaluación incompleta no permite aprobar la fuente.
- [x] 1.2 Revisar al menos un dataset público candidato y decidir su estado únicamente después de comprobar los cinco criterios; verificar que la decisión queda documentada y que un candidato sin evidencia no se utiliza para indicadores.
- [x] 1.3 Definir el manifiesto de la fuente aprobada con referencia de acceso, licencia, fecha o versión, columnas obligatorias, variables usadas, reglas de validez, mapeo de respuestas favorables y transformaciones; verificar que cada variable del indicador apunta a una columna de entrada.

## 2. Ingesta, separación de orígenes y validación

- [x] 2.1 Crear la estructura de almacenamiento para evaluación, copia bruta, datos públicos validados, resultados agregados y registros simulados de Pulse, con un identificador de origen obligatorio; verificar que las rutas o tablas públicas y de Pulse no se solapan.
- [x] 2.2 Implementar la carga reproducible que conserve una copia bruta inmutable y el manifiesto asociado, y que produzca conteos de filas recibidas; verificar que dos ejecuciones con la misma entrada conservan la misma referencia de fuente y resultado de carga.
- [x] 2.3 Implementar la validación de columnas obligatorias y tipos, rangos o conjuntos permitidos; verificar con pruebas que las columnas ausentes generan un error bloqueante identificable y que no se genera ningún indicador.
- [x] 2.4 Implementar el tratamiento de valores inválidos según reglas documentadas, con conteos y localización de errores; verificar que los valores sin regla de corrección bloquean el cálculo y que los registros excluidos no se cuentan como respuestas válidas.
- [x] 2.5 Documentar el comando o notebook de ingesta, el contrato y el formato del resultado de validación; verificar que una persona puede repetir la carga local siguiendo la documentación.

## 3. Transformación e indicadores

- [x] 3.1 Implementar la transformación reproducible desde bruto a validado y registrar sus pasos en el manifiesto; verificar que el conjunto validado contiene solo observaciones que pasan el contrato.
  - *Corrección de cierre (6-12-2026):* los pasos se registran en `transformation.json` de cada versión validada (`src/cci/transform.py`), no en el manifiesto.
- [x] 3.2 Implementar el primer indicador como porcentaje de respuestas favorables sobre respuestas válidas para el ítem seleccionado; verificar la fórmula, el conteo de respuestas válidas y el denominador en un caso controlado.
- [x] 3.3 Implementar la lógica de denominador de participación como campo independiente; verificar que, cuando no existe un denominador válido, se muestra el número de respuestas válidas y el mensaje de que la tasa de participación no se puede calcular.
- [x] 3.4 Añadir una comprobación de origen a la agregación pública; verificar que los registros simulados de Pulse quedan excluidos y que una mezcla no declarada falla de forma visible.
- [x] 3.5 Documentar en la salida del indicador la fuente, variables, transformaciones, versión de datos, respuestas válidas y limitaciones; verificar que el resumen permite reconstruir qué datos produjeron el valor mostrado.

## 4. Integración y revisión del MVP

- [x] 4.1 Conectar el resumen validado del indicador con la primera vista o contrato de salida del dashboard; verificar los estados de indicador disponible, dataset no aprobado, validación fallida y tasa de participación no calculable.
- [x] 4.2 Ejecutar una prueba de aceptación de extremo a extremo desde el manifiesto y dataset público hasta el resultado agregado; verificar los escenarios de la especificación, incluida la separación de Pulse.
- [x] 4.3 Ejecutar la validación de OpenSpec y la suite de pruebas del flujo; verificar que los artefactos de datos, metadatos, documentación y resultados quedan consistentes antes de solicitar revisión.

## Seguimiento del flujo

- Tras la revisión del plan, aplicar las tareas solo con una solicitud explícita de implementación.
- Fuentes seleccionadas tras evaluar los cinco criterios: Malasia (base de indicadores) y OSH Pulse 2025 (contexto español y modelo), ambas aprobadas en `sources/<fuente>/evaluation.yaml`.
- Verificación del 4 de diciembre de 2026: OpenSpec estricto, 243 pruebas de Python (incluida la aceptación de extremo a extremo de `tests/test_acceptance.py`) y 14 del frontend. La secuencia documentada en el README, ejecutada desde una carpeta de datos vacía, reproduce `shared/panel/` sin diferencias.
- Cambio listo para archivar tras la revisión de la PR.
