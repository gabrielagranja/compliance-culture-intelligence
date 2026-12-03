# Tareas

## 1. Definición del cuestionario

- [x] 1.1 Crear `shared/pulse/questionnaire-v2.json` con la introducción, las 8 dimensiones, la escala de frecuencia compartida, las 12 preguntas con sus cuatro opciones de menos a más, «No lo sé», la pregunta abierta y el aviso del canal ético, copiados literalmente de la versión 2 del cliente; verificar con una prueba que hay 12 preguntas en 8 dimensiones y que las preguntas de frecuencia usan las mismas etiquetas.
- [x] 1.2 Implementar en `cci.pulse` la carga y validación de la definición; verificar con pruebas que un número de opciones distinto de cuatro, una dimensión desconocida o un identificador repetido fallan identificando la pregunta.

## 2. Respuestas y registros simulados

- [x] 2.1 Implementar la validación de respuestas con lista de campos permitidos (área, P01–P12 y comentario opcional) y valores 1–4 o `dont_know`; verificar con pruebas que los campos identificativos, las áreas desconocidas y los valores inválidos se rechazan indicando el campo.
- [x] 2.2 Implementar el generador determinista de respuestas simuladas por área, guardadas en `data/pulse_simulated/` con origen `pulse_simulated`; verificar que la misma semilla produce los mismos registros y que un cálculo del Pulse con registros de origen público falla.

## 3. Indicadores

- [x] 3.1 Implementar el indicador por pregunta (fortaleza 3–4 sobre válidas) y «No lo sé» aparte sobre las recibidas; verificar el caso de la spec: 6 fortalezas, 2 oportunidades y 2 «No lo sé» dan 75 % y 20 %.
- [x] 3.2 Implementar el indicador por dimensión con `pooled` por defecto y `mean_of_questions` configurable; verificar el caso de la spec: 66,7 % con `pooled` y 62,5 % con la media.
- [x] 3.3 Implementar la participación por área y de la empresa como dato separado; verificar que 18 respuestas de 24 dan 75 % sin alterar los indicadores.

## 4. Protección y salida

- [x] 4.1 Implementar el mínimo de cinco para áreas, preguntas y comentarios, con supresión complementaria; verificar con pruebas el área de 3 respuestas, el riesgo de deducción por diferencia y la pregunta con menos de cinco respuestas válidas en un área publicable.
- [x] 4.2 Generar la salida JSON del panel con las versiones del cuestionario y la configuración, la empresa y las áreas (estado, indicadores y diferencia con la empresa), sin marcas de tiempo, respuestas individuales ni textos; verificar con una prueba que no contiene campos identificativos ni comentarios.
- [x] 4.3 Añadir el comando `cci pulse` que genera los registros simulados y la salida agregada, y documentarlo en `README.md`; verificar que funciona sin credenciales ni datos reales.

## 5. Integración

- [x] 5.1 Adaptar el frontend para que lea `shared/pulse/questionnaire-v2.json` y la salida agregada, retirando las copias del borrador anterior y sus criterios provisionales; verificar con una prueba que las etiquetas mostradas coinciden con la definición compartida.
- [x] 5.2 Ejecutar la verificación documentada en `README.md` (OpenSpec estricto, pruebas Python y pruebas del frontend); verificar que todo pasa.

## Seguimiento del flujo

- Decidir la retirada del prototipo estático de `frontend/` (`pulse.js`), que conserva el borrador anterior; la aplicación React ya usa la definición compartida.
- Las reglas de «No lo sé» y del indicador por dimensión siguen pendientes de confirmación del cliente; se aplican por configuración.
- Si la prueba previa con 5 o 6 personas cambia algún texto, se crea una nueva versión del JSON con la misma estructura.
- Archivar el cambio cuando se cumplan los requisitos de revisión del proyecto.
