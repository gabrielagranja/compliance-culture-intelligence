import DotPrompt from "./DotPrompt";
import EditorialPhoto from "./EditorialPhoto";
import { clientQuestions, definitionStatus } from "./clientQuestions";
import { model, panel } from "./panelData";
import { aggregated, dimensionLabel, questionnaire } from "./pulseData";

const publicLabel = (id: string) => panel.indicators.find((i) => i.dimension.id === id)?.dimension.label ?? id;
const dec = (n: number) => n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const steps = [
  {
    title: "La plantilla responde el Pulse",
    text: `Doce preguntas en ocho dimensiones del modelo de Kaptein, cuatro opciones y «${questionnaire.dontKnowLabel}». Anónimo y sin texto obligatorio.`,
    link: "#pulse",
    action: "Probar el Pulse",
  },
  {
    title: "Resultados agregados y protegidos",
    text: `Por empresa y por área, con un mínimo de ${aggregated.privacy.minimum_publication} respuestas y supresión complementaria para que nadie pueda ser identificado.`,
    link: "#resultados",
    action: "Ver resultados",
  },
  {
    title: "Referencias y evidencia",
    text: "Encuestas públicas de España, la UE-27 y pymes de Malasia, y un modelo que indica qué condiciones de trabajo se asocian al acoso.",
    link: "#fuentes",
    action: "Ver referencias y modelo",
  },
  {
    title: "Consulta de políticas con citas",
    text: "Un asistente que responde citando literalmente la política aplicable, se abstiene si no hay evidencia y remite las denuncias al canal.",
    link: "#asistente",
    action: "Probar el asistente",
  },
];

// Every capability marked «En la demo» names the view where it can be checked (ClientQuestions.test.tsx).
export const offers: { title: string; text: string; status: "En la demo" | "En el piloto"; evidence?: string }[] = [
  {
    title: "Priorizar con evidencia",
    text: `El modelo, entrenado con ${model.metrics.n.toLocaleString("es-ES")} casos de prueba de asalariados europeos (PR-AUC ${dec(model.metrics.pr_auc)} frente a ${dec(model.metrics.baseline_pr_auc)} sin modelo), indica qué condiciones se asocian al acoso. Las dimensiones del Pulse que las miden pasan al principio de la lista de revisión.`,
    status: "En la demo",
    evidence: "#resultados",
  },
  {
    title: "Comparar con referencias externas",
    text: "Cada dimensión se lee junto a lo que declara la población ocupada española y europea, como orientación y no como comparación directa.",
    status: "En la demo",
    evidence: "#fuentes",
  },
  {
    title: "Detectar la brecha entre dirección y equipos",
    text: "En las pymes de Malasia, los propietarios-gerentes valoran la cultura ética entre 7 y 14 puntos mejor que los contables. El Pulse permite comprobar si esa brecha existe entre niveles de la empresa.",
    status: "En el piloto",
  },
  {
    title: "Controlar la calidad de la encuesta",
    text: "En la demo, fiabilidad de cada escala, respuestas en línea recta y sesgo de aquiescencia se calculan sobre la encuesta pública de Malasia, donde apareció ese sesgo. El Pulse lo reduce preguntando por frecuencias y situaciones concretas; el mismo control sobre sus respuestas llega con el piloto.",
    status: "En la demo",
    evidence: "#fuentes",
  },
  {
    title: "Garantizar el anonimato",
    text: "La protección de grupos pequeños se aplica en el cálculo, antes de que los datos lleguen al navegador. Sin respuestas individuales ni comentarios publicados.",
    status: "En la demo",
    evidence: "#resultados",
  },
  {
    title: "Trazabilidad de cada cifra",
    text: "Cada indicador público enlaza la ficha de su fuente con sus limitaciones, y el modelo identifica la ejecución de la que salen sus métricas.",
    status: "En la demo",
    evidence: "#fuentes",
  },
];

