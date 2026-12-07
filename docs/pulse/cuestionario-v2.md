# Cuestionario Pulse · versión 2

**Fuente:** Ethical Strategists, 3 de diciembre de 2026. También en la página de Notion «Información para Gabriela».  
**Estado:** pendiente de la prueba previa con 5 o 6 personas y de confirmar las reglas 4 y 5. Si cambia algún texto, se mantiene la estructura: 12 preguntas, 8 dimensiones y cuatro opciones más «No lo sé».

Copia literal del texto entregado por el cliente. La definición que usa el código se genera a partir de este documento (tarea 1.1 de `add-pulse-indicators`).

## 1. Introducción para quien responde

> Esta encuesta es anónima y dura unos 3 minutos. No hay respuestas buenas ni malas: nos interesa cómo lo vives tú en tu día a día. Todas las respuestas, incluido 'No lo sé', nos ayudan a mejorar.

## 2. Preguntas y opciones de respuesta

Cada pregunta tiene cuatro opciones, ordenadas de menos a más (valores internos 1 a 4), y además «No lo sé», separado visualmente. No se usa el formato de acuerdo y desacuerdo para evitar el sesgo de aquiescencia.

**Escala de frecuencia (F):** Nunca o casi nunca / A veces / A menudo / Siempre o casi siempre

| Código | Dimensión | Pregunta | Opciones (1 → 4) |
| --- | --- | --- | --- |
| P01 | Claridad | Ante una situación dudosa en el trabajo (por ejemplo, un regalo o un conflicto de interés), ¿cómo de claro tienes cómo actuar? | Nada claro / Algo claro / Bastante claro / Muy claro |
| P02 | Congruencia de la dirección | ¿En qué medida ves reflejados en las decisiones de la dirección los valores que comunica la empresa? | Muy poco / En parte / En buena medida / Plenamente |
| P03 | Congruencia del mando directo | ¿Con qué frecuencia tu responsable directo actúa como pide actuar a los demás? | Escala F |
| P04 | Congruencia del mando directo | Cuando hay mucha presión por resultados, ¿con qué frecuencia tu responsable sigue respetando las normas? | Escala F |
| P05 | Viabilidad | ¿Con qué frecuencia puedes alcanzar tus objetivos siguiendo las normas y los procedimientos? | Escala F |
| P06 | Viabilidad | ¿Cómo valoras el tiempo y los medios de los que dispones para hacer bien tu trabajo? | Insuficientes / Justos / Suficientes / Más que suficientes |
| P07 | Apoyo | Si dudas sobre qué es lo correcto, ¿cómo de fácil te resulta saber a quién preguntar? | Nada fácil / Algo fácil / Bastante fácil / Muy fácil |
| P08 | Transparencia | Si alguien de tu entorno actuara de forma incorrecta, ¿qué probabilidad crees que hay de que se llegara a saber? | Muy baja / Baja / Alta / Muy alta |
| P09 | Capacidad de discusión | ¿Con qué frecuencia se habla abiertamente en tu equipo de errores y dilemas? | Escala F |
| P10 | Capacidad de discusión | Si tuvieras una preocupación sobre cómo se hacen las cosas, ¿cómo de cómodo/a te sentirías planteándola? | Nada cómodo/a / Algo cómodo/a / Bastante cómodo/a / Muy cómodo/a |
| P11 | Sancionabilidad | Cuando alguien actúa de forma poco ética, ¿con qué frecuencia hay consecuencias, sea cual sea su puesto? | Escala F |
| P12 | Sancionabilidad | ¿Con qué frecuencia se reconoce a quien hace lo correcto, aunque le cueste? | Escala F |

**Pregunta abierta (opcional):** ¿Qué te ayudaría a hacer lo correcto con más facilidad en tu día a día?

**Aviso junto a la pregunta:** «Si quieres comunicar una posible irregularidad, utiliza el canal ético. Esta encuesta no es un canal de denuncias.»

## 3. Reglas de cálculo

1. **Codificación:** cada opción vale de 1 a 4, de izquierda a derecha. «No lo sé» no tiene valor numérico.
2. **Fortaleza y oportunidad de mejora:** las opciones 3 y 4 son «fortaleza» (equivale al «favorable» del código); las opciones 1 y 2 son «oportunidad de mejora».
3. **Indicador por pregunta:** respuestas de fortaleza / respuestas válidas × 100. Son respuestas válidas las de valor 1 a 4, sin contar «No lo sé».
4. **«No lo sé»:** se muestra aparte, como porcentaje sobre el total de respuestas recibidas a esa pregunta. *Pendiente de confirmación final del cliente.*
5. **Indicador por dimensión:** porcentaje de fortaleza sobre todas las respuestas válidas de las preguntas de esa dimensión. *Pendiente de confirmación final del cliente.*
6. **Participación:** respuestas recibidas / plantilla del área × 100, como dato separado del indicador.
7. **Mínimo de 5:** con menos de 5 respuestas no se muestra el resultado; se agrupa o se oculta. Se aplica también a los cruces (área × otra variable) y a la pregunta abierta.
8. **Presentación en el panel:**
   - Cada área se compara con la media de la empresa, sin rankings de personas.
   - Lenguaje de «fortalezas» y «oportunidades de mejora», nunca de «riesgo».
   - Sin objetivos numéricos sobre los indicadores.
   - Un bloque «Lo que hemos escuchado / Lo que vamos a hacer» para cerrar el ciclo con la plantilla.

## 4. Reglas de diseño

- **Anonimato real:** el Pulse no va ligado a ningún token ni identificador personal. No se guardan correo, nombre ni dirección IP con las respuestas.
- El área es el único dato de contexto.
  > *Nota del 6-12-2026:* requisito en evolución. Ethical Strategists confirma la necesidad de segmentar también por otras variables demográficas. El conjunto exacto está pendiente de ratificación y solo se usan variables propuestas en datos sintéticos ([requisitos del MVP](../product/requisitos-mvp.md), REQ-06).
- Las opciones se muestran siempre de menos a más, con las mismas etiquetas en todas las preguntas de frecuencia.
- Antes de cualquier uso real se hará una prueba previa con 5 o 6 personas. Si cambia algún texto, se mantiene la estructura (12 preguntas, 8 dimensiones, cuatro opciones más «No lo sé»).
