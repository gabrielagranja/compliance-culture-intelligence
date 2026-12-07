import type { ReactNode } from "react";
import { factorsWithoutPulseQuestion, modelLinks, questionForPublicDimension } from "./clientQuestions";
import {
  byDimension,
  isAvailable,
  model as exportedModel,
  ofSource,
  panel as exportedPanel,
  spainVsEurope,
  type ModelSummary,
  type PanelData,
  type PublicIndicator,
  type SourceSheet,
} from "./panelData";

const MALAYSIA = "malaysia_sme_ethics";
const OSH = "osh_pulse_2025";

const pct = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " %";
const dec = (n: number) => n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = (n: number) => n.toLocaleString("es-ES");
const points = (n: number) =>
  (n > 0 ? "+" : n < 0 ? "−" : "") +
  Math.abs(n).toLocaleString("es-ES", { maximumFractionDigits: 1 }) +
  " p.p.";
// The OSH question carries the favourable criterion in brackets; the table shows it once, below.
const plain = (question: string) => question.replace(/\s*\(favourable:[^)]*\)\s*$/, "");
const NO_VALID = "Sin respuestas válidas";

function Bar({ value }: { value: number }) {
  return (
    <span className="bar" aria-hidden="true">
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </span>
  );
}

function Citation({ sheet }: { sheet: SourceSheet }) {
  return (
    <p>
      <strong>Fuente</strong>: {sheet.name} · {sheet.access_reference} · Licencia {sheet.license} · Consultada el{" "}
      {sheet.consulted_on}.
    </p>
  );
}

function ParticipationNote({ sheet }: { sheet: SourceSheet }) {
  const p = sheet.participation;
  if (!p) return null;
  return p.status === "calculated" ? (
    <p>
      <strong>Participación</strong>: {p.message}
    </p>
  ) : (
    <p className="status-note">
      <strong>Participación</strong>: {int(p.valid)} respuestas válidas. La tasa de participación no se puede
      calcular: la fuente no ofrece un denominador válido.
    </p>
  );
}

