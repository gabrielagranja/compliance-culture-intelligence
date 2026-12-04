import Assistant from "./Assistant";
import DotPrompt from "./DotPrompt";
import PublicIndicators from "./PublicIndicators";
import Results from "./Results";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { answerValues, areas, DONT_KNOW, questionnaire } from "./pulseData";
import logo from "../../assets/logos/wordmark-positive.png";
const views = [
  "resumen",
  "pulse",
  "resultados",
  "fuentes",
  "asistente",
] as const;
type View = (typeof views)[number];
const labels = [
  "Resumen",
  "Responder el Pulse",
  "Resultados",
  "Fuentes de datos",
  "Asistente documental",
];
const descriptions: Record<View, string> = {
  resumen:
    "Elige un recorrido para explorar la cultura ética de una organización ficticia.",
  pulse:
    "Reflexiona sobre situaciones cotidianas de trabajo. Puedes revisar tus respuestas antes de terminar.",
  resultados:
    "Compara las dimensiones y abre cada indicador para conocer su base de cálculo.",
  fuentes:
    "Consulta los indicadores agregados de las encuestas públicas, su procedencia y su alcance, y los factores del modelo.",
  asistente:
    "Explora cómo se documenta una respuesta y qué ocurre cuando falta evidencia.",
};
const valid = (value: string | undefined) => answerValues.includes(value ?? "");
function route(): View {
  const value = location.hash.slice(1);
  return views.includes(value as View) ? (value as View) : "resumen";
}
export default function App() {
  const [view, setView] = useState<View>(route);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const update = () => setView(route());
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  useEffect(() => {
    document.title =
      labels[views.indexOf(view)] + " · Compliance Culture Intelligence";
    heading.current?.focus();
  }, [view]);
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
      <header>
        <img src={logo} alt="Ethical Strategists" />
        <p>Compliance Culture Intelligence</p>
      </header>
      <nav aria-label="Navegación principal">
        {views.map((v, i) => (
          <a
            key={v}
            href={"#" + v}
            aria-current={view === v ? "page" : undefined}
          >
            <span aria-hidden="true" className="nav-index">
              0{i + 1}
            </span>
            {labels[i]}
          </a>
        ))}
      </nav>
      <main id="content" tabIndex={-1}>
        <p className="notice">
          Demostración · Cuestionario en revisión · Utiliza únicamente datos
          ficticios.
        </p>
        <header className="page-heading">
          <p className="eyebrow">
            Cuaderno de cultura ética · 0{views.indexOf(view) + 1} / 05
          </p>
          <h1 ref={heading} tabIndex={-1}>
            {labels[views.indexOf(view)]}
          </h1>
          <p className="page-intro">{descriptions[view]}</p>
        </header>
        <section hidden={view !== "pulse"}>
          <Pulse />
        </section>
        {view === "resumen" && (
          <section className="overview">
            <p className="eyebrow">De la escucha a la acción</p>
            <h2>¿Cómo se vive la ética en el trabajo?</h2>
            <p>
              Explora las doce preguntas del Pulse de Ethical Strategists,
              organizadas en las ocho dimensiones de Kaptein. Versión{" "}
              {questionnaire.version}, pendiente de la prueba previa con
              personas reales.
            </p>
            <DotPrompt pose="original" title="Observa, pregunta, contrasta, actúa.">
              <p>
                ¿Qué estaríamos incentivando si aceptamos una excepción «solo
                esta vez»? El Pulse no busca respuestas correctas: ayuda a ver
                dónde los valores declarados y las decisiones diarias se
                encuentran, y dónde no.
              </p>
            </DotPrompt>
            <a className="button" href="#pulse">
              Probar el Pulse
            </a>
            <a className="secondary-link" href="#resultados">
              Explorar resultados →
            </a>
            <p>
              La demostración no envía ni conserva tus respuestas al finalizar o
              recargar.
            </p>
          </section>
        )}
        {view === "resultados" && <Results />}
        {view === "fuentes" && <PublicIndicators />}
        {view === "asistente" && <Assistant />}
      </main>
      <footer className="site-footer">
        <div>
          <strong>Compliance Culture Intelligence</strong>
          <p>Prototipo académico · Ethical Strategists</p>
        </div>
        <div className="footer-links">
          <a href="#resumen">Inicio</a>
          <a href="#fuentes">Fuentes de datos</a>
        </div>
      </footer>
    </>
  );
}
export function Pulse() {
  const [step, setStep] = useState(0),
    [area, setArea] = useState(""),
    [answers, setAnswers] = useState<Record<string, string>>({}),
    [comment, setComment] = useState(""),
    [attempted, setAttempted] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null),
    error = useRef<HTMLDivElement>(null);
  const questions = questionnaire.questions.slice((step - 1) * 4, step * 4);
  const missing = questions.filter((q) => !valid(answers[q.id]));
  const invalidArea = !areas.some((a) => a.id === area);
  const errorText = attempted
    ? step === 0 && invalidArea
      ? "Selecciona un área ficticia."
      : step >= 1 && step <= 3 && missing.length
        ? `Faltan ${missing.length} respuestas. Selecciona una opción o «No lo sé».`
        : ""
    : "";
  function go(next: number) {
    setAttempted(false);
    setStep(next);
  }
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  useEffect(() => {
    if (errorText) error.current?.focus();
  }, [attempted]);
  function submit(e: FormEvent) {
    e.preventDefault();
    setAttempted(true);
    if (
      (step === 0 && invalidArea) ||
      (step >= 1 && step <= 3 && missing.length)
    )
      return;
    if (step === 4) {
      if (questionnaire.questions.some((q) => !valid(answers[q.id]))) {
        go(1);
        return;
      }
      setArea("");
      setAnswers({});
      setComment("");
    }
    go(step + 1);
  }
  return (
    <>
      <p className="eyebrow">
        {step === 5
          ? "Recorrido completado"
          : Object.keys(answers).length + " de 12 preguntas respondidas"}
      </p>
      <progress
        max={12}
        value={step === 5 ? 12 : Object.keys(answers).length}
        aria-label="Preguntas respondidas"
      />
      <form onSubmit={submit} noValidate>
        {errorText && (
          <div ref={error} role="alert" tabIndex={-1}>
            {errorText}
          </div>
        )}
        <h2 ref={heading} tabIndex={-1}>
          {step === 0
            ? "Antes de empezar"
            : step === 4
              ? "Revisa tu recorrido"
              : step === 5
                ? "Gracias por probar el Pulse"
                : `Bloque ${step} de 3`}
        </h2>
        {step === 0 && (
          <>
            <p>{questionnaire.introduction}</p>
            <p>
              Solo prueba local: sin envío ni almacenamiento. No introduzcas
              nombres ni información real.
            </p>
            <DotPrompt pose="acompana" title="Antes de responder">
              <p>
                Piensa en situaciones concretas de tu día a día, no en lo que
                debería pasar. Si una pregunta no se aplica a tu trabajo, «
                {questionnaire.dontKnowLabel}» también es una respuesta válida.
              </p>
            </DotPrompt>
            <label htmlFor="area">Área ficticia</label>
            <select
              id="area"
              value={area}
              aria-invalid={attempted && invalidArea}
              onChange={(e) => setArea(e.target.value)}
            >
              <option value="">Selecciona un área</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </>
        )}
        {step >= 1 && step <= 3 && (
          <>
            <p>
              Las opciones van de menos a más. No hay respuestas buenas ni
              malas; «{questionnaire.dontKnowLabel}» también es una respuesta
              válida.
            </p>
            {questions.map((q) => (
              <fieldset
                key={q.id}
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
            ))}
          </>
        )}
        {step === 4 && (
          <>
            <p>
              Has respondido las doce preguntas. Puedes volver para revisarlas.
            </p>
            <label htmlFor="comment">
              {questionnaire.openQuestion.text} (Opcional)
            </label>
            <textarea
              id="comment"
              maxLength={questionnaire.openQuestion.max_length}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              aria-describedby="comment-help"
            />
            <p id="comment-help">
              {questionnaire.openQuestion.notice} Máximo{" "}
              {questionnaire.openQuestion.max_length} caracteres. Usa un ejemplo
              inventado y evita detalles identificativos.
            </p>
          </>
        )}
        {step === 5 ? (
          <>
            <p>
              Las respuestas de prueba se han borrado. No se ha enviado
              información.
            </p>
            <button type="button" onClick={() => go(0)}>
              Volver a probar
            </button>
          </>
        ) : (
          <div className="actions">
            {step > 0 && (
              <button type="button" onClick={() => go(step - 1)}>
                Volver
              </button>
            )}
            <button type="submit">
              {step === 4 ? "Finalizar la prueba" : "Continuar"}
            </button>
          </div>
        )}
      </form>
    </>
  );
}
