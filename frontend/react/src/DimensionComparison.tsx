import { useState } from "react";
import { Link } from "wouter";
import type { EvolutionResult } from "./consultancyApi";
import { dimensionLabel, type GroupResult } from "./pulseData";

type Dimension = NonNullable<GroupResult["dimensions"]>[number];

const percent = (value: number | null | undefined) => typeof value === "number" ? `${value.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %` : "—";

export default function DimensionComparison({ dimensions, evolution, campaignLabel, company, detail = false }: {
  dimensions: Dimension[];
  evolution?: EvolutionResult;
  campaignLabel: string;
  company: string;
  detail?: boolean;
}) {
  const [selectedId, setSelectedId] = useState(dimensions[0]?.id ?? "");
  const selected = dimensions.find((item) => item.id === selectedId) ?? dimensions[0];
  const publishedCompany = evolution?.status === "comparable" && evolution.company.status === "published" ? evolution.company : null;
  const comparable = publishedCompany !== null;
  const campaigns = comparable && evolution?.status === "comparable" ? evolution.campaigns.map((item) => item.label) : [campaignLabel];
  const values = (item: Dimension): (number | null)[] => publishedCompany ? publishedCompany.dimensions[item.id]?.values ?? [] : [item.status === "published" ? item.strength_percent ?? null : null];
  const currentValues = selected ? values(selected) : [];
  const first = currentValues.find((value) => typeof value === "number");
  const last = [...currentValues].reverse().find((value) => typeof value === "number");
  return <div className={detail ? "workspace-dimension-layout" : "workspace-dimension-layout workspace-dimension-layout-single"}>
    <div className="workspace-card"><h3>{detail ? "Comparación entre campañas" : "Resultados de los ocho bloques"}</h3><div className="workspace-dimension-plot" role="group" aria-label="Fortaleza por dimensión y campaña"><div className="workspace-dimension-axis"><span>Dimensión</span><span>0 %</span><span>25 %</span><span>50 %</span><span>75 %</span><span>100 %</span></div>{dimensions.map((item) => <div className="workspace-dimension-row" key={item.id}><button type="button" aria-pressed={selected?.id === item.id} onClick={() => setSelectedId(item.id)}>{dimensionLabel(item.id)}</button><div className="workspace-dimension-track" role="img" aria-label={`${dimensionLabel(item.id)}: ${values(item).map((value, index) => `${campaigns[index]} ${percent(value)}`).join("; ")}`}>{values(item).map((value, index) => typeof value === "number" ? <span key={index} className={`workspace-dimension-dot workspace-dimension-dot-${index % 3}`} style={{ left: `${value}%` }} title={`${campaigns[index]} · ${percent(value)}`} /> : null)}</div></div>)}</div><div className="workspace-dimension-legend">{campaigns.map((label, index) => <span key={label}><i className={`workspace-dimension-dot-${index % 3}`} aria-hidden="true" />{label}</span>)}</div>{!comparable && <p className="source">La comparación entre campañas no está disponible para esta población; se muestra la campaña actual.</p>}<details><summary>Ver tabla de valores de la campaña</summary><div className="table-scroll" tabIndex={0} role="region" aria-label="Valores por dimensión"><table><caption>Indicadores por dimensión</caption><thead><tr><th scope="col">Dimensión</th><th scope="col">Fortaleza</th><th scope="col">Oportunidad de mejora</th></tr></thead><tbody>{dimensions.map((item) => <tr key={item.id}><th scope="row">{dimensionLabel(item.id)}</th><td>{item.status === "published" ? percent(item.strength_percent) : "Base insuficiente"}</td><td>{item.status === "published" ? percent(item.improvement_percent) : "Base insuficiente"}</td></tr>)}</tbody></table></div></details></div>
    {detail && selected && <div className="workspace-card workspace-dimension-detail"><h3>Dimensión seleccionada</h3><p>{dimensionLabel(selected.id)}</p><strong>{selected.status === "published" ? percent(selected.strength_percent) : "Base insuficiente"}</strong><dl><div><dt>Oportunidad de mejora</dt><dd>{selected.status === "published" ? percent(selected.improvement_percent) : "—"}</dd></div><div><dt>Variación entre campañas</dt><dd>{typeof first === "number" && typeof last === "number" && comparable ? `${(last - first) > 0 ? "+" : ""}${(last - first).toLocaleString("es-ES", { maximumFractionDigits: 1 })} p.p.` : "No comparable"}</dd></div></dl><Link href={`/consultoria/${company}/evolucion`}>Ver evolución →</Link></div>}
  </div>;
}
