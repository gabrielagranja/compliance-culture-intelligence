import { useState } from "react";
import { Link } from "wouter";
import type { EvolutionResult } from "./consultancyApi";
import { dimensionLabel, unavailable, type GroupResult } from "./pulseData";

type Dimension = NonNullable<GroupResult["dimensions"]>[number];

const percent = (value: number | null | undefined) => typeof value === "number" ? `${value.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %` : "—";
const shortLabel = (label: string) => label.replace(/ de \d{4}$/, "");
const TICKS = [0, 20, 40, 60, 80, 100];

/** Dot plot: one row per dimension, one dot per campaign; the oldest campaign is the lightest green. */
export function DotPlot<D extends { id: string }>({ dimensions, campaigns, values, selectedId, onSelect, legendLabel = shortLabel }: {
  dimensions: D[];
  campaigns: string[];
  values: (item: D) => (number | null)[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  /** Legend text for each campaign; by default the month alone. */
  legendLabel?: (label: string) => string;
}) {
  const shade = (index: number) => Math.max(0, 3 - campaigns.length + index); // the latest is always the darkest
  return (
    <div className="ws-plot">
      <div className="ws-plot-row ws-plot-axis" aria-hidden="true">
        <span />
        <div className="ws-plot-scale">{TICKS.map((v) => <span key={v} style={{ left: `${v}%` }}>{v}%</span>)}</div>
      </div>
      {dimensions.map((item) => {
        const series = values(item);
        const name = dimensionLabel(item.id);
        return (
          <div className="ws-plot-row" key={item.id}>
            {onSelect
              ? <button type="button" className="ws-plot-label" aria-pressed={selectedId === item.id} onClick={() => onSelect(item.id)}>{name}</button>
              : <span className="ws-plot-label">{name}</span>}
            <div className="ws-plot-track" role="img" aria-label={`${name}: ${series.map((v, i) => `${campaigns[i]} ${percent(v)}`).join("; ")}`}>
              {series.map((v, i) => typeof v === "number"
                ? <span key={i} className={`ws-dot ws-dot-${shade(i)}`} style={{ left: `${v}%` }} title={`${campaigns[i]} · ${percent(v)}`} />
                : null)}
            </div>
          </div>
        );
      })}
      <div className="ws-plot-legend" aria-hidden="true">
        {campaigns.map((label, i) => <span key={label}><i className={`ws-dot-${shade(i)}`} />{legendLabel(label)}</span>)}
      </div>
    </div>
  );
}

export default function DimensionComparison({ dimensions, evolution, campaignLabel, links, detail = false }: {
  dimensions: Dimension[];
  evolution?: EvolutionResult;
  campaignLabel: string;
  links: { distribution: string; evidence: string; copilot: string; evolution: string };
  detail?: boolean;
}) {
  const [selectedId, setSelectedId] = useState(dimensions[0]?.id ?? "");
  const selected = dimensions.find((item) => item.id === selectedId) ?? dimensions[0];
  const history = evolution?.status === "comparable" && evolution.company.status === "published" ? evolution.company : null;
  const campaigns = history && evolution?.status === "comparable" ? evolution.campaigns.map((c) => c.label) : [campaignLabel];
  const values = (item: Dimension): (number | null)[] => history
    ? history.dimensions[item.id]?.values ?? []
    : [item.status === "published" ? item.strength_percent ?? null : null];
  const change = selected && history ? history.dimensions[selected.id]?.total_change_points : null;
  const table = (
    <details className="ws-table-details">
      <summary>Ver tabla de valores de la campaña</summary>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Valores por dimensión">
        <table>
          <caption>Fortaleza y oportunidad de mejora por dimensión · {campaignLabel}</caption>
          <thead><tr><th scope="col">Dimensión</th><th scope="col">Fortaleza</th><th scope="col">Oportunidad de mejora</th></tr></thead>
          <tbody>{dimensions.map((item) => <tr key={item.id}><th scope="row">{dimensionLabel(item.id)}</th><td>{item.status === "published" ? percent(item.strength_percent) : unavailable(item, "dimension")}</td><td>{item.status === "published" ? percent(item.improvement_percent) : unavailable(item, "dimension")}</td></tr>)}</tbody>
        </table>
      </div>
    </details>
  );
  const plot = (
    <section className="workspace-card ws-plot-card" aria-labelledby="plot-title">
      <h3 id="plot-title">{detail ? "Comparación entre campañas" : "Resultados de los ocho bloques"}</h3>
      <DotPlot dimensions={dimensions} campaigns={campaigns} values={values} selectedId={selected?.id} onSelect={detail ? setSelectedId : undefined} />
      {!history && <p className="ws-note">La comparación entre campañas no está disponible; se muestra la campaña actual.</p>}
      {table}
    </section>
  );
  if (!detail) return plot;
  return (
    <div className="ws-split">
      {plot}
      {selected && (
        <aside className="workspace-card ws-side" aria-labelledby="selected-title">
          <h3 id="selected-title">Dimensión seleccionada</h3>
          <p className="ws-side-name">{dimensionLabel(selected.id)}</p>
          <p className={selected.status === "published" ? "ws-big" : "ws-side-value"}>{selected.status === "published" ? percent(selected.strength_percent) : unavailable(selected, "dimension")}</p>
          <p className="ws-side-sub">Fortaleza · {campaignLabel}</p>
          <h4>Variación observada</h4>
          <p className="ws-side-value">{typeof change === "number" ? `${change > 0 ? "+" : ""}${change.toLocaleString("es-ES", { maximumFractionDigits: 1 })} p.p. desde ${campaigns[0].toLowerCase()}` : "Sin comparación disponible"}</p>
          <p className="ws-note">No implica causalidad.</p>
          <h4>Preguntas relacionadas</h4>
          <ul className="ws-link-list">
            <li><Link href={links.distribution}>Ver distribución <span aria-hidden="true">→</span></Link></li>
            <li><Link href={links.evidence}>Ver evidencias <span aria-hidden="true">→</span></Link></li>
            <li><Link href={links.copilot}>Consultar al Copilot <span aria-hidden="true">→</span></Link></li>
          </ul>
        </aside>
      )}
    </div>
  );
}
