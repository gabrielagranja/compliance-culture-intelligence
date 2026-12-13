import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { EvolutionResult, Series } from "./consultancyApi";

const pct = (n: number | null) =>
  n === null
    ? "No publicado"
    : n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " %";
const points = (n: number | null) =>
  n === null
    ? "—"
    : (n > 0 ? "+" : "") +
      n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) +
      " p.p.";
const trendLabel: Record<string, string> = {
  mejora: "mejora",
  estable: "estable",
  empeora: "empeora",
};

// Single series: the chart title names it, so no legend. Darkest step of the validated campaign ramp (approved green palette).
const SERIES_COLOR = "#2F5317";

// "Noviembre de 2026" → month over year, so three campaigns fit on a phone without overlapping.
function CampaignTick({
  x,
  y,
  payload,
}: {
  x?: number | string;
  y?: number | string;
  payload?: { value?: unknown };
}) {
  const [month, year] = String(payload?.value ?? "").split(" de ");
  return (
    <text x={x} y={y} textAnchor="middle" fill="var(--secondary)" fontSize={13}>
      <tspan x={x} dy="1em">
        {month}
      </tspan>
      {year && (
        <tspan x={x} dy="1.2em">
          {year}
        </tspan>
      )}
    </text>
  );
}

function DimensionChart({
  title,
  campaigns,
  series,
}: {
  title: string;
  campaigns: string[];
  series: Series;
}) {
  const data = campaigns.map((label, i) => ({
    label,
    value: series.values[i],
  }));
  return (
    <figure className="evolution-chart">
      <figcaption>
        {title}: fortaleza por campaña (la tabla siguiente contiene los mismos
        valores)
      </figcaption>
      <div aria-hidden="true" style={{ width: "100%", height: 240 }}>
        <ResponsiveContainer>
          <LineChart
            data={data}
            accessibilityLayer={false}
            margin={{ top: 16, right: 24, bottom: 8, left: 0 }}
          >
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="label"
              tickLine={false}
              stroke="var(--secondary)"
              interval={0}
              padding={{ left: 28, right: 28 }}
              height={48}
              tick={CampaignTick}
            />
            <YAxis
              domain={[0, 100]}
              unit=" %"
              tickLine={false}
              axisLine={false}
              stroke="var(--secondary)"
              width={56}
            />
            <Tooltip formatter={(v) => pct(typeof v === "number" ? v : null)} />
            <Line
              type="linear"
              dataKey="value"
              name="Fortaleza"
              stroke={SERIES_COLOR}
              strokeWidth={2}
              dot={{ r: 4, fill: SERIES_COLOR }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

// 8.1 "El pulso de la cultura": every block across the campaigns, values from the API.
// One hue, light → dark for older → newer campaigns (ordered, not categorical). The light step is
// below 3:1 on ivory, so every dot carries a dark ring, a native tooltip, a legend and the table below.
const CAMPAIGN_STEPS = ["#9CC77A", "#649D32", "#2F5317"];
const stepColor = (i: number, n: number) =>
  CAMPAIGN_STEPS[
    Math.round((i * (CAMPAIGN_STEPS.length - 1)) / Math.max(n - 1, 1))
  ];

function CultureDotPlot({
  dimensions,
  campaigns,
  series,
}: {
  dimensions: { id: string; label: string }[];
  campaigns: string[];
  series: Record<string, Series>;
}) {
  const left = 262,
    right = 20,
    top = 28,
    row = 36,
    width = 780;
  const plot = width - left - right;
  const height = top + row * dimensions.length + 8;
  const x = (v: number) => left + (v / 100) * plot;
  return (
    <figure className="dot-plot" tabIndex={0}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Fortaleza de cada bloque en cada campaña; los mismos valores están en la tabla siguiente."
      >
        {[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((t) => (
          <g key={t}>
            <line
              x1={x(t)}
              x2={x(t)}
              y1={top - 6}
              y2={height - 8}
              className="dot-plot-grid"
            />
            <text
              x={x(t)}
              y={top - 12}
              textAnchor="middle"
              className="dot-plot-tick"
            >
              {t} %
            </text>
          </g>
        ))}
        {dimensions.map((d, r) => {
          const y = top + row * r + row / 2;
          return (
            <g key={d.id}>
              <line
                x1={left}
                x2={width - right}
                y1={y + row / 2}
                y2={y + row / 2}
                className="dot-plot-rule"
              />
              <text
                x={left - 14}
                y={y + 5}
                textAnchor="end"
                className="dot-plot-label"
              >
                {d.label}
              </text>
              {(() => {
                const known = (series[d.id]?.values ?? []).filter(
                  (v): v is number => v !== null,
                );
                return known.length > 1 ? (
                  <line
                    x1={x(Math.min(...known))}
                    x2={x(Math.max(...known))}
                    y1={y}
                    y2={y}
                    className="dot-plot-span"
                  />
                ) : null;
              })()}
              {series[d.id]?.values.map((v, i) =>
                v === null ? null : (
                  <circle
                    key={i}
                    cx={x(v)}
                    cy={y}
                    r={7}
                    fill={stepColor(i, campaigns.length)}
                    stroke="#10264D"
                    strokeWidth={1}
                  >
                    <title>{`${d.label} · ${campaigns[i]}: ${pct(v)}`}</title>
                  </circle>
                ),
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="dot-plot-legend">
        {campaigns.map((c, i) => (
          <span key={c}>
            <svg width="14" height="14" aria-hidden="true">
              <circle
                cx="7"
                cy="7"
                r="6"
                fill={stepColor(i, campaigns.length)}
                stroke="#10264D"
                strokeWidth={1}
              />
            </svg>{" "}
            {c}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

export default function Evolution({
  data,
  company,
  compact = false,
}: {
  data: EvolutionResult;
  company?: string;
  compact?: boolean;
}) {
  const [dimension, setDimension] = useState(
    data.status === "comparable" ? data.dimensions[0].id : "",
  );
  const [group, setGroup] = useState("all");
  if (data.status !== "comparable") {
    return <p role="status">{data.reason}</p>;
  }
  const labels = data.campaigns.map((c) => c.label);
  const selected =
    group === "all" ? data.company : data.areas.find((a) => a.id === group);
  const label = (id: string) =>
    data.dimensions.find((d) => d.id === id)?.label ?? id;
  return (
    <section className={compact ? "evolution-compact" : undefined}>
      {!compact && <h2 className="accent-heading">Evolución por dimensión</h2>}
      {!compact && <p className="dashboard-meta">
        {company && <strong>{company}</strong>}
        {selected?.status === "published" && (
          <span>
            Participación en {labels[labels.length - 1].toLowerCase()}:{" "}
            {pct(
              selected.participation_percent[
                selected.participation_percent.length - 1
              ],
            )}
          </span>
        )}
      </p>}
      <p className={compact ? "ws-note" : "notice"}>{data.scenario.notice}</p>
      {!compact && <p>
        Solo se comparan resultados agregados y publicados de cada campaña, sin
        seguir a ninguna persona. Un grupo protegido en alguna campaña no se
        muestra en ninguna.
      </p>}
      {(data.excluded_dimensions ?? []).length > 0 && <p className="ws-note" role="note">
        No se comparan {data.excluded_dimensions!.map(label).join(", ")}: alguna de sus preguntas se cambió o se quitó en
        alguna campaña.
      </p>}
      <label htmlFor="evolution-group">Población</label>
      <select
        id="evolution-group"
        value={group}
        onChange={(e) => setGroup(e.target.value)}
      >
        <option value="all">Toda la empresa</option>
        {data.areas.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </select>
      {!selected || selected.status !== "published" ? (
        <p role="status">
          Grupo protegido: tiene menos de {data.privacy.minimum_publication}{" "}
          respuestas en alguna campaña, así que su evolución no se muestra.
        </p>
      ) : (
        <>
          <label htmlFor="evolution-dimension">Dimensión del gráfico</label>
          <select
            id="evolution-dimension"
            value={dimension}
            onChange={(e) => setDimension(e.target.value)}
          >
            {data.dimensions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
          <DimensionChart
            title={label(dimension)}
            campaigns={labels}
            series={selected.dimensions[dimension]}
          />
          {!compact && <>
          <h3>
            Evolución entre campañas: los {data.dimensions.length} bloques
          </h3>
          <CultureDotPlot
            dimensions={data.dimensions}
            campaigns={labels}
            series={selected.dimensions}
          />
          </>}
          <details className="ws-table-details" open={!compact}>
          <summary>Ver tabla de valores</summary>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabla (desplazable en horizontal)">
            <table>
              <caption>
                Fortaleza por dimensión y campaña, y cambio entre la primera y
                la última
              </caption>
              <thead>
                <tr>
                  <th scope="col">Dimensión</th>
                  {labels.map((l) => (
                    <th key={l} scope="col">
                      {l}
                    </th>
                  ))}
                  <th scope="col">Cambio</th>
                  <th scope="col">Tendencia diseñada</th>
                </tr>
              </thead>
              <tbody>
                {data.dimensions.map((d) => {
                  const series = selected.dimensions[d.id];
                  return (
                    <tr key={d.id}>
                      <th scope="row">{d.label}</th>
                      {series.values.map((v, i) => (
                        <td key={i}>{pct(v)}</td>
                      ))}
                      <td>{points(series.total_change_points)}</td>
                      <td>
                        {trendLabel[data.scenario.declared_trends[d.id]] ?? "—"}
                      </td>
                    </tr>
                  );
                })}
                <tr>
                  <th scope="row">Participación</th>
                  {selected.participation_percent.map((v, i) => (
                    <td key={i}>{pct(v)}</td>
                  ))}
                  <td colSpan={2}>Dato aparte: no modifica ningún indicador</td>
                </tr>
              </tbody>
            </table>
          </div>
          </details>
        </>
      )}
    </section>
  );
}