function SourceFacts({ sheet }: { sheet: SourceSheet }) {
  return (
    <>
      <ParticipationNote sheet={sheet} />
      <details>
        <summary>Ficha de la fuente y limitaciones</summary>
        <Citation sheet={sheet} />
        <ul>
          {sheet.limitations?.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="trace">Versión de datos: {sheet.data_reference}</p>
      </details>
    </>
  );
}

/** Explains why a source shows no indicators: not approved or failed validation. */
export function SourceUnavailable({ sheet }: { sheet: SourceSheet }) {
  const v = sheet.validation;
  return (
    <div className="status-note" role="status">
      {sheet.status === "not_approved" ? (
        <p>
          <strong>Fuente no aprobada</strong> (estado de la evaluación: {sheet.evaluation_status}). Sus datos no se
          usan para calcular indicadores hasta que se documenten y cumplan los cinco criterios de evaluación.
        </p>
      ) : (
        <>
          <p>
            <strong>La validación de los datos ha fallado</strong>: no se calcula ningún indicador hasta corregir el
            archivo o documentar una regla para los valores inválidos.
          </p>
          {v && (
            <p>
              {int(v.rows_received)} filas recibidas · {int(v.rows_valid)} válidas · {int(v.rows_invalid)} con valores
              inválidos
              {v.missing_columns.length > 0 && ` · Columnas obligatorias ausentes: ${v.missing_columns.join(", ")}`}
            </p>
          )}
        </>
      )}
      <Citation sheet={sheet} />
    </div>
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

function Malaysia({ sheet, indicators }: { sheet: SourceSheet; indicators: PublicIndicator[] }) {
  const sorted = indicators.filter(isAvailable).sort((a, b) => b.value_percent! - a.value_percent!);
  return (
    <>
      <p>
        Base de los indicadores de cultura ética: {indicators.length} ítems de los bloques B, C y D en tres
        dimensiones. Cada indicador es el porcentaje de respuestas 4 o 5 (de acuerdo) sobre las respuestas válidas.
        Sus participantes no representan a la plantilla de una empresa española.
      </p>
      <SourceFacts sheet={sheet} />
      {sorted.length >= 6 && (
        <div className="two-columns">
          <Ranked title="Fortalezas más marcadas" items={sorted.slice(0, 3)} value={(i) => i.value_percent!} />
          <Ranked
            title="Principales oportunidades de mejora"
            items={sorted.slice(-3).reverse()}
            value={(i) => i.improvement_percent!}
          />
        </div>
      )}
      {byDimension(indicators).map((d) => (
        <details key={d.id}>
          <summary>
            {d.label} · {d.items.length} indicadores
            <QuestionTag dimension={d.id} />
          </summary>
          {d.items.map((i) => (
            <p key={i.indicator_id} className="indicator">
              <span lang="en">{i.question}</span>
              <br />
              {isAvailable(i) ? (
                <>
                  <Bar value={i.value_percent!} />
                  Fortaleza {pct(i.value_percent!)} · oportunidad de mejora {pct(i.improvement_percent!)} ·{" "}
                  {i.favorable_responses} de {i.valid_responses} respuestas válidas
                </>
              ) : (
                NO_VALID
              )}
            </p>
          ))}
        </details>
      ))}
      {sheet.analysis && <Analysis analysis={sheet.analysis} />}
    </>
  );
}

const positionLabel: Record<string, string> = { "Owner-manager": "propietarios-gerentes", Accountant: "contables" };

function Analysis({ analysis }: { analysis: NonNullable<SourceSheet["analysis"]> }) {
  const gaps = analysis.position_gap;
  const sample = Object.entries(analysis.sample)
    .map(([k, n]) => `${n} ${positionLabel[k] ?? k}`)
    .join(" y ");
  return (
    <div className="analysis">
      <h4>Lo que revela el análisis exploratorio</h4>
      <p>
        <strong>La dirección ve la cultura ética mejor que quienes llevan las cuentas.</strong> En las tres dimensiones,
        los propietarios-gerentes dan más respuestas favorables que los contables ({sample}). Es una brecha de
        percepción conocida entre niveles: el Pulse del piloto permitirá comprobar si se repite entre la dirección y los
        equipos.
      </p>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabla (desplazable en horizontal)">
        <table>
          <caption>Respuestas favorables por puesto</caption>
          <thead>
            <tr>
              <th scope="col">Dimensión</th>
              <th scope="col">Gerentes</th>
              <th scope="col">Contables</th>
              <th scope="col">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {gaps.map((g) => (
              <tr key={g.dimension}>
                <th scope="row">{g.dimension}</th>
                <td>{pct(g.owner_managers_percent)}</td>
                <td>{pct(g.accountants_percent)}</td>
                <td>{points(g.difference_points)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        <strong>Las escalas son fiables</strong>: alfa de Cronbach{" "}
        {analysis.reliability.map((r) => dec(r.cronbach_alpha)).join(", ")} en las tres dimensiones (a partir de 0,70
        se considera aceptable). Solo {analysis.straight_lining} personas respondieron igual a todos los ítems.
      </p>
      <p>
        <strong>Sesgo de aquiescencia</strong>: las preguntas redactadas al revés (
        {analysis.acquiescence.map((a) => a.item).join(", ")}) deberían contradecir al resto de su bloque, pero
        reciben el mismo acuerdo (medias de {analysis.acquiescence.map((a) => dec(a.mean)).join(", ")} sobre 7) y se
        correlacionan en positivo con él. Por eso no se usan como indicadores, y el Pulse pregunta por frecuencias y
        situaciones concretas en lugar de pedir acuerdo.
      </p>
    </div>
  );
}

function QuestionTag({ dimension }: { dimension: string }) {
  const q = questionForPublicDimension(dimension);
  return q ? <span className="tag">Pregunta {q.number}</span> : null;
}

function Cell({ i }: { i: PublicIndicator }) {
  return isAvailable(i) ? (
    <td>
      {pct(i.value_percent!)}
      <small>{int(i.valid_responses)} resp.</small>
    </td>
  ) : (
    <td>{NO_VALID}</td>
  );
}

function Osh({ sheet, indicators }: { sheet: SourceSheet; indicators: PublicIndicator[] }) {
  const pairs = spainVsEurope(indicators);
  return (
    <>
      <p>
        Contexto de condiciones de trabajo de la población ocupada, no de una organización. Porcentajes ponderados de
        respuestas favorables; «No sabe» queda fuera de la base.
      </p>
      <SourceFacts sheet={sheet} />
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabla (desplazable en horizontal)">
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
                  <small>
                    {es.dimension.label} <QuestionTag dimension={es.dimension.id} />
                  </small>
                </th>
                <Cell i={es} />
                <Cell i={eu} />
                <td>{isAvailable(es) && isAvailable(eu) ? points(es.value_percent! - eu.value_percent!) : "—"}</td>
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

function Source({
  data,
  id,
  eyebrow,
  title,
  children,
}: {
  data: PanelData;
  id: string;
  eyebrow: string;
  title: string;
  children: (sheet: SourceSheet, indicators: PublicIndicator[]) => ReactNode;
}) {
  const sheet = data.sources.find((s) => s.source_id === id);
  const indicators = ofSource(data, id);
  return (
    <>
      <p className="eyebrow">{eyebrow}</p>
      <h3>{title}</h3>
      {!sheet ? (
        <p role="status">Esta fuente no forma parte de la exportación del panel.</p>
      ) : sheet.status !== "available" ? (
        <SourceUnavailable sheet={sheet} />
      ) : !indicators.length ? (
        <p role="status">La fuente no declara indicadores.</p>
      ) : (
        children(sheet, indicators)
      )}
    </>
  );
}

function Model({ model }: { model: ModelSummary }) {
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
            {int(m.n)} <small>({m.positives} con exposición declarada)</small>
          </dd>
        </div>
      </dl>
      <p>
        El modelo ({model.selected_model.toLowerCase()}) distingue mejor que el azar, pero de forma moderada: sirve para
        ordenar factores en conjunto, no para valorar a nadie.
      </p>
      {(model.calibration?.worse_than_reference || model.spain.insufficient_sample) && (
        <div className="status-note" role="note" aria-label="Avisos metodológicos del modelo">
          {model.calibration?.worse_than_reference && (
            <p>
              <strong>Calibración</strong>: {model.calibration.notice}
            </p>
          )}
          {model.spain.insufficient_sample ? (
            <p>
              <strong>España</strong>: muestra insuficiente ({model.spain.n} casos, {model.spain.positives} con
              exposición, por debajo del mínimo de {model.min_positives} positivos). No se muestran sus métricas ni se
              extraen conclusiones.
            </p>
          ) : null}
          {model.allowed_reading && <p>{model.allowed_reading}</p>}
        </div>
      )}
      <h4>Factores más asociados y cómo los mide el Pulse</h4>
      <p>
        Importancia por permutación: cuánto empeora el modelo si se desordena ese factor. Los factores que mide el Pulse
        sirven para priorizar sus resultados (ver «Para revisar primero» en Resultados).
      </p>
      <ol className="ranked">
        {top.map((f) => {
          const link = modelLinks.find((l) => l.factor === f.factor);
          return (
            <li key={f.factor}>
              <Bar value={(f.importance / max) * 100} />
              {f.factor}{" "}
              <small>
                (la PR-AUC baja {f.importance.toLocaleString("es-ES", { maximumFractionDigits: 3 })} al desordenarlo)
              </small>
              <small className="model-link">
                {link
                  ? `Lo mide el Pulse: ${link.pulse_questions.join(", ")} (${link.reading.charAt(0).toLowerCase() + link.reading.slice(1, -1)}).`
                  : factorsWithoutPulseQuestion.includes(f.factor)
                    ? "El Pulse no lo pregunta: queda como referencia para el piloto."
                    : "Variable de contexto; no se usa para priorizar el Pulse."}
              </small>
            </li>
          );
        })}
      </ol>
      <p>
        Equidad:{" "}
        {flagged
          ? "hay diferencias entre grupos por encima del margen fijado."
          : "las diferencias de sensibilidad y calibración entre grupos de sexo y edad quedan dentro del margen fijado."}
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

export default function PublicIndicators({
  data = exportedPanel,
  model = exportedModel,
}: {
  data?: PanelData;
  model?: ModelSummary;
}) {
  return (
    <section className="public-indicators">
      <h2>Referencias públicas y evidencia</h2>
      <p>
        {data.note} Sirven para comparar los resultados del Pulse y para decidir qué revisar primero. Las etiquetas
        «Pregunta 1, 2 y 3» indican a qué pregunta de Ethical Strategists responde cada bloque.
      </p>
      <Source data={data} id={MALAYSIA} eyebrow="01 / Cultura ética" title="Pymes de Malasia: percepción de propietarios-gerentes y contables">
        {(sheet, indicators) => <Malaysia sheet={sheet} indicators={indicators} />}
      </Source>
      <hr />
      <Source data={data} id={OSH} eyebrow="02 / Contexto laboral español" title="OSH Pulse 2025: España frente a la UE-27">
        {(sheet, indicators) => <Osh sheet={sheet} indicators={indicators} />}
      </Source>
      <hr />
      <Model model={model} />
    </section>
  );
}
