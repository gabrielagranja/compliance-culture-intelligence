// Corporate portal (add-consultancy-mvp 5.1): read-only, built only from the snapshots
// that the approver published. This view never asks for live results.
import { useState } from "react";
import AnalysisHeader from "./AnalysisHeader";
import { campaignName } from "./workspaceContext";
import {
  ApiError,
  apiDownload,
  reportFile,
  reportPath,
  type PortalAction,
  type PortalContent,
  type PortalInsight,
  type PortalResults,
} from "./consultancyApi";

const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : `${value.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %`;
const points = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "—"
    : `${value > 0 ? "+" : ""}${value.toLocaleString("es-ES", { maximumFractionDigits: 1 })} p.p.`;

const statusLabels: Record<string, string> = {
  pendiente: "Pendiente",
  en_curso: "En curso",
  bloqueada: "Bloqueada",
  completada: "Completada",
  cancelada: "Cancelada",
};

function ResultsBlock({ results }: { results: PortalResults }) {
  const company = results.company;
  const evolution = results.evolution;
  return (
    <article className="portal-block">
      <h4>Resultados de la campaña de {results.campaign.label.toLowerCase()}</h4>
      {company.status !== "published" ? (
        <p role="status">Los resultados de la empresa no se publican por protección del anonimato.</p>
      ) : (
        <>
          <p>
            {company.responses} respuestas · participación {percent(company.participation_percent)}
          </p>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabla (desplazable en horizontal)"><table>
            <caption>Fortaleza por dimensión seleccionada</caption>
            <thead>
              <tr>
                <th scope="col">Dimensión</th>
                <th scope="col">Fortaleza</th>
                <th scope="col">Oportunidad de mejora</th>
              </tr>
            </thead>
            <tbody>
              {company.dimensions?.map((d) => (
                <tr key={d.id}>
                  <th scope="row">{d.label}</th>
                  <td>{d.status === "published" ? percent(d.strength_percent) : "Protegido"}</td>
                  <td>{d.status === "published" ? percent(d.improvement_percent) : "Protegido"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}
      {evolution && evolution.company.status === "published" && evolution.company.dimensions && (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabla (desplazable en horizontal)"><table>
          <caption>Evolución de la fortaleza entre campañas</caption>
          <thead>
            <tr>
              <th scope="col">Dimensión</th>
              {evolution.campaigns.map((c) => (
                <th scope="col" key={c.id}>
                  {c.label}
                </th>
              ))}
              <th scope="col">Cambio total</th>
            </tr>
          </thead>
          <tbody>
            {results.dimensions.map((d) => {
              const series = evolution.company.dimensions?.[d.id];
              return (
                <tr key={d.id}>
                  <th scope="row">{d.label}</th>
                  {evolution.campaigns.map((c, i) => (
                    <td key={c.id}>{percent(series?.values[i])}</td>
                  ))}
                  <td>{points(series?.total_change_points)}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      )}
      {results.areas && (
        <p className="source">
          {results.areas.filter((a) => a.status !== "published").length} áreas no se muestran por protección del
          anonimato.
        </p>
      )}
      <p className="source">{results.synthetic_notice}</p>
    </article>
  );
}

function ActionList({ actions }: { actions: PortalAction[] }) {
  if (!actions.length) return <p>Sin plan de acción publicado para esta recomendación.</p>;
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabla (desplazable en horizontal)"><table>
      <caption>Plan de acción</caption>
      <thead>
        <tr>
          <th scope="col">Acción</th>
          <th scope="col">Responsable</th>
          <th scope="col">Prioridad</th>
          <th scope="col">Plazo</th>
          <th scope="col">Estado</th>
        </tr>
      </thead>
      <tbody>
        {actions.map((a) => (
          <tr key={a.action_id}>
            <th scope="row">{a.title}</th>
            <td>{a.owner}</td>
            <td>{a.priority}</td>
            <td>{new Date(`${a.due_date}T00:00:00`).toLocaleDateString("es-ES")}</td>
            <td>{statusLabels[a.status] ?? a.status}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

function InsightBlock({ insight, actions }: { insight: PortalInsight; actions: PortalAction[] }) {
  return (
    <article className="portal-block">
      <h4>{insight.title}</h4>
      <p>{insight.observation}</p>
      {insight.hypotheses.length > 0 && (
        <>
          <h5>Hipótesis para contrastar (no son conclusiones)</h5>
          <ul>
            {insight.hypotheses.map((h) => (
              <li key={h.text}>{h.text}</li>
            ))}
          </ul>
        </>
      )}
      <h5>Limitaciones</h5>
      <ul>
        {insight.limitations.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {insight.recommendations.map((r) => (
        <section key={r} aria-label={`Recomendación: ${r}`}>
          <h5>Recomendación</h5>
          <p>{r}</p>
          <ActionList
            actions={actions.filter((a) => a.insight_id === insight.insight_id && a.recommendation === r)}
          />
        </section>
      ))}
      <p className="source">
        Versión {insight.version} publicada el {new Date(insight.published_at).toLocaleDateString("es-ES")} ·{" "}
        {Object.keys(insight.evidence).length} evidencias
      </p>
    </article>
  );
}

function Reports({ data, user }: { data: PortalContent; user: string }) {
  const [error, setError] = useState("");
  if (!data.reports.length) return null;
  return (
    <section className="workspace-card" aria-labelledby="portal-reports">
      <h3 id="portal-reports">Informes aprobados</h3>
      <ul>
        {data.reports.map((r) => (
          <li key={`${r.campaign_id}-${r.version}`}>
            <button
              onClick={() =>
                apiDownload(reportPath(data.company.id, r.campaign_id, r.version), user, reportFile(data.company.id, r.campaign_id, r.version)).catch(
                  (e: unknown) => setError(e instanceof ApiError ? e.message : "No se ha podido descargar el informe."),
                )
              }
            >
              Descargar informe de {campaignName(r.campaign_id)}, versión {r.version} (PDF)
            </button>{" "}
            <small>aprobado el {r.approved_at ? new Date(r.approved_at).toLocaleDateString("es-ES") : "—"}</small>
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export default function Portal({ data, preview, user }: { data: PortalContent; preview: boolean; user: string }) {
  const empty = !data.results.length && !data.insights.length;
  return (
    <div className="workspace-portal ws-page">
      <AnalysisHeader title="Portal del cliente" context="company" />
      <div className="workspace-card workspace-portal-overview"><h3>Portal de {data.company.name}</h3>{preview && <p className="ws-note">Vista previa del portal corporativo</p>}<div className="workspace-portal-summary"><div><strong>Resultados publicados</strong><span>{data.results.length ? `${data.results.length} campaña${data.results.length === 1 ? "" : "s"} publicada${data.results.length === 1 ? "" : "s"}` : "Sin publicación"}</span></div><div><strong>Hallazgos finales y recomendaciones</strong><span>{data.insights.length ? `${data.insights.length} hallazgo${data.insights.length === 1 ? "" : "s"} publicado${data.insights.length === 1 ? "" : "s"}` : "Sin publicación"}</span></div><div><strong>Planes compartidos e informes aprobados</strong><span>{data.actions.length === 1 ? "1 acción" : `${data.actions.length} acciones`} · {data.reports.length === 1 ? "1 informe" : `${data.reports.length} informes`}</span></div></div>
        {empty && <p role="status">Todavía no hay contenido publicado para tu empresa.</p>}
        <p className="notice">
          {preview ? "Vista previa de la consultora: así lo ve la empresa. " : ""}
          Solo lectura. {data.notice}
        </p>
      </div>
      {/* Read from the general to the detail: results (latest campaign first), conclusions and plans, reports. */}
      {data.results.length > 0 && (
        <section className="workspace-card" aria-labelledby="portal-results">
          <h3 id="portal-results">Resultados seleccionados</h3>
          {[...data.results].sort((a, b) => b.campaign.id.localeCompare(a.campaign.id)).map((r) => (
            <ResultsBlock key={r.campaign.id} results={r} />
          ))}
        </section>
      )}
      {data.insights.length > 0 && (
        <section className="workspace-card" aria-labelledby="portal-insights">
          <h3 id="portal-insights">Conclusiones, recomendaciones y planes de acción</h3>
          {data.insights.map((i) => (
            <InsightBlock key={i.insight_id} insight={i} actions={data.actions} />
          ))}
        </section>
      )}
      <Reports data={data} user={user} />
    </div>
  );
}
