import { useState } from "react";
import groups from "./results-demo.json";
const pct = (n: number) =>
  n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " %";
export default function Results() {
  const [id, select] = useState("all");
  const group = groups.find((g) => g.id === id);
  const report = group?.report;
  return (
    <section>
      <h2>Indicadores de cultura ética</h2>
      <p>
        Fuente: Pulse de demostración · Plantilla ficticia · Sin periodo real.
        Las respuestas introducidas en esta sesión no alimentan el panel.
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
      {!report ? (
        <p role="status">No hay resultados disponibles para esta selección.</p>
      ) : report.status === "protected" ? (
        <p role="status">
          Grupo protegido. Se ocultan grupos con menos de cinco respuestas y
          grupos adicionales para evitar deducciones por diferencia.
        </p>
      ) : (
        <>
          <h3>{group.label}</h3>
          <p>
            Participación: {report.responses} de {report.invited} personas
            invitadas ({pct(report.participation!)}).
          </p>
          <p>
            El favorable de una dimensión es la media de los porcentajes de sus
            preguntas. Las opciones 4 y 5 son favorables; «No lo sé» se muestra
            por separado. Criterios provisionales.
          </p>
          {report.dimensions?.map((d, i) => (
            <details key={d.label}>
              <summary>
                {d.label}:{" "}
                {typeof d.favorable === "number"
                  ? pct(d.favorable)
                  : "Base insuficiente"}
                {id !== "all" &&
                  " · Empresa: " +
                    pct(groups[0].report.dimensions![i].favorable)}
              </summary>
              {d.items.map((q) => (
                <p key={q.id}>
                  <strong>{q.id}</strong>: {q.favorable} favorables de {q.valid}{" "}
                  respuestas válidas. «No lo sé»: {q.unknown} de{" "}
                  {q.valid + q.unknown} respuestas.
                </p>
              ))}
            </details>
          ))}
        </>
      )}
    </section>
  );
}