export default function Home() {
  return (
    <div className="home">
      <div className="hero">
      <section className="overview">
        <p className="eyebrow">De la escucha a la acción</p>
        <h2>Saber dónde mirar primero.</h2>
        <p className="lead">
          Compliance Culture Intelligence escucha a la plantilla con una encuesta breve y anónima, protege sus
          respuestas y las convierte en señales agregadas. Las contrasta con referencias públicas y con un modelo de
          factores asociados para que el profesional de Compliance decida qué revisar primero. No juzga a personas
          ni emite conclusiones de incumplimiento.
        </p>
        <a className="button" href="#pulse">
          Probar el Pulse
        </a>
        <a className="secondary-link" href="#resultados">
          Ver los resultados de la demo →
        </a>
      </section>
      <EditorialPhoto slot="inicio" />
      </div>

      <DotPrompt pose="original" title="Observa, pregunta, contrasta, actúa.">
        <p>
          ¿Qué estaríamos incentivando si aceptamos una excepción «solo esta vez»? El Pulse no busca respuestas
          correctas: ayuda a ver dónde los valores declarados y las decisiones diarias se encuentran, y dónde no.
        </p>
      </DotPrompt>

      <section aria-labelledby="questions-heading">
        <p className="eyebrow">Lo que necesita Ethical Strategists</p>
        <h2 id="questions-heading">Tres preguntas, una respuesta para cada una</h2>
        <div className="question-cards">
          {clientQuestions.map((q) => (
            <article key={q.id} className="question-card">
              <p className="question-number">Pregunta {q.number}</p>
              <h3>{q.title}</h3>
              <p>{q.meaning}</p>
              <p className="card-label">En la demo</p>
              <ul>
                <li>
                  <strong>Pulse</strong>: {q.pulse_dimensions.map(dimensionLabel).join(", ")}.
                </li>
                <li>
                  <strong>Referencias públicas</strong>: {q.public_dimensions.map(publicLabel).join("; ")}.
                </li>
                {q.uses_model && (
                  <li>
                    <strong>Modelo</strong>: condiciones de trabajo asociadas al acoso, para priorizar.
                  </li>
                )}
              </ul>
              <p className="card-label">Llega con el piloto</p>
              <p>{q.gap}</p>
            </article>
          ))}
        </div>
        <p className="fine-print">{definitionStatus}.</p>
      </section>

      <section aria-labelledby="how-heading">
        <p className="eyebrow">Cómo funciona</p>
        <h2 id="how-heading">Cuatro pasos</h2>
        <ol className="steps">
          {steps.map((s) => (
            <li key={s.title}>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
              <a href={s.link}>{s.action} →</a>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="offer-heading">
        <p className="eyebrow">Además de lo que se pidió</p>
        <h2 id="offer-heading">Qué más aporta lo desarrollado</h2>
        <ul className="offers">
          {offers.map((o) => (
            <li key={o.title}>
              <span className={o.status === "En la demo" ? "tag" : "tag tag-pilot"}>{o.status}</span>
              <h3>{o.title}</h3>
              <p>{o.text}</p>
              {o.evidence && <a href={o.evidence}>Comprobarlo en la demo →</a>}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="scope-heading" className="scope">
        <h2 id="scope-heading">Qué es demostración y qué llega con el piloto</h2>
        <div className="two-columns">
          <div>
            <h3>Hoy, en esta demostración</h3>
            <ul>
              <li>Respuestas del Pulse simuladas para una empresa y unas áreas ficticias.</li>
              <li>Indicadores reales de encuestas públicas, que describen poblaciones y no a una empresa.</li>
              <li>Modelo entrenado y evaluado con datos públicos.</li>
              <li>Políticas ficticias para el asistente documental.</li>
            </ul>
          </div>
          <div>
            <h3>Con el piloto en una empresa</h3>
            <ul>
              <li>Respuestas reales con información a los participantes y garantías de anonimato.</li>
              <li>Preguntas sobre el canal ético y la confianza en Compliance.</li>
              <li>Políticas reales de la empresa en el asistente.</li>
              <li>Acceso por perfiles y entrega de informes revisados por la consultoría.</li>
            </ul>
          </div>
        </div>
        <p>La demostración no envía ni conserva tus respuestas al finalizar o recargar.</p>
      </section>
    </div>
  );
}
