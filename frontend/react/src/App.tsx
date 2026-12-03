import { useEffect, useRef, useState, type FormEvent } from "react";
import questionnaire from "./questionnaire.json";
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
const options = ["1", "2", "3", "4", "5", "unknown"];
const valid = (value: string | undefined) => options.includes(value ?? "");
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
      <a className="skip" href="#content">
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
            {labels[i]}
          </a>
        ))}
      </nav>
      <main id="content">
        <p className="notice">
          Demostración · Cuestionario en revisión · Utiliza únicamente datos
          ficticios.
        </p>
        <h1 ref={heading} tabIndex={-1}>
          {labels[views.indexOf(view)]}
        </h1>
        <section hidden={view !== "pulse"}>
          <Pulse />
        </section>
        {view === "resumen" && (
          <section>
            <p className="eyebrow">De la escucha a la acción</p>
            <h2>Una pregunta abre una perspectiva.</h2>
            <p>
              Explora doce afirmaciones propias inspiradas en las ocho
              dimensiones de Kaptein. Este borrador no es una escala validada.
            </p>
            <a className="button" href="#pulse">
              Probar el Pulse
            </a>
            <p>
              La demostración no envía ni conserva tus respuestas al finalizar o
              recargar.
            </p>
          </section>
        )}
        {view === "resultados" && (
          <section>
            <h2>Integración de resultados pendiente</h2>
            <p>
              El panel React se conectará a resultados agregados validados en la
              etapa 4. La demostración anterior continúa disponible por
              separado.
            </p>
            <p>
              Cada indicador mostrará fuente, periodo, numerador, denominador y
              limitaciones. Los datos públicos y el Pulse conservarán sus
              poblaciones separadas.
            </p>
          </section>
        )}
        {view === "fuentes" && (
          <section>
            <h2>Cada fuente, en su contexto</h2>
            <h3>Malasia</h3>
            <p>
              Base de indicadores de cultura ética. Sus participantes no
              representan a la plantilla de una empresa española.
            </p>
            <h3>OSH Pulse 2025</h3>
            <p>
              Contexto de condiciones de trabajo en España. El ETL incorpora
              indicadores ponderados; su integración visual está pendiente.
            </p>
          </section>
        )}
        {view === "asistente" && (
          <section>
            <h2>Consultar con referencias</h2>
            <p>
              El servicio documental todavía no está conectado. Cuando esté
              disponible, mostrará citas y se abstendrá si falta evidencia.
            </p>
            <label htmlFor="query">Pregunta sobre una política</label>
            <textarea id="query" disabled />
            <button disabled>Consultar · Próximamente</button>
          </section>
        )}
      </main>
      <footer>Prototipo académico · Ethical Strategists</footer>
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
  const invalidArea = !questionnaire.areas.some((a) => a.id === area);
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
      <progress
        max={12}
        value={step === 5 ? 12 : Object.keys(answers).length}
        aria-label="Afirmaciones respondidas"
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
            <p>
              Solo prueba local: sin envío ni almacenamiento. No introduzcas
              nombres ni información real.
            </p>
            <label htmlFor="area">Área ficticia</label>
            <select
              id="area"
              value={area}
              aria-invalid={attempted && invalidArea}
              onChange={(e) => setArea(e.target.value)}
            >
              <option value="">Selecciona un área</option>
              {questionnaire.areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </>
        )}
        {step >= 1 && step <= 3 && (
          <>
            <p>1: totalmente en desacuerdo · 5: totalmente de acuerdo.</p>
            {questions.map((q) => (
              <fieldset
                key={q.id}
                aria-invalid={attempted && !valid(answers[q.id])}
              >
                <legend>{q.text}</legend>
                {options.map((value) => (
                  <label className="choice" key={value}>
                    <input
                      type="radio"
                      name={q.id}
                      value={value}
                      checked={answers[q.id] === value}
                      onChange={() =>
                        setAnswers((prev) => ({ ...prev, [q.id]: value }))
                      }
                    />
                    {value === "unknown" ? "No lo sé" : value}
                  </label>
                ))}
              </fieldset>
            ))}
          </>
        )}
        {step === 4 && (
          <>
            <p>
              Has respondido las doce afirmaciones. Puedes volver para
              revisarlas.
            </p>
            <label htmlFor="comment">
              ¿Qué te ayudaría a hacer lo correcto? (Opcional)
            </label>
            <textarea
              id="comment"
              maxLength={600}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              aria-describedby="comment-help"
            />
            <p id="comment-help">
              Máximo 600 caracteres. Usa un ejemplo inventado y evita detalles
              identificativos. El Pulse no es un canal de denuncias.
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
