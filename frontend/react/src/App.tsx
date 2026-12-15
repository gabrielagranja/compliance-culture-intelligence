import Assistant from "./Assistant";
import DotPrompt from "./DotPrompt";
import Home from "./Home";
import PublicIndicators from "./PublicIndicators";
import Results from "./Results";
import Consultancy from "./Consultancy";
import EditorialPhoto from "./EditorialPhoto";
import { Router } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { answerValues, areas, type BaseChanges, campaignQuestions, DONT_KNOW, questionnaire, SENT_TEXT, UNSPECIFIED_AREA } from "./pulseData";
import { api, ApiError, type CustomQuestion, type PulseCampaign } from "./consultancyApi";

// The scale of the company's own questions; strength, as in the official ones, is options 3 and 4.
export const agreementOptions = ["Nada de acuerdo", "Poco de acuerdo", "Bastante de acuerdo", "Totalmente de acuerdo"];
import logo from "../../assets/logos/wordmark-positive.png";
import Methodology from "./Methodology";
const views = [
  "resumen",
  "pulse",
  "resultados",
  "fuentes",
  "asistente",
  "consultoria",
] as const;
type View = (typeof views)[number];
const labels = [
  "Inicio",
  "Responder el Pulse",
  "Resultados",
  "Referencias y modelo",
  "Asistente documental",
  "Consultoría",
];
const descriptions: Record<View, string> = {
  resumen:
    "Cultura ética y de cumplimiento: qué percibe la plantilla y dónde conviene mirar primero.",
  pulse:
    "La vista de la persona empleada: doce preguntas sobre situaciones cotidianas de trabajo. Puedes revisar tus respuestas antes de terminar.",
  resultados:
    "La vista de Compliance: las tres preguntas, qué revisar primero y el detalle de cada dimensión, con respuestas simuladas.",
  fuentes:
    "Encuestas públicas para comparar, lo que revela su análisis y el modelo que ayuda a priorizar.",
  asistente:
    "Consulta las políticas con citas literales y observa qué ocurre cuando falta evidencia.",
  consultoria:
    "El ciclo de consultoría con datos sintéticos: la cartera de cada identidad y los resultados de cada campaña, calculados y protegidos en el servidor.",
};
// 8.1: who each part of the product is for.
const audiences: Record<View, string> = {
  resumen: "Para todos",
  pulse: "Para la persona empleada",
  resultados: "Para Compliance · demostración",
  fuentes: "Para la consultora",
  asistente: "Para la plantilla y Compliance",
  consultoria: "Para Ethical Strategists y la empresa cliente",
};
const valid = (value: string | undefined) => answerValues.includes(value ?? "");
// Hash routes: "#pulse" (older links) and "#/pulse" both resolve to "/pulse".
// The product opens on the workspace sign-in; the public pages keep their own explicit routes.
function viewOf(path: string): View {
  const first = path.split("/")[1] ?? "";
  return views.includes(first as View) ? (first as View) : "consultoria";
}
export default function App() {
  return (
    <Router hook={useHashLocation}>
      <Shell />
    </Router>
  );
}
// "Te falta 1 pregunta" / "Te faltan 3 preguntas".
const pending = (n: number) => (n === 1 ? "Te falta 1 pregunta" : `Te faltan ${n} preguntas`);

