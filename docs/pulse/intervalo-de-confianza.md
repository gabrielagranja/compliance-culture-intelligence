# Intervalo de confianza de las respuestas favorables

**Estado:** revisión del 14-12-2026. El intervalo es **orientativo**: no está validado con datos reales ni se usa como evidencia concluyente. Esta revisión no cambia el cálculo.

## Qué se calcula

- **Una pregunta.** Intervalo de Wilson del 95 % sobre las respuestas válidas (opciones 1 a 4) de esa pregunta.
- **Una dimensión con varias preguntas.** El porcentaje favorable suma las respuestas favorables de todas sus preguntas (método agrupado). Para el intervalo, el tamaño efectivo es el **promedio de respuestas válidas por pregunta**, no la suma (`cci.findings.measures`: `valid / número de preguntas`).
- **Un cambio entre campañas.** Intervalo de Newcombe construido con los dos intervalos de Wilson, y prueba de dos proporciones con corrección de Holm.

## Por qué no se usa la suma de respuestas

Las respuestas de varias preguntas proceden de las mismas personas y no son independientes. Si se tratan como independientes (tamaño = suma de respuestas), el intervalo es demasiado estrecho. Usar el promedio por pregunta equivale a suponer que las respuestas de una misma persona están perfectamente correlacionadas: es el caso más conservador.

## Verificación por simulación (14-12-2026)

Simulación con 4000 réplicas por celda: 200 personas, 2 preguntas por dimensión, favorables con probabilidad 0,60, y correlación entre las respuestas de una misma persona (ρ) variable. Cobertura nominal: 95 %.

| ρ entre preguntas | Suma de respuestas como independientes | Tamaño efectivo del motor |
| --- | --- | --- |
| 0,00 | 95,4 % | 99,4 % |
| 0,20 | 92,8 % | 98,8 % |
| 0,40 | 91,6 % | 98,3 % |
| 0,60 | 87,9 % | 97,9 % |
| 0,80 | 86,4 % | 96,7 % |
| 0,99 | 84,6 % | 95,3 % |

Con el resto de los casos probados (60 y 200 personas, favorables al 50 % y al 70 %, ρ = 0,5) el intervalo del motor cubre entre el 97,2 % y el 97,9 %, y el de la suma de respuestas entre el 88,0 % y el 89,2 %.

**Conclusión.** La elección del motor es adecuada para ese supuesto: nunca cubre menos de lo nominal y es más ancho de lo necesario cuando la correlación es baja. Tratar las respuestas sumadas como independientes sería incorrecto.

## Limitaciones que siguen abiertas

1. **Es una simulación, no un dato real.** No se conoce la correlación real entre preguntas de una misma persona. Los datos actuales son sintéticos y sus preguntas se generan de forma independiente, así que no sirven para estimarla.
2. **Supone una muestra aleatoria.** El intervalo describe la incertidumbre de muestreo. La encuesta es un censo con participación parcial: el sesgo de no respuesta, que puede ser mayor que la incertidumbre de muestreo, no está recogido.
3. **El tamaño efectivo es una aproximación.** Se calcula con el promedio de respuestas válidas por pregunta; si las preguntas de una dimensión tienen muy distinto número de «No lo sé», es aproximado.
4. **El número de respuestas de una dimensión no es el número de personas.** Una dimensión de dos preguntas con 400 respuestas válidas procede de unas 200 personas.
5. **Los umbrales siguen pendientes de ratificar** (fortaleza, oportunidad, cambio relevante, estabilidad). Un resultado «cerca del umbral» depende de ellos.

## Cómo se presenta en la plataforma

- Se llama «intervalo orientativo», nunca «validado».
- No decide por sí solo: se usa para avisar de que un resultado está cerca del umbral y conviene revisarlo con el contexto.
- Lo que se muestra es el aviso, no el intervalo; este queda en «Ver datos y método», con sus limitaciones.

## Decisiones metodológicas pendientes

- Estimar la correlación real entre preguntas cuando haya datos reales y decidir si el tamaño efectivo se mantiene o se calcula de otra forma.
- Decidir si se informa de la no respuesta (participación) junto al intervalo, o si se aplica alguna corrección.
- Ratificar los umbrales con Ethical Strategists (#71, aplazada).
