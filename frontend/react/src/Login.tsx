import { useEffect, useRef, useState, type FormEvent } from "react";
import type { DemoUser } from "./consultancyApi";
import EditorialPhoto from "./EditorialPhoto";
import { NO_PASSWORD_NOTICE, profileName } from "./profileName";
import logo from "../../assets/logos/wordmark-positive.png";

// Demo access screen. It only chooses one of the demo profiles: the API has no real authentication yet
// (H22), so there is no password field and the screen warns that the access has no password and must
// not be used with real data. Employees are not offered: they answer the survey from their campaign's
// link or QR.

export default function Login({ users, onSignIn }: { users: DemoUser[]; onSignIn: (id: string) => void }) {
  const [choice, setChoice] = useState("");
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const chosen = users.find((u) => u.id === choice);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!chosen) return setError("Selecciona tu perfil para continuar.");
    onSignIn(chosen.id);
  };
  return (
    <section className="workspace-login" aria-labelledby="login-title">
      <div className="workspace-login-panel">
        <img className="workspace-login-logo" src={logo} alt="Ethical Strategists" />
        <p className="workspace-product">Compliance Culture Intelligence</p>
        <h1 id="login-title" ref={heading} tabIndex={-1}>Escuchar para fortalecer la cultura ética.</h1>
        <p className="workspace-login-lead">Comprende cómo las personas perciben las condiciones de su trabajo que facilitan o dificultan hacer lo correcto.</p>
        <ol className="workspace-login-steps" aria-label="Escucha, comprende y actúa">
          <li><strong>Escucha</strong> Personaliza la encuesta para cada empresa y recoge cómo perciben las personas su entorno de trabajo.</li>
          <li><strong>Comprende</strong> Explora esas percepciones a través de ocho dimensiones de cultura ética.</li>
          <li><strong>Actúa</strong> Revisa los hallazgos y define próximos pasos con cada empresa.</li>
        </ol>
        <form onSubmit={submit} noValidate>
          <label htmlFor="login-user">Selecciona tu perfil</label>
          <select
            id="login-user"
            value={choice}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "login-error login-note" : "login-note"}
            onChange={(e) => { setChoice(e.target.value); setError(""); }}
          >
            <option value="">Elige cómo quieres acceder</option>
            {users.map((u) => <option key={u.id} value={u.id}>{profileName(u)}</option>)}
          </select>
          {error && <p id="login-error" className="workspace-login-error" role="alert">{error}</p>}
          <button type="submit" className="button button-primary">Acceder a la plataforma <span aria-hidden="true">→</span></button>
          <p id="login-note" className="workspace-login-demo">{NO_PASSWORD_NOTICE}</p>
        </form>
        <p className="workspace-login-survey">
          <strong>¿Cómo participan las personas?</strong> La encuesta se comparte con la plantilla mediante un enlace o código QR. Las personas responden sin crear una cuenta.
        </p>
        <p className="workspace-login-footer"><span className="workspace-login-footer-topics">Ayuda · Metodología · Privacidad · Accesibilidad</span><br />Una solución de Ethical Strategists · © Ethical Strategists</p>
      </div>
      <div className="workspace-login-visual">
        <EditorialPhoto slot="cartera" />
      </div>
    </section>
  );
}
