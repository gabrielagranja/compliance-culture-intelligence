// Publication of a campaign's results to the client portal (add-consultancy-mvp 5.1), on the existing
// contract. Nothing is preselected: the person with the publishing permission chooses the dimensions,
// whether areas and evolution go out, reviews a summary and confirms. The server cuts the snapshot
// from the protected outputs, so protected areas and questions travel only as their status, and it
// refuses anyone without the permission.
import { useEffect, useState, type FormEvent } from "react";
import { ApiError, api, review, type CampaignResults, type Me, type PortalResults } from "./consultancyApi";

type Selection = { dimensions: string[]; include_areas: boolean; include_evolution: boolean; note: string };
const empty: Selection = { dimensions: [], include_areas: false, include_evolution: false, note: "" };
const when = (iso: string) => new Date(iso).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" });
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`);

export default function ResultsPublication({ me, company, campaign, campaignLabel }: { me: Me; company: string; campaign: string; campaignLabel: string }) {
  const publisher = me.permissions.includes("publicar");
  const [results, setResults] = useState<CampaignResults | null>(null);
  const [current, setCurrent] = useState<PortalResults | null | undefined>(undefined);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState<Selection>(empty);
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.results(me.id, company, campaign), api.portal(me.id, company)]).then(
      ([data, portal]) => active && (setResults(data), setCurrent(portal.results.find((r) => r.campaign.id === campaign) ?? null), setError("")),
      (cause: unknown) => active && setError(cause instanceof ApiError ? cause.message : "No se han podido cargar los resultados."),
    );
    return () => {
      active = false;
    };
  }, [me.id, company, campaign, tick]);

  const act = async (action: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ kind: "ok", text: ok });
      setForm(empty);
      setReviewing(false);
      setTick((t) => t + 1);
    } catch (cause) {
      setMessage({ kind: "error", text: cause instanceof ApiError ? cause.message : "Error inesperado." });
    } finally {
      setBusy(false);
    }
  };

  const dimensions = results?.company.dimensions ?? [];
  const chosen = dimensions.filter((d) => form.dimensions.includes(d.id)).map((d) => d.label);
  const protectedAreas = results?.areas.filter((a) => a.status !== "published") ?? [];
  const companyProtected = results ? results.company.status !== "published" : false;

  return (
    <section className="workspace-card ws-publication" aria-labelledby="publication-title">
      <h3 id="publication-title">Resultados en el Portal del cliente</h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : !results || current === undefined ? (
        <p role="status">Cargando los resultados de la campaña…</p>
      ) : (
        <>
          <p className="ws-strong">
            {current
              ? `Publicados el ${when(current.published_at)}: ${list(current.dimensions.map((d) => d.label))}${current.areas ? " · con áreas" : " · sin áreas"}${current.evolution ? " · con evolución" : ""}.`
              : `Los resultados de ${campaignLabel} no están publicados: la empresa no los ve en su portal.`}
          </p>
          {!publisher ? (
            <p className="ws-note">Solo Alejandro selecciona y publica resultados en el Portal.</p>
          ) : companyProtected && !current ? (
            <p className="ws-note" role="note">
              Los resultados de la empresa en esta campaña están protegidos por las reglas de privacidad: no hay cifras que publicar.
            </p>
          ) : reviewing ? (
            <div className="ws-publication-summary" role="group" aria-labelledby="publication-summary-title">
              <h4 id="publication-summary-title">Confirma lo que verá la empresa</h4>
              <ul>
                <li>Campaña: {campaignLabel}.</li>
                <li>
                  {chosen.length === 1 ? "Dimensión" : `${chosen.length} dimensiones`}: {list(chosen)}, con sus preguntas.
                </li>
                <li>
                  {form.include_areas
                    ? `Resultados por área. ${protectedAreas.length ? `${protectedAreas.length === 1 ? "1 área protegida aparece" : `${protectedAreas.length} áreas protegidas aparecen`} solo como «protegida», sin cifras.` : "Ninguna área está protegida en esta campaña."}`
                    : "Sin resultados por área: solo el conjunto de la empresa."}
                </li>
                <li>{form.include_evolution ? "Evolución de las dimensiones elegidas desde campañas anteriores comparables." : "Sin evolución."}</li>
                {current && <li>Sustituye a la publicación del {when(current.published_at)}.</li>}
              </ul>
              <p className="ws-note">Las protecciones de privacidad las aplica el servidor al publicar; esta selección no puede desactivarlas.</p>
              <div className="ws-buttons">
                <button type="button" className="ws-button" disabled={busy} onClick={() => act(() => review.publishResults(me.id, company, campaign, form), "Resultados publicados en el Portal.")}>
                  Confirmar y publicar
                </button>
                <button type="button" className="ws-link-button" disabled={busy} onClick={() => setReviewing(false)}>
                  Volver a la selección
                </button>
              </div>
            </div>
          ) : (
            <form
              className="ws-publication-form"
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                setMessage(null);
                setReviewing(true);
              }}
            >
              <fieldset>
                <legend>Dimensiones que se publican</legend>
                {dimensions.map((d) => (
                  <label key={d.id} className="ws-check">
                    <input
                      type="checkbox"
                      disabled={d.status === "excluded"}
                      checked={form.dimensions.includes(d.id)}
                      onChange={(e) =>
                        setForm({ ...form, dimensions: e.target.checked ? [...form.dimensions, d.id] : form.dimensions.filter((x) => x !== d.id) })
                      }
                    />
                    {d.label}
                    {d.status === "excluded" && <span className="ws-note"> · no se calcula en esta campaña: se modificó una de sus preguntas</span>}
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend>Alcance</legend>
                <label className="ws-check">
                  <input type="checkbox" checked={form.include_areas} onChange={(e) => setForm({ ...form, include_areas: e.target.checked })} />
                  Incluir resultados por área
                </label>
                <p className="ws-note">
                  {protectedAreas.length
                    ? `${protectedAreas.length === 1 ? "1 área está protegida" : `${protectedAreas.length} áreas están protegidas`} (menos de ${results.privacy.minimum_publication} respuestas válidas o supresión complementaria) y se publicarían solo como «protegida».`
                    : "Ninguna área está protegida en esta campaña."}
                  {results.alerts.length > 0 && ` ${results.alerts.length === 1 ? "1 área tiene" : `${results.alerts.length} áreas tienen`} menos de ${results.privacy.small_area_alert} personas: se recomienda agruparlas.`}
                </p>
                <label className="ws-check">
                  <input type="checkbox" checked={form.include_evolution} onChange={(e) => setForm({ ...form, include_evolution: e.target.checked })} />
                  Incluir la evolución desde campañas anteriores
                </label>
              </fieldset>
              <label>
                Motivo o nota de la publicación (opcional)
                <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </label>
              <div className="ws-buttons">
                <button className="ws-button" disabled={form.dimensions.length === 0}>
                  Revisar la publicación
                </button>
                {current && (
                  <button type="button" className="ws-link-button" disabled={busy} onClick={() => act(() => review.withdrawResults(me.id, company, campaign), "Publicación retirada del Portal.")}>
                    Retirar la publicación actual
                  </button>
                )}
              </div>
              {form.dimensions.length === 0 && <p className="ws-note">Selecciona al menos una dimensión.</p>}
            </form>
          )}
          {message && (message.kind === "error" ? <p role="alert">{message.text}</p> : <p role="status">{message.text}</p>)}
        </>
      )}
    </section>
  );
}