// The campaign's anonymous link: only the Pulse of that campaign, with no navigation and no identity.
function SurveyLink({ code }: { code: string }) {
  useEffect(() => {
    document.title = "Encuesta Pulse · Compliance Culture Intelligence";
  }, []);
  return (
    <>
      <header className="brand-header">
        <img className="brand-logo-negative" src={logo} alt="Ethical Strategists" />
        <p>Pulse</p>
      </header>
      <main id="content" tabIndex={-1} data-view="encuesta" className="survey-link">
        <h1 className="workspace-sr-only">Encuesta Pulse</h1>
        <section aria-label="Encuesta">
          <Pulse link={code} />
        </section>

      </main>
    </>
  );
}
// «Metodología»: public, without data or navigation; linked from the footer and from each observation.
function MethodologyPage() {
  useEffect(() => {
    document.title = "Metodología · Compliance Culture Intelligence";
  }, []);
  return (
    <>
      <header className="brand-header">
        <img src={logo} alt="Ethical Strategists" />
        <p>Compliance Culture Intelligence</p>
      </header>
      <main id="content" tabIndex={-1} data-view="metodologia">
        <Methodology />
      </main>
    </>
  );
}
function Shell() {
  const [path] = useHashLocation();
  const view = viewOf(path);
  const survey = /^\/encuesta\/([^/]+)$/.exec(path);
  const methodology = path === "/metodologia";
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (survey || methodology) return;
    document.title =
      labels[views.indexOf(view)] + " · Compliance Culture Intelligence";
    heading.current?.focus();
  }, [view, Boolean(survey), methodology]);
  if (survey) return <SurveyLink code={decodeURIComponent(survey[1])} />;
  if (methodology) return <MethodologyPage />;
  return (
    <>
      <a
        className="skip"
        href="#content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("content")?.focus();
        }}
      >
        Saltar al contenido
      </a>
      {view !== "consultoria" && <header className="brand-header">
        <img className="brand-logo-negative" src={logo} alt="Ethical Strategists" />
        <p>{view === "pulse" ? "Pulse" : "Compliance Culture Intelligence"}</p>
      </header>}
      {view !== "consultoria" && <nav aria-label="Navegación principal">
        {views.map((v, i) => (
          <a
            key={v}
            href={"#/" + v}
            aria-current={view === v ? "page" : undefined}
          >
            <span aria-hidden="true" className="nav-index">
              0{i + 1}
            </span>
            {labels[i]}
          </a>
        ))}
      </nav>}
      <main id="content" tabIndex={-1} data-view={view}>
        {/* The Pulse is for the staff: it carries no demo notice; its practice explains itself. */}
        {view !== "consultoria" && view !== "pulse" && <p className="notice">
          Demostración · Cuestionario en revisión · Utiliza únicamente datos
          ficticios.
        </p>}
        {view !== "consultoria" && <header className="page-heading">
          <p className="eyebrow">
            {audiences[view]} · 0{views.indexOf(view) + 1} / 0{views.length}
          </p>
          <h1 ref={heading} tabIndex={-1}>
            {labels[views.indexOf(view)]}
          </h1>
          <p className="page-intro">{descriptions[view]}</p>
        </header>}
        <section hidden={view !== "pulse"}>
          <Pulse visible={view === "pulse"} />
        </section>
        {view === "resumen" && <Home />}
        {view === "resultados" && (
          <>
            <EditorialPhoto slot="resultados" />
            <Results />
          </>
        )}
        {view === "fuentes" && <PublicIndicators />}
        {view === "asistente" && <Assistant />}
        {view === "consultoria" && <Consultancy />}
      </main>
      {view !== "consultoria" && <footer className="site-footer">
        <div>
          <strong>Compliance Culture Intelligence</strong>
          <p>Prototipo académico · Ethical Strategists</p>
        </div>
        <div className="footer-links">
          <a href="#resumen">Inicio</a>
          <a href="#fuentes">Referencias y modelo</a>
        </div>
      </footer>}
    </>
  );
}
type LiveCampaign = { data: PulseCampaign; send: (body: Record<string, string | number>) => Promise<unknown> };

function closingDate(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
}

