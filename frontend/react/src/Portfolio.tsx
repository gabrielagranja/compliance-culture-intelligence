import { useState } from "react";
import { Pulse } from "./App";
import Assistant from "./Assistant";
import logo from "../../assets/logos/wordmark-positive.png";
import "./portfolio.css";
const companies = [
  {
    name: "Grupo Olmo",
    counts: [
      [42, 36, 29],
      [12, 8, 6],
      [8, 6, 5],
    ],
  },
  {
    name: "Estudio Linde",
    counts: [
      [30, 21, 17],
      [20, 15, 12],
      [12, 10, 7],
    ],
  },
];
const areas = ["Operaciones", "Servicios", "Dirección"];
type Row = { name: string; staff: number; n: number; yes: number };
type Report = { company: string; note: string; rows: Row[]; version: number };
function Dashboard({ report }: { report: Report }) {
  return (
    <article className="delivery">
      <p className="eyebrow">Informe ejecutivo · Versión {report.version}</p>
      <h2>{report.company}</h2>
      <p>
        Campaña de ejemplo · Datos ficticios · Una pregunta ilustrativa sobre
        claridad.
      </p>
      <h3>Respuestas favorables por área</h3>
      {report.rows.map((r) => (
        <div key={r.name} className="metric">
          <strong>{r.name}</strong>
          <span>
            {Math.round((100 * r.yes) / r.n)} % · {r.yes} de {r.n} respuestas
          </span>
          <meter
            aria-label={"Favorables en " + r.name}
            min={0}
            max={r.n}
            value={r.yes}
          />
        </div>
      ))}
      <h3>Recomendación de la consultoría</h3>
      <p>{report.note}</p>
    </article>
  );
}
export default function Portfolio() {
  const [role, R] = useState("Consultoría"),
    [id, I] = useState(0),
    [detail, D] = useState(false),
    [preview, P] = useState(false),
    [resource, S] = useState(false);
  const [grouped, G] = useState<Record<number, boolean>>({}),
    [notes, N] = useState<Record<number, string>>({}),
    [published, U] = useState<Record<number, Report>>({});
  const c = companies[id],
    rows = c.counts.map(([staff, n, yes], i) => ({
      name: areas[i],
      staff,
      n,
      yes,
    }));
  const small = rows.some((r) => r.staff < 10 || r.n < 10);
  const allowed = !small || grouped[id];
  const visible =
    small && grouped[id]
      ? [
          rows[0],
          {
            name: "Servicios y Dirección",
            staff: rows[1].staff + rows[2].staff,
            n: rows[1].n + rows[2].n,
            yes: rows[1].yes + rows[2].yes,
          },
        ]
      : rows;
  const note =
    notes[id] ??
    "Revisar con los equipos cómo se comunican las pautas de actuación.";
  const draft = {
    company: c.name,
    rows: visible,
    note,
    version: (published[id]?.version ?? 0) + 1,
  };
  const open = (i: number) => {
    I(i);
    D(true);
    P(false);
    S(false);
  };
  return (
    <div className="workspace">
      <header className="mast">
        <img src={logo} alt="Ethical Strategists" />
        <span>Compliance Culture Intelligence</span>
      </header>
      <aside>
        <p className="eyebrow">Perspectiva de demo</p>
        <nav aria-label="Cambiar perspectiva">
          {["Consultoría", "Empleado", "Empresa cliente"].map((x) => (
            <button
              key={x}
              aria-pressed={x === role}
              onClick={() => {
                R(x);
                P(false);
                S(false);
              }}
            >
              {x}
            </button>
          ))}
        </nav>
        <p>Entorno ficticio. Los cambios duran esta sesión de página.</p>
      </aside>
      <main>
        <p className="eyebrow">
          {role} / {role === "Consultoría" ? "Mesa de trabajo" : c.name}
        </p>
        {role === "Consultoría" && !detail ? (
          <>
            <h1>Cartera de empresas</h1>
            <p>
              José Alejandro · Revisa primero las campañas que requieren una
              decisión.
            </p>
            <section>
              <h2>Requiere atención</h2>
              <p>
                Grupo Olmo ·{" "}
                {grouped[0]
                  ? "Agrupación revisada"
                  : "Hay áreas pequeñas. Revisa la agrupación antes de entregar."}
              </p>
              <button onClick={() => open(0)}>Revisar campaña</button>
            </section>
            <h2>Mis empresas</h2>
            {companies.map((x, i) => (
              <button className="company" key={x.name} onClick={() => open(i)}>
                <strong>{x.name}</strong>
                <span>
                  {published[i] ? "Entrega aprobada" : "Campaña en preparación"}{" "}
                  →
                </span>
              </button>
            ))}
          </>
        ) : null}
        {role === "Consultoría" && detail && (
          <>
            <button onClick={() => D(false)}>← Cartera</button>
            <h1>{c.name}</h1>
            <p>Campaña Pulse · Preparación de la entrega</p>
            <section>
              <h2>1. Revisar la población</h2>
              {small ? (
                <>
                  <p>
                    Área con menos de diez personas o respuestas. Los desgloses
                    pequeños no se publican.
                  </p>
                  <button
                    aria-pressed={!!grouped[id]}
                    onClick={() => {
                      G({ ...grouped, [id]: !grouped[id] });
                      P(false);
                    }}
                  >
                    {grouped[id]
                      ? "Deshacer agrupación"
                      : "Agrupar Servicios y Dirección"}
                  </button>
                  {grouped[id] && (
                    <p role="status">
                      Agrupación válida: 14 respuestas en el conjunto.
                    </p>
                  )}
                </>
              ) : (
                <p>Todas las áreas alcanzan el mínimo de diez.</p>
              )}
            </section>
            <section>
              <h2>2. Preparar el dashboard</h2>
              <label htmlFor="note">Recomendación para el cliente</label>
              <textarea
                id="note"
                maxLength={1500}
                value={note}
                onChange={(e) => {
                  N({ ...notes, [id]: e.target.value });
                  P(false);
                }}
              />
              <button
                disabled={!allowed || !note.trim()}
                onClick={() => P(true)}
              >
                Vista previa como cliente
              </button>
            </section>
            {preview && allowed && (
              <section>
                <Dashboard report={draft} />
                <button
                  onClick={() => {
                    U({ ...published, [id]: structuredClone(draft) });
                    P(false);
                  }}
                >
                  Aprobar y entregar
                </button>
              </section>
            )}
            {published[id] && (
              <p role="status">
                Entrega aprobada · Versión {published[id].version}. Los cambios
                posteriores siguen en borrador.
              </p>
            )}
            <button onClick={() => S(!resource)}>
              Consultar documentación
            </button>
            {resource && <Assistant />}
          </>
        )}
        {role !== "Consultoría" && (
          <label>
            Empresa de demostración
            <select value={id} onChange={(e) => I(Number(e.target.value))}>
              {companies.map((x, i) => (
                <option key={x.name} value={i}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {role === "Empleado" && (
          <>
            <h1>Tu Pulse</h1>
            <section>
              <Pulse key={id} />
            </section>
          </>
        )}
        {role === "Empresa cliente" && (
          <>
            <h1>Resultados de mi empresa</h1>
            {published[id] ? (
              <>
                <Dashboard report={published[id]} />
                <button onClick={() => window.print()}>
                  Imprimir o guardar como PDF
                </button>
              </>
            ) : (
              <section>
                <h2>Todavía no hay resultados publicados</h2>
                <p>
                  Aquí aparecerá el informe cuando Ethical Strategists apruebe
                  la entrega.
                </p>
              </section>
            )}
          </>
        )}
      </main>
      <footer>Ethical Strategists · Demostración de consultoría</footer>
    </div>
  );
}
