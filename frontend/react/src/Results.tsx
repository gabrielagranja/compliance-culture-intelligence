import { useState } from "react";
import {
  aggregated,
  dimensionLabel,
  questionText,
  type GroupResult,
} from "./pulseData";

const pct = (n: number) =>
  n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " %";
const points = (n: number) =>
  (n > 0 ? "+" : "") +
  n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) +
  " p.p.";

const protectedReason: Record<string, string> = {
  grupo_pequeno:
    "Grupo protegido: tiene menos de cinco respuestas, así que no se muestra ningún resultado.",
  supresion_complementaria:
    "Grupo protegido para evitar que otro grupo pequeño pueda deducirse por diferencia con el total.",
  sin_respuestas: "Este grupo no tiene respuestas.",
};

const groups: GroupResult[] = [
  { id: "all", label: "Toda la empresa", ...aggregated.company },
  ...aggregated.areas,
];

export default function Results() {
  const [id, select] = useState("all");
  const group = groups.find((g) => g.id === id);
  const isArea = id !== "all";
  return (
    <section>
      <h2>Indicadores de cultura ética</h2>
      <p>
        Fuente: Pulse {aggregated.questionnaire_version} con respuestas
        simuladas · Áreas y plantilla ficticias · Sin periodo real. Las
        respuestas introducidas en esta sesión no alimentan el panel.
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
      ) : group.status === "protected" ? (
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
          {group.dimensions?.map((d) => (
            <details key={d.id}>
              <summary>
                {dimensionLabel(d.id)}:{" "}
                {d.status === "published" && typeof d.strength_percent === "number"
                  ? `fortaleza ${pct(d.strength_percent)} · oportunidad de mejora ${pct(d.improvement_percent!)}`
                  : "Base insuficiente"}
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
                      : "Base insuficiente: menos de cinco respuestas válidas."}
                  </p>
                ))}
            </details>
          ))}
          <p>
            Comentarios abiertos recibidos: {group.comments ?? 0}. Su texto no
            se publica en el panel.
          </p>
        </>
      )}
    </section>
  );
}
