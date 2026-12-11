import { useEffect, useRef, useState, type FormEvent } from "react";
import type { DemoUser } from "./consultancyApi";
import EditorialPhoto from "./EditorialPhoto";
import logo from "../../assets/logos/wordmark-positive.png";

// Demo access screen. It only chooses a fictitious identity: the API has no real authentication yet (H22),
// so there is no password field and nothing here pretends to be a production sign-in. Employees are not
// offered: they never sign in, they answer the Pulse from their campaign's link or QR.
const roles: Partial<Record<DemoUser["role"], { name: string; access: string }>> = {
  consultor: { name: "Consultoría", access: "Cartera asignada: campañas, análisis, hallazgos, planes e informes." },
  corporativo: { name: "Empresa cliente", access: "Portal de solo lectura con lo publicado para su empresa." },
};

export default function Login({ users, onSignIn }: { users: DemoUser[]; onSignIn: (id: string) => void }) {
  const [choice, setChoice] = useState("");
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const chosen = users.find((u) => u.id === choice);
  const role = chosen && roles[chosen.role];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!chosen) return setError("Selecciona una identidad para continuar.");
    onSignIn(chosen.id);
  };
  return (
    <section className="workspace-login" aria-labelledby="login-title">
      <div className="workspace-login-panel">
        <img className="workspace-login-logo" src={logo} alt="Ethical Strategists" />
        <p className="workspace-product">Compliance Culture Intelligence</p>
        <h1 id="login-title" ref={heading} tabIndex={-1}>Inicia sesión.</h1>
        <p className="workspace-login-lead">Accede a tu espacio para medir, analizar y acompañar la cultura de cumplimiento.</p>
        <form onSubmit={submit} noValidate>
          <label htmlFor="login-user">Identidad de demostración</label>
          <select
            id="login-user"
            value={choice}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "login-error login-role" : "login-role"}
            onChange={(e) => { setChoice(e.target.value); setError(""); }}
          >
            <option value="">Selecciona un usuario ficticio</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
          </select>
          {error && <p id="login-error" className="workspace-login-error" role="alert">{error}</p>}
          <p id="login-role" className="workspace-login-role" aria-live="polite">
            {role ? <><strong>{role.name}.</strong> {role.access}</> : "Cada identidad ve solo lo que su rol y su empresa permiten. Los permisos se comprueban en el servidor."}
          </p>
          <button type="submit" className="button button-primary">Acceder <span aria-hidden="true">→</span></button>
        </form>
        <div className="workspace-login-notice">
          <p><strong>Entorno de demostración · Datos sintéticos.</strong> Acceso de demostración: eliges un usuario ficticio. No es un inicio de sesión ni autenticación de producción.</p>
          <p>En producción, el acceso usará autenticación real con permisos por empresa y rol (pendiente, H22).</p>
          <p><strong>¿Vas a responder el Pulse?</strong> No necesitas iniciar sesión: entra desde el enlace o el código QR que te ha enviado tu empresa. Tus respuestas son anónimas.</p>
        </div>
        <ul className="workspace-login-trust" aria-label="Garantías del servicio">
          <li>Resultados solo agregados, con un mínimo de 5 respuestas válidas.</li>
          <li>Ningún grupo protegido muestra recuentos ni indicadores.</li>
          <li>Nada llega a la empresa sin revisión y aprobación profesional.</li>
        </ul>
        <p className="workspace-login-footer">Ayuda · Metodología · Privacidad · Accesibilidad<br />© Ethical Strategists</p>
      </div>
      <div className="workspace-login-visual">
        <EditorialPhoto slot="cartera" />
      </div>
    </section>
  );
}
