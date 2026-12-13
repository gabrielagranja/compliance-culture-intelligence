import { useState } from "react";
import {
  aggregated,
  dimensionLabel,
  questionText,
  unavailable,
  type AggregatedResults,
  type DimensionResult,
  type GroupResult,
} from "./pulseData";
import { clientQuestions, modelFactorsForPulseDimension, questionForPulseDimension } from "./clientQuestions";

const pct = (n: number) =>
  n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " %";
const points = (n: number) =>
  (n > 0 ? "+" : "") +
  n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) +
  " p.p.";

const protectedReasons = (minimum: number): Record<string, string> => ({
  grupo_pequeno: `Grupo protegido: tiene menos de ${minimum} respuestas, así que no se muestra ningún resultado.`,
  supresion_complementaria:
    "Grupo protegido para evitar que otro grupo pequeño pueda deducirse por diferencia con el total.",
  sin_respuestas: "Este grupo no tiene respuestas.",
});

const published = (d: DimensionResult) => d.status === "published" && typeof d.strength_percent === "number";

function QuestionSummary({ group, isArea }: { group: GroupResult; isArea: boolean }) {
  return (
    <div className="question-results">
      <h3>Las tres preguntas</h3>
      <div className="question-cards">
        {clientQuestions.map((q) => (
          <article key={q.id} className="question-card">
            <p className="question-number">Pregunta {q.number}</p>
            <h4>{q.title}</h4>
            <ul className="dimension-list">
              {q.pulse_dimensions.map((id) => {
                const d = group.dimensions?.find((x) => x.id === id);
                return (
                  <li key={id}>
                    <span>{dimensionLabel(id)}</span>
                    {d && published(d) ? (
                      <>
                        <span className="bar" aria-hidden="true">
                          <span style={{ width: `${d.strength_percent}%` }} />
                        </span>
                        <span>
                          Fortaleza {pct(d.strength_percent!)}
                          {isArea && typeof d.difference_points === "number" && ` · ${points(d.difference_points)} frente a la empresa`}
                        </span>
                      </>
                    ) : (
                      <span>Base insuficiente</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}

function Priorities({ group }: { group: GroupResult }) {
  const ranked = (group.dimensions ?? [])
    .filter((d) => published(d) && typeof d.improvement_percent === "number")
    .sort((a, b) => b.improvement_percent! - a.improvement_percent!)
    .slice(0, 3);
  if (!ranked.length) return null;
  return (
    <div className="priorities">
      <h3>Para revisar primero</h3>
      <p>
        Las tres dimensiones con mayor oportunidad de mejora. Cuando sus preguntas miden una condición que el modelo
        asocia a la exposición al acoso, se indica: son señales para la revisión profesional, no conclusiones.
      </p>
      <ol>
        {ranked.map((d) => {
          const question = questionForPulseDimension(d.id);
          const links = modelFactorsForPulseDimension(d.id);
          return (
            <li key={d.id}>
              <strong>{dimensionLabel(d.id)}</strong>: oportunidad de mejora {pct(d.improvement_percent!)}
              {question && ` · Pregunta ${question.number} del cliente`}
              {links.map((link) => (
                <p key={link.factor} className="model-link">
                  Respaldado por el modelo: «{link.factor}» se asocia al acoso ({link.pulse_questions.join(", ")}:{" "}
                  {link.reading.charAt(0).toLowerCase() + link.reading.slice(1, -1)}).
                </p>
              ))}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

type ResultsProps = {
  /** Aggregated, protected output computed by the backend. Defaults to the static demo export. */
  data?: AggregatedResults;
  title?: string;
  source?: string;
};

export default function Results({
  data = aggregated,
  title = "Resultados de la empresa de demostración",
  source,
}: ResultsProps) {
  const [id, select] = useState("all");
  const minimum = data.privacy.minimum_publication;
  const protectedReason = protectedReasons(minimum);
  const groups: GroupResult[] = [{ id: "all", label: "Toda la empresa", ...data.company }, ...data.areas];
  const group = groups.find((g) => g.id === id);
  const isArea = id !== "all";
  return (
    <section>
      <h2>{title}</h2>
      <p>
        {source ??
          `Fuente: Pulse ${data.questionnaire_version} con respuestas simuladas · Áreas y plantilla ficticias · Sin periodo real. Las respuestas introducidas en esta sesión no alimentan el panel.`}
      </p>
      <label htmlFor="results-area">Población del indicador</label>
      <select
        id="results-area"
        value={id}
        onChange={(e) => select(e.target.value)}
      >
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.label}
          </option>
        ))}
        <option value="empty">Ejemplo sin resultados</option>
      </select>
      {!group ? (
        <p role="status">No hay resultados disponibles para esta selección.</p>
      ) : null}
      {group && data.alerts.some((a) => a.area === group.id) && (
        <p className="privacy-alert">
          Aviso para el consultor: esta área tiene menos de {data.privacy.small_area_alert} personas en
          plantilla. Valora agruparla con otra. El aviso no cambia qué resultados se publican.
        </p>
      )}
      {!group ? null : group.status === "protected" ? (
        <p role="status">
          {protectedReason[group.reason ?? "grupo_pequeno"]}
        </p>
      ) : (
        <>
          <h3>{group.label}</h3>
          <p>
            Participación: {group.responses} de {group.headcount} personas de la
            plantilla ({pct(group.participation_percent!)}). Es un dato aparte:
            no modifica ningún indicador.
          </p>
          <p>
            <strong>Fortaleza</strong>: opciones 3 y 4 sobre las respuestas
            válidas. <strong>Oportunidad de mejora</strong>: opciones 1 y 2.
            «No lo sé» se muestra aparte, sobre las respuestas recibidas. La
            dimensión agrupa todas las respuestas válidas de sus preguntas.
            Estos dos criterios están pendientes de confirmación del cliente.
            {isArea && " Cada área se compara con la empresa, sin rankings."}
          </p>
          <QuestionSummary group={group} isArea={isArea} />
          <Priorities group={group} />
          <h3>Detalle por dimensión y pregunta</h3>
          {group.dimensions?.map((d) => (
            <details key={d.id}>
              <summary>
                {dimensionLabel(d.id)}:{" "}
                {d.status === "published" && typeof d.strength_percent === "number"
                  ? `fortaleza ${pct(d.strength_percent)} · oportunidad de mejora ${pct(d.improvement_percent!)}`
                  : unavailable(d, "dimension")}
                {isArea &&
                  typeof d.difference_points === "number" &&
                  ` · Empresa: ${pct(d.company_strength_percent!)} (${points(d.difference_points)})`}
              </summary>
              {group.questions
                ?.filter((q) => q.dimension === d.id)
                .map((q) => (
                  <p key={q.id}>
                    <strong>{q.id}</strong> · {questionText(q.id)}
                    <br />
                    {q.status === "published"
                      ? `Fortaleza ${pct(q.strength_percent!)} de ${q.valid} respuestas válidas` +
                        (typeof q.dont_know_percent === "number"
                          ? ` · «No lo sé»: ${pct(q.dont_know_percent)} de las recibidas`
                          : "")
                      : q.status === "excluded"
                        ? `${unavailable(q, "question")}: fuera de los indicadores.`
                      : q.status === "protected"
                        ? "Oculto para evitar que otro valor pequeño se deduzca por diferencia."
                        : `Base insuficiente: menos de ${minimum} respuestas válidas.`}
                  </p>
                ))}
            </details>
          ))}
          <p>
            {typeof group.comments === "number"
              ? `Comentarios abiertos recibidos: ${group.comments}.`
              : "El número de comentarios abiertos no se muestra para proteger el anonimato."}{" "}
            Su texto no se publica en el panel.
          </p>
        </>
      )}
    </section>
  );
}
