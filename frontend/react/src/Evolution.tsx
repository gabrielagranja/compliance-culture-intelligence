import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { EvolutionResult, Series } from "./consultancyApi";

const pct = (n: number | null) =>
  n === null ? "No publicado" : n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " %";
const points = (n: number | null) =>
  n === null ? "—" : (n > 0 ? "+" : "") + n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " p.p.";
const trendLabel: Record<string, string> = { mejora: "mejora", estable: "estable", empeora: "empeora" };

// Single series: the chart title names it, so no legend. Colour validated with the dataviz checks.
const SERIES_COLOR = "#2859A1";

function DimensionChart({ title, campaigns, series }: { title: string; campaigns: string[]; series: Series }) {
  const data = campaigns.map((label, i) => ({ label, value: series.values[i] }));
  return (
    <figure className="evolution-chart">
      <figcaption>{title}: fortaleza por campaña (la tabla siguiente contiene los mismos valores)</figcaption>
      <div aria-hidden="true" style={{ width: "100%", height: 240 }}>
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 16, right: 24, bottom: 8, left: 0 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" tickLine={false} stroke="var(--secondary)" interval={0} padding={{ left: 40, right: 40 }} />
            <YAxis domain={[0, 100]} unit=" %" tickLine={false} axisLine={false} stroke="var(--secondary)" width={56} />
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

export default function Evolution({ data }: { data: EvolutionResult }) {
  const [dimension, setDimension] = useState(data.status === "comparable" ? data.dimensions[0].id : "");
  const [group, setGroup] = useState("all");
  if (data.status !== "comparable") {
    return <p role="status">{data.reason}</p>;
  }
  const labels = data.campaigns.map((c) => c.label);
  const selected = group === "all" ? data.company : data.areas.find((a) => a.id === group);
  const label = (id: string) => data.dimensions.find((d) => d.id === id)?.label ?? id;
  return (
    <section>
      <h2>Evolución entre campañas</h2>
      <p className="notice">{data.scenario.notice}</p>
      <p>
        Solo se comparan resultados agregados y publicados de cada campaña, sin seguir a ninguna persona. Un grupo
        protegido en alguna campaña no se muestra en ninguna.
      </p>
      <label htmlFor="evolution-group">Población</label>
      <select id="evolution-group" value={group} onChange={(e) => setGroup(e.target.value)}>
        <option value="all">Toda la empresa</option>
        {data.areas.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </select>
      {!selected || selected.status !== "published" ? (
        <p role="status">
          Grupo protegido: tiene menos de {data.privacy.minimum_publication} respuestas en alguna campaña, así que su
          evolución no se muestra.
        </p>
      ) : (
        <>
          <label htmlFor="evolution-dimension">Dimensión del gráfico</label>
          <select id="evolution-dimension" value={dimension} onChange={(e) => setDimension(e.target.value)}>
            {data.dimensions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
          <DimensionChart title={label(dimension)} campaigns={labels} series={selected.dimensions[dimension]} />
          <table>
            <caption>Fortaleza por dimensión y campaña, y cambio entre la primera y la última</caption>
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
                    <td>{trendLabel[data.scenario.declared_trends[d.id]] ?? "—"}</td>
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
        </>
      )}
    </section>
  );
}
