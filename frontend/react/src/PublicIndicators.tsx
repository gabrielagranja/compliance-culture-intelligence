import {
  available,
  byDimension,
  model,
  panel,
  source,
  spainVsEurope,
  type PublicIndicator,
  type SourceSheet,
} from "./panelData";

const MALAYSIA = "malaysia_sme_ethics";
const OSH = "osh_pulse_2025";

const pct = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " %";
const dec = (n: number) => n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const points = (n: number) =>
  (n > 0 ? "+" : n < 0 ? "−" : "") +
  Math.abs(n).toLocaleString("es-ES", { maximumFractionDigits: 1 }) +
  " p.p.";
// The OSH question carries the favourable criterion in brackets; the table shows it once, below.
const plain = (question: string) => question.replace(/\s*\(favourable:[^)]*\)\s*$/, "");

function Bar({ value }: { value: number }) {
  return (
    <span className="bar" aria-hidden="true">
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </span>
  );
}

function SourceFacts({ sheet }: { sheet: SourceSheet }) {
  return (
    <details>
      <summary>Ficha de la fuente, participación y limitaciones</summary>
      <p>
        <strong>Fuente</strong>: {sheet.name} · {sheet.access_reference} · Licencia {sheet.license} ·
        Consultada el {sheet.consulted_on}.
      </p>
      <p>
        <strong>Participación</strong>: {sheet.participation}
      </p>
      <ul>
        {sheet.limitations.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <p className="trace">Versión de datos: {sheet.data_reference}</p>
    </details>
  );
}

function Ranked({ title, items, value }: { title: string; items: PublicIndicator[]; value: (i: PublicIndicator) => number }) {
  return (
    <div>
      <h4>{title}</h4>
      <ol className="ranked">
        {items.map((i) => (
          <li key={i.indicator_id}>
            <strong>{pct(value(i))}</strong> · <span lang="en">{i.question}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Malaysia() {
  const sheet = source(MALAYSIA);
  const items = available(MALAYSIA);
  if (!sheet || !items.length) return <p role="status">No hay indicadores disponibles de esta fuente.</p>;
  const sorted = [...items].sort((a, b) => b.value_percent! - a.value_percent!);
  return (
    <>
      <p className="eyebrow">01 / Cultura ética</p>
      <h3>Pymes de Malasia: percepción de propietarios-gerentes y contables</h3>
      <p>
        Base de los indicadores de cultura ética: {items.length} ítems de los bloques B, C y D en tres dimensiones.
        Cada indicador es el porcentaje de respuestas 4 o 5 (de acuerdo) sobre las respuestas válidas. Sus
        participantes no representan a la plantilla de una empresa española.
      </p>
      <SourceFacts sheet={sheet} />
      <div className="two-columns">
        <Ranked title="Fortalezas más marcadas" items={sorted.slice(0, 3)} value={(i) => i.value_percent!} />
        <Ranked
          title="Principales oportunidades de mejora"
          items={sorted.slice(-3).reverse()}
          value={(i) => i.improvement_percent!}
        />
      </div>
      {byDimension(items).map((d) => (
        <details key={d.id}>
          <summary>
            {d.label} · {d.items.length} indicadores
          </summary>
          {d.items.map((i) => (
            <p key={i.indicator_id} className="indicator">
              <span lang="en">{i.question}</span>
              <br />
              <Bar value={i.value_percent!} />
              Fortaleza {pct(i.value_percent!)} · oportunidad de mejora {pct(i.improvement_percent!)} ·{" "}
              {i.favorable_responses} de {i.valid_responses} respuestas válidas
            </p>
          ))}
        </details>
      ))}
    </>
  );
}

function Osh() {
  const sheet = source(OSH);
  const pairs = spainVsEurope(available(OSH));
  if (!sheet || !pairs.length) return <p role="status">No hay indicadores disponibles de esta fuente.</p>;
  return (
    <>
      <p className="eyebrow">02 / Contexto laboral español</p>
      <h3>OSH Pulse 2025: España frente a la UE-27</h3>
      <p>
        Contexto de condiciones de trabajo de la población ocupada, no de una organización. Porcentajes ponderados de
        respuestas favorables; «No sabe» queda fuera de la base.
      </p>
      <SourceFacts sheet={sheet} />
      <div className="table-scroll">
        <table>
          <caption>Respuestas favorables por indicador (ponderadas)</caption>
          <thead>
            <tr>
              <th scope="col">Indicador</th>
              <th scope="col">España</th>
              <th scope="col">UE-27</th>
              <th scope="col">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {pairs.map(({ es, eu }) => (
              <tr key={es.indicator_id}>
                <th scope="row">
                  <span lang="en">{plain(es.question)}</span>
                  <small>{es.dimension.label}</small>
                </th>
                <td>
                  {pct(es.value_percent!)}
                  <small>{es.valid_responses} resp.</small>
                </td>
                <td>
                  {pct(eu.value_percent!)}
                  <small>{eu.valid_responses} resp.</small>
                </td>
                <td>{points(es.value_percent! - eu.value_percent!)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        La diferencia compara España con la media europea; no ordena países ni personas. Los recuentos de respuestas
        válidas no están ponderados.
      </p>
    </>
  );
}

function Model() {
  const m = model.metrics;
  const top = model.associated_factors.slice(0, 6);
  const max = Math.max(...top.map((f) => f.importance));
  const flagged = Object.values(model.fairness).some((f) => f.flagged);
  return (
    <>
      <p className="eyebrow">03 / Modelo de factores asociados</p>
      <h3>¿Qué condiciones se asocian a la exposición declarada a acoso?</h3>
      <p>{model.task}</p>
      <p>
        <strong>Uso previsto</strong>: {model.intended_use}
      </p>
      <dl className="metrics">
        <div>
          <dt>PR-AUC en prueba</dt>
          <dd>
            {dec(m.pr_auc)} <small>(IC 95 %: {dec(m.pr_auc_ci95[0])}–{dec(m.pr_auc_ci95[1])})</small>
          </dd>
        </div>
        <div>
          <dt>Referencia sin modelo</dt>
          <dd>{dec(m.baseline_pr_auc)}</dd>
        </div>
        <div>
          <dt>ROC-AUC</dt>
          <dd>{dec(m.roc_auc)}</dd>
        </div>
        <div>
          <dt>Casos de prueba</dt>
          <dd>
            {m.n.toLocaleString("es-ES")} <small>({m.positives} con exposición declarada)</small>
          </dd>
        </div>
      </dl>
      <p>
        El modelo ({model.selected_model.toLowerCase()}) distingue mejor que el azar, pero de forma moderada: sirve para
        ordenar factores en conjunto, no para valorar a nadie. En la submuestra española ({model.spain.n} casos,{" "}
        {model.spain.positives} con exposición) las cifras son orientativas.
      </p>
      <h4>Factores más asociados (importancia por permutación)</h4>
      <ol className="ranked">
        {top.map((f) => (
          <li key={f.factor}>
            <Bar value={(f.importance / max) * 100} />
            {f.factor}{" "}
            <small>
              (la PR-AUC baja {f.importance.toLocaleString("es-ES", { maximumFractionDigits: 3 })} al desordenarlo)
            </small>
          </li>
        ))}
      </ol>
      <p>
        Equidad: {flagged ? "hay diferencias entre grupos por encima del margen fijado." : "las diferencias de sensibilidad y calibración entre grupos de sexo y edad quedan dentro del margen fijado."}
      </p>
      <details>
        <summary>Limitaciones y usos excluidos</summary>
        <ul>
          {model.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p>
          <strong>No debe usarse para</strong>:
        </p>
        <ul>
          {model.excluded_uses.map((u) => (
            <li key={u}>{u}</li>
          ))}
        </ul>
        <p className="trace">
          {model.source_citation} · Ejecución {model.run_id}
        </p>
      </details>
    </>
  );
}

export default function PublicIndicators() {
  return (
    <section className="public-indicators">
      <h2>Cada fuente, en su contexto</h2>
      <p>{panel.note}</p>
      <Malaysia />
      <hr />
      <Osh />
      <hr />
      <Model />
    </section>
  );
}