// link: the campaign's anonymous link, the only way to answer a campaign; it carries no identity at all.
// Without a link (#/pulse) the Pulse is a practice: it never asks the API for a campaign and never
// sends or stores anything, whoever opens it and whatever campaign is open.
// preview: the consultancy's look at a campaign's questionnaire; it never asks for a live campaign,
// so it can never send a response on anyone's behalf.
export function Pulse({
  visible = true,
  link,
  preview,
}: {
  visible?: boolean;
  link?: string;
  // notice: the privacy notice the staff reads; start: where the consultant's preview opens (welcome,
  // first part or closing screen). Neither exists outside the preview.
  preview?: { company: string; logo?: string | null; campaign: string; welcome?: string; closes_on?: string | null; custom_questions?: CustomQuestion[]; base_changes?: BaseChanges;
    notice?: string; start?: 0 | 1 | 5 } & Partial<Record<"introduction" | "open_question" | "thanks", string | null>>;
}) {
  const [step, setStep] = useState<number>(preview?.start ?? 0),
    [area, setArea] = useState(""),
    [answers, setAnswers] = useState<Record<string, string>>({}),
    [comment, setComment] = useState(""),
    [ownAnswers, setOwnAnswers] = useState<Record<string, string>>({}),
    [attempted, setAttempted] = useState(false),
    [live, setLive] = useState<LiveCampaign | null>(null),
    // A link that answers no open campaign must say so: it never falls back to a local practice.
    [linkError, setLinkError] = useState(""),
    [sendError, setSendError] = useState(""),
    [sending, setSending] = useState(false),
    // Whether the last completed journey was really stored: the closing text must never call a
    // local practice a response, nor a stored response a practice.
    [sent, setSent] = useState(false);
  // The preview lives in the workspace while the public Pulse stays mounted: its fields need their own ids.
  const ids = preview ? "preview-" : "";
  // Only a campaign's link loads that campaign and answers it anonymously. The practice and the
  // consultancy preview never ask the API for a campaign, so they can never send a response.
  useEffect(() => {
    if (!visible || step !== 0 || preview || !link) return;
    let active = true;
    api.pulseLink(link).then(
      (data) => active && (setLinkError(""), setLive({ data, send: (body) => api.answerPulseLink(link, body) })),
      (err: unknown) =>
        active &&
        (setLive(null),
        setLinkError(
          err instanceof ApiError && err.status === 404
            ? "Este enlace no corresponde a ninguna campaña abierta. Puede que la campaña ya se haya cerrado."
            : "No se ha podido cargar la encuesta. Inténtalo de nuevo más tarde.",
        )),
    );
    return () => {
      active = false;
    };
    // Only when the Pulse is shown; never mid-questionnaire.
  }, [visible]);
  // Save and resume (#70): only for a campaign's link, in this browser tab (sessionStorage), never on the server and
  // never tied to a person. It is cleared on sending and disappears when the tab closes, so a shared device keeps nothing.
  const storageKey = link && !preview ? `cci.pulse.answers.${link}` : null;
  const [restored, setRestored] = useState(false);
  const [resumed, setResumed] = useState(false);
  useEffect(() => {
    if (!storageKey || !live || restored) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
      const strings = (o: unknown): Record<string, string> =>
        Object.fromEntries(Object.entries((o ?? {}) as Record<string, unknown>).filter(([, v]) => typeof v === "string")) as Record<string, string>;
      if (saved && typeof saved.step === "number" && saved.step >= 1 && saved.step <= 4) {
        setArea(typeof saved.area === "string" ? saved.area : "");
        setAnswers(strings(saved.answers));
        setOwnAnswers(strings(saved.own));
        setComment(typeof saved.comment === "string" ? saved.comment : "");
        setStep(saved.step);
        setResumed(true);
      }
    } catch {
      // A damaged or blocked storage just means starting over.
    }
    setRestored(true);
  }, [live]);
  useEffect(() => {
    if (!storageKey || !restored || step < 1 || step > 4) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ step, area, answers, own: ownAnswers, comment }));
    } catch {
      // Blocked storage: the journey still works, it just cannot be resumed.
    }
  }, [step, area, answers, ownAnswers, comment, restored]);
  const areaOptions = live ? live.data.areas : areas;
  // Texts the consultancy rewrote for this campaign; otherwise the official ones.
  const custom = live?.data ?? preview;
  const introduction = custom?.introduction || questionnaire.introduction;
  const openQuestion = custom?.open_question || questionnaire.openQuestion.text;
  const thanks = custom?.thanks || "";
  // The company's own questions, after the official twelve: scale ones are required like those.
  const own = custom?.custom_questions ?? [];
  // The official questions of this campaign: its rewritten wording, without the ones it removed.
  const base = campaignQuestions(custom?.base_changes);
  const missingOwn = own.filter((q) => q.kind === "escala" && !valid(ownAnswers[q.id]));
  // The staff sees the company as the workspace names it, without the demo's "(ficticia)".
  const liveCompany = live ? live.data.company.name.replace(/ \(ficticia.*\)$/, "") : "";
  const companyName = live ? liveCompany : preview ? preview.company : "tu empresa";
  const heading = useRef<HTMLHeadingElement>(null),
    error = useRef<HTMLDivElement>(null);
  const questions = base.filter((q) => q.part === step);
  const missing = questions.filter((q) => !valid(answers[q.id]));
  const invalidArea = area !== UNSPECIFIED_AREA && !areaOptions.some((a) => a.id === area);
  // Progress over the real total of this campaign: the base questions, the company's own ones and the
  // optional open question. An open answer counts once something is written.
  const totalQuestions = base.length + own.length + 1;
  const answeredQuestions =
    base.filter((q) => valid(answers[q.id])).length +
    own.filter((q) => (ownAnswers[q.id] ?? "").trim()).length +
    (comment.trim() ? 1 : 0);
  const progressText = `${answeredQuestions} de ${totalQuestions} preguntas respondidas`;
  const errorText = attempted
    ? step === 0 && invalidArea
      ? "Elige tu área."
      : step >= 1 && step <= 3 && missing.length
        ? `${pending(missing.length)}. Si no lo tienes claro, elige «${questionnaire.dontKnowLabel}».`
        : step === 4 && missingOwn.length
          ? `${pending(missingOwn.length)} de ${companyName}. Si no lo tienes claro, elige «${questionnaire.dontKnowLabel}».`
          : ""
    : "";
  // Takes the person to the first unanswered question of the step, from the error message.
  function goToMissing() {
    const first = step === 4 ? missingOwn[0] : missing[0];
    if (first) document.querySelector<HTMLInputElement>(`#${ids}q-${first.id} input`)?.focus();
  }
  function go(next: number) {
    setAttempted(false);
    setStep(next);
  }
  // The preview sits next to the editor: it never takes the focus when it appears, only when the consultant
  // moves through it.
  const shownOnce = useRef(false);
  useEffect(() => {
    if (!shownOnce.current) {
      shownOnce.current = true;
      if (preview) return;
    }
    heading.current?.focus();
  }, [step]);
  useEffect(() => {
    if (errorText) error.current?.focus();
  }, [attempted]);
  // A failed submission takes the focus, so it is heard and the person can retry from there.
  const sendAlert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sendError) sendAlert.current?.focus();
  }, [sendError]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setAttempted(true);
    if (
      (step === 0 && invalidArea) ||
      (step >= 1 && step <= 3 && missing.length) ||
      (step === 4 && missingOwn.length)
    )
      return;
    if (step === 4) {
      if (base.some((q) => !valid(answers[q.id]))) {
        go(1);
        return;
      }
      if (live) {
        setSending(true);
        setSendError("");
        try {
          await live.send({
            campaign: live.data.campaign.id,
            area,
            // The version this person saw: a newer one published meanwhile does not change what they answer.
            ...(typeof live.data.version === "number" ? { version: live.data.version } : {}),
            // Only the questions this campaign asks.
            ...Object.fromEntries(base.map((q) => [q.id, answers[q.id]])),
            ...(comment.trim() ? { comment } : {}),
            // Only the company's own questions of this campaign; an empty open answer is not sent.
            ...Object.fromEntries(own.map((q) => [q.id, ownAnswers[q.id] ?? ""]).filter(([, value]) => value.trim())),
          });
        } catch (err) {
          // Nothing was stored: the answers stay on screen so the person can try again.
          setSendError(
            err instanceof ApiError && err.status === 404
              ? "La encuesta se ha cerrado y ya no admite respuestas. Tu respuesta no se ha guardado."
              : err instanceof ApiError && err.status === 422
                ? "No se ha podido enviar: alguna respuesta no es válida. Revisa tus respuestas y vuelve a intentarlo."
                : "No se ha podido enviar tu respuesta. Tus respuestas siguen aquí: comprueba la conexión y vuelve a intentarlo.",
          );
          return;
        } finally {
          setSending(false);
        }
      }
      if (storageKey) {
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          // Nothing saved, nothing to clear.
        }
      }
      setSent(Boolean(live));
      setArea("");
      setAnswers({});
      setComment("");
      setOwnAnswers({});
    }
    go(step + 1);
  }
  if (link && !live && !linkError) return <p role="status">Cargando la encuesta…</p>;
  if (linkError)
    return (
      <div className="pulse-link-error">
        <h2 className="accent-heading">Encuesta no disponible</h2>
        <p role="alert">{linkError}</p>
        <p>Si crees que es un error, pide el enlace actualizado a quien te lo envió.</p>
      </div>
    );
  return (
    <>
      {/* Outside the frame of what the staff sees, on every screen: only the consultancy reads this notice. */}
      {preview && (
        <div className="pulse-preview-notice" role="note">
          <span className="pulse-preview-tag" aria-hidden="true">No lo ve la plantilla</span>
          <p>
            Vista previa para la consultora: sin envío ni almacenamiento. Las áreas son de ejemplo; cada persona
            verá las de su empresa.
          </p>
        </div>
      )}
      <p className="eyebrow pulse-progress-label" hidden={step === 0}>
        {step === 5 ? (sent || preview ? "Respuesta enviada" : "Prueba completada") : progressText}
      </p>
      <progress
        className="pulse-progress"
        hidden={step === 0}
        max={totalQuestions}
        value={step === 5 ? totalQuestions : answeredQuestions}
        aria-label="Preguntas respondidas"
        aria-valuetext={step === 5 ? undefined : progressText}
      />
      {storageKey && step >= 1 && step <= 4 && (
        <p className="fine-print pulse-saved-note">
          {resumed ? "Has retomado la encuesta donde la dejaste. " : ""}
          Tus respuestas se guardan solo en esta pestaña de tu navegador, sin tu nombre. Se borran al enviar o al cerrar la pestaña.
        </p>
      )}
      {/* The journey's steps: the area comes first, then the three parts and the last step. */}
      {step >= 1 && step <= 4 && (
        <ol className="pulse-steps" aria-label="Pasos de la encuesta">
          {["Área", "Parte 1", "Parte 2", "Parte 3", "Último paso"].map((label, i) => (
            <li
              key={label}
              className={i < step ? "done" : i === step ? "current" : undefined}
              aria-current={i === step ? "step" : undefined}
            >
              <span className="pulse-step-mark" aria-hidden="true">{i < step ? "✓" : i + 1}</span>
              {label}
              {i < step && <span className="workspace-sr-only"> (hecho)</span>}
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={submit} noValidate className={step === 0 ? "pulse-landing-form" : "pulse-step"}>
        {sendError && <div ref={sendAlert} role="alert" tabIndex={-1}>{sendError}</div>}
        {errorText && (
          <div ref={error} role="alert" tabIndex={-1}>
            {errorText}
            {step >= 1 && step <= 4 && (
              <>
                {" "}
                <button type="button" className="text-button" onClick={goToMissing}>
                  Ir a la primera pendiente
                </button>
              </>
            )}
          </div>
        )}
        {step !== 0 && (
        <h2 ref={heading} tabIndex={-1} >
          {step === 4
              ? "Último paso"
              : step === 5
                ? sent || preview ? "Gracias por tu respuesta" : "Gracias por probar el Pulse"
                : `Parte ${step} de 3`}
        </h2>
        )}
        {step === 0 && (
          <div className="pulse-welcome">
            <div className="pulse-welcome-frame">
            {/* Top banner: the photo approved for the Pulse start, without Dot for now (Gabriela, 12-12-2026). */}
            <div className="pulse-banner">
              <EditorialPhoto slot="pulse" caption={false} />
              {/* Customisation area requested by the client (REQ-29): the company's logo, when it has one, and
                  its name. No placeholder pretends a logo exists. */}
              <div className="pulse-brand">
                {(live ? live.data.company.logo : preview?.logo) && (
                  <img className="pulse-brand-logo" src={(live ? live.data.company.logo : preview?.logo)!} alt={`Logo de ${companyName}`} />
                )}
                <strong>{live ? liveCompany : preview ? preview.company : "Tu empresa"}</strong>
              </div>
            </div>
            <div className="pulse-welcome-body">
            <div className="pulse-welcome-intro">
            <h2 ref={heading} tabIndex={-1} className="accent-heading display">Tu voz importa.</h2>
            <p className="landing-lead">
              {base.length} preguntas sobre cómo vivimos la cultura de cumplimiento en el día a día
              {own.length > 0 ? `, y ${own.length} más de ${companyName}.` : "."}
            </p>
            {/* At the top, before starting: a short tip in text, always visible. */}
            <DotPrompt title="Antes de empezar" dismissible={false}>
              <p>
                Piensa en situaciones reales de tu día a día: tu experiencia es lo que cuenta. Si alguna pregunta
                no encaja con tu trabajo, puedes elegir «{questionnaire.dontKnowLabel}».
              </p>
            </DotPrompt>
            {!live && !preview && <p className="dashboard-meta"><span>Práctica sin envío</span></p>}
            {(live?.data.welcome || preview?.welcome) && (
              <p className="pulse-campaign-welcome">{live?.data.welcome || preview?.welcome}</p>
            )}
            <p className="pulse-welcome-text">{introduction}</p>
            {(live?.data.closes_on || preview?.closes_on) && (
              <p className="fine-print">Puedes responder hasta el {closingDate((live?.data.closes_on || preview?.closes_on)!)}.</p>
            )}
            </div>
            <div className="pulse-welcome-start">
            {preview ? (
              preview.notice && (
                <p className="notice" role="note">
                  <strong>Tu respuesta es anónima.</strong> {preview.notice}
                </p>
              )
            ) : live ? (
              <p className="notice" role="note">
                <strong>Tu respuesta es anónima.</strong> {live.data.notice}
              </p>
            ) : (
              <p className="notice" role="note">
                <strong>Modo práctica.</strong> No se envía ni se registra ninguna respuesta en ninguna campaña.
                Para responder la encuesta de tu empresa, usa el enlace o el código QR de tu campaña. No
                introduzcas nombres ni información real.
              </p>
            )}
            <label htmlFor={`${ids}area`}>Tu área</label>
            <p className="pulse-area-help" id={`${ids}area-help`}>
              Solo sirve para comparar resultados entre áreas. Si prefieres no indicarla, tus respuestas cuentan en el total de la empresa pero no en ningún área.
            </p>
            <select
              id={`${ids}area`}
              aria-describedby={`${ids}area-help`}
              value={area}
              aria-invalid={attempted && invalidArea}
              onChange={(e) => setArea(e.target.value)}
            >
              <option value="">Elige tu área</option>
              {areaOptions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
              <option value={UNSPECIFIED_AREA}>Prefiero no indicarlo</option>
            </select>
            <button type="submit" className="button-primary" disabled={sending}>Empezar la encuesta <span aria-hidden="true">→</span></button>
            </div>
            </div>
            </div>
          </div>
        )}
        {step >= 1 && step <= 3 && (
          <>
            <p className="pulse-step-intro">
              Elige la opción que mejor describa tu experiencia. Las opciones van de menos a más; si no lo tienes
              claro, elige «{questionnaire.dontKnowLabel}».
            </p>
            {questions.map((q) => (
              <div className="pulse-q" key={q.id}>
              <p className="pulse-q-number" aria-hidden="true">
                Pregunta {base.indexOf(q) + 1} de {base.length}
              </p>
              <fieldset
                id={`${ids}q-${q.id}`}
                aria-invalid={attempted && !valid(answers[q.id])}
              >
                <legend>{q.text}</legend>
                {[...q.options.map((label, i) => [String(i + 1), label]), [DONT_KNOW, questionnaire.dontKnowLabel]].map(
                  ([value, label]) => (
                    <label
                      className={value === DONT_KNOW ? "choice dont-know" : "choice"}
                      key={value}
                    >
                      <input
                        type="radio"
                        name={q.id}
                        value={value}
                        checked={answers[q.id] === value}
                        onChange={() =>
                          setAnswers((prev) => ({ ...prev, [q.id]: value }))
                        }
                      />
                      {label}
                    </label>
                  ),
                )}
              </fieldset>
              </div>
            ))}
          </>
        )}
        {step === 4 && (
          <>
            <p className="pulse-step-intro">
              Has respondido las {base.length} preguntas.{" "}
              {own.length > 0
                ? `Antes de enviar, responde las preguntas de ${companyName} y, si quieres, añade un comentario.`
                : "Antes de enviar, puedes añadir un comentario."}
            </p>
            {own.length > 0 && (
              <section className="pulse-own" aria-labelledby={`${ids}own-title`}>
                <h3 id={`${ids}own-title`}>Preguntas de {companyName}</h3>
                {own.map((q) =>
                  q.kind === "escala" ? (
                    <fieldset key={q.id} id={`${ids}q-${q.id}`} aria-invalid={attempted && !valid(ownAnswers[q.id])}>
                      <legend>{q.text}</legend>
                      {[...agreementOptions.map((label, i) => [String(i + 1), label]), [DONT_KNOW, questionnaire.dontKnowLabel]].map(([value, label]) => (
                        <label className={value === DONT_KNOW ? "choice dont-know" : "choice"} key={value}>
                          <input
                            type="radio"
                            name={`${ids}${q.id}`}
                            value={value}
                            checked={ownAnswers[q.id] === value}
                            onChange={() => setOwnAnswers((prev) => ({ ...prev, [q.id]: value }))}
                          />
                          {label}
                        </label>
                      ))}
                    </fieldset>
                  ) : (
                    <div key={q.id}>
                      <label htmlFor={`${ids}${q.id}`}>{q.text} (Opcional)</label>
                      <textarea
                        id={`${ids}${q.id}`}
                        maxLength={600}
                        value={ownAnswers[q.id] ?? ""}
                        onChange={(e) => setOwnAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      />
                    </div>
                  ),
                )}
                <p className="fine-print">Evita nombres y detalles que permitan identificar a alguien.</p>
              </section>
            )}
            <label htmlFor={`${ids}comment`}>
              {openQuestion} (Opcional)
            </label>
            <textarea
              id={`${ids}comment`}
              maxLength={questionnaire.openQuestion.max_length}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              aria-describedby={`${ids}comment-help`}
            />
            <p id={`${ids}comment-help`}>
              {questionnaire.openQuestion.notice} Máximo{" "}
              {questionnaire.openQuestion.max_length} caracteres.{" "}
              {live || preview
                ? "Evita nombres o detalles que permitan identificar a alguien."
                : "Usa un ejemplo inventado y evita detalles identificativos."}
            </p>
          </>
        )}
        {step === 5 ? (
          <div className="pulse-thanks">
            <span className="pulse-thanks-icon" aria-hidden="true">✓</span>
            {(sent || preview) && thanks && <p className="pulse-campaign-welcome">{thanks}</p>}
            <p>
              {/* The preview shows the very text the staff reads; its notice above says nothing was sent. */}
              {sent || preview
                ? SENT_TEXT
                : "Era una prueba local: las respuestas se han borrado y no se ha enviado información."}
            </p>
            {/* After a real answer there is nothing to go back to: no invitation to answer twice. */}
            {!sent && (
              <button type="button" className="pulse-nav-back" onClick={() => go(0)}>
                Volver a probar
              </button>
            )}
          </div>
        ) : step !== 0 ? (
          <div className="actions pulse-nav">
            {step > 0 && (
              <button type="button" className="pulse-nav-back" onClick={() => go(step - 1)}>
                Anterior
              </button>
            )}
            <button type="submit" className="pulse-nav-next" disabled={sending}>
              {step === 4
                ? live ? (sending ? "Enviando…" : "Enviar respuesta anónima") : "Finalizar la prueba"
                : step === 3 ? "Revisar y enviar" : "Siguiente"}
            </button>
          </div>
        ) : null}
      </form>
    </>
  );
}
