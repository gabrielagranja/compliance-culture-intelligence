# Propuesta

## Por qué

El prototipo necesita una fuente pública de encuestas que sea trazable y suficientemente fiable para calcular el primer indicador agregado de cultura de cumplimiento. En un MVP académico de tres semanas y desarrollado por una sola persona, evaluar explícitamente la relevancia, el acceso, la licencia, el diccionario de variables y la calidad permite evitar una selección no reproducible y hace visibles las limitaciones del dato antes de incorporarlo al dashboard.

## Qué cambia

- Introducir un flujo documentado para evaluar y seleccionar, de forma condicionada, un dataset público de encuestas.
- Cargar y validar el dataset seleccionado mediante un contrato mínimo de columnas obligatorias, tipos y valores permitidos.
- Registrar la fuente, la licencia, las variables utilizadas y todas las transformaciones aplicadas.
- Definir fallos claros cuando falten columnas obligatorias o existan valores inválidos, sin producir indicadores silenciosamente incorrectos.
- Definir el primer indicador agregado del dashboard a partir de respuestas válidas y documentar su denominador.
- Cuando no exista un denominador válido, mostrar el número de respuestas válidas e indicar que la tasa de participación no se puede calcular.
- Mantener los registros simulados de Pulse separados y fuera del cálculo de los indicadores derivados del dataset público.
- Dejar la implementación, la selección final del dataset y cualquier publicación del dashboard para una fase posterior de revisión.

## Capacidades

### Capacidades nuevas

- `public-survey-ingestion`: evaluación, selección condicionada, carga, validación, trazabilidad y preparación de indicadores agregados a partir de un dataset público de encuestas.

### Capacidades modificadas

- Ninguna.

## Impacto

El cambio afectará a la futura capa de datos del prototipo, al contrato de entrada del dataset, al cálculo del primer indicador del dashboard y a la documentación de procedencia. Podrá requerir una dependencia de lectura de datos tabulares y validación de esquemas, pero no se fija una librería en esta fase. La separación entre datos públicos y registros simulados de Pulse deberá conservarse en el modelo de datos y en las consultas de agregación. No se modifican todavía el código de aplicación, las APIs, los datos existentes ni la interfaz del dashboard.
