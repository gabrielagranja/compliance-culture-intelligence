import templates from "../../../shared/findings/templates-v1.json";

// The limitations every observation of a kind carries, from the engine's templates: shown here once, and not on
// each observation. The synthetic-data and threshold notes are said elsewhere.
export const generalLimitations: string[] = [...new Set([
  ...templates.common_limitations.filter((l) => !/^Datos sintéticos|^Los umbrales/.test(l)),
  ...Object.values(templates.types).flatMap((t) => t.limitations),
])];

// «Metodología»: how the observations are calculated and what they cannot say. General explanations live here,
// so each observation shows only its own figures (Gabriela, 15-12-2026). Public and without data: it opens in a
// new tab from the workspace without closing the demo session.
export default function Methodology() {
  return (
    <article className="methodology" aria-labelledby="methodology-title">
      <h1 id="methodology-title" tabIndex={-1}>Metodología de las observaciones</h1>
      <p className="page-intro">
        Cómo se calculan los resultados del Pulse y las observaciones que revisa la consultora, y qué límites tienen.
      </p>

      <section aria-labelledby="m-base">
        <h2 id="m-base">Base de respuestas</h2>
        <p>
          Una respuesta válida es la que elige una opción de la escala del 1 al 4. «No lo sé» se recibe, pero no cuenta como
          respuesta válida. El porcentaje de respuestas favorables es la parte de las válidas que elige las opciones 3 o 4.
        </p>
        <p>
          En un bloque de varias preguntas, las respuestas se suman entre preguntas. Esa suma no equivale al número de personas,
          porque una misma persona responde a varias preguntas.
        </p>
      </section>

      <section aria-labelledby="m-interval">
        <h2 id="m-interval">Intervalo orientativo del 95 %</h2>
        <p>
          Indica el margen en el que es razonable situar el valor con el número de respuestas recibido: cuantas menos respuestas,
          más amplio. Se calcula con el método de Wilson para un valor y con el de Newcombe para un cambio entre campañas. En un
          bloque se usa la media de respuestas por pregunta.
        </p>
        <p>
          Es orientativo y no está validado con datos reales. Supone que las respuestas de una misma persona están perfectamente
          correlacionadas, que es el caso más conservador, y no recoge el sesgo por no respuesta. Sirve para ver si un resultado
          está cerca del umbral, no como prueba concluyente.
        </p>
      </section>

      <section aria-labelledby="m-threshold">
        <h2 id="m-threshold">Umbrales y comparaciones</h2>
        <p>
          Una observación se propone cuando un resultado supera un umbral; por ejemplo, una fortaleza con un 70 % o más de
          respuestas favorables. Se compara con el valor sin redondear. Si el intervalo incluye el umbral, la lectura es menos
          firme. Los umbrales son una propuesta de trabajo pendiente de ratificar por Ethical Strategists.
        </p>
        <p>
          Al comparar muchos resultados a la vez, alguno parecería distinto por azar. La corrección de Holm ajusta la
          probabilidad de cada comparación para compensarlo.
        </p>
      </section>

      <section aria-labelledby="m-privacy">
        <h2 id="m-privacy">Privacidad y datos comprobados</h2>
        <p>
          Ningún resultado con menos de 5 respuestas válidas se muestra ni se usa como evidencia. Antes de proponer una
          observación se comprueba que cada dato citado existe entre los resultados publicados de la empresa, con ese mínimo, y
          que la redacción no atribuye causas. La comprobación no confirma la conclusión ni sus causas.
        </p>
      </section>

      <section aria-labelledby="m-limits">
        <h2 id="m-limits">Límites de la lectura</h2>
        <ul>
          {generalLimitations.map((l) => <li key={l}>{l}</li>)}
          <li>
            La evolución solo compara campañas con la misma versión del cuestionario. Una pregunta oficial modificada o quitada en
            una campaña queda fuera de los indicadores, con su dimensión, y de la comparación.
          </li>
        </ul>
      </section>
    </article>
  );
}
