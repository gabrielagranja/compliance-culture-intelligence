import type { DemoUser } from "./consultancyApi";

// How each demo profile is named on the access screen and in the user menu. Only the shown name
// changes: the id, the role and the permissions come from the API and the server checks them as always.

// The person responsible is named; the two collaborators differ only by their portfolio, so they are named by it.
const byPortfolio: Record<string, string> = {
  alejandro: "Alejandro Cuevas · Ethical Strategists",
  "consultor-e2": "Consultor · Empresa 2",
  "consultora-e1": "Consultora · Empresa 1",
};

// Any other profile keeps the API label without the details in brackets (permissions, portfolio).
export function profileName(user: Pick<DemoUser, "id" | "label">) {
  return byPortfolio[user.id] ?? user.label.replace(/\s*\([^)]*\)\s*$/, "");
}

// What a consultancy profile can do, from the permissions the server checks (cci.review): every consultant
// manages the campaigns and drafts the findings, plans and reports of its portfolio; only «aprobar» approves
// and only «publicar» publishes.
export function profileAbilities(user: Pick<DemoUser, "permissions">) {
  // Without the permissions from the server, claim nothing about approving or publishing.
  if (!user.permissions) return "Gestiona campañas y prepara hallazgos, planes e informes. Aprobar y publicar se comprueba al acceder con ese perfil.";
  const permissions = user.permissions;
  const approves = permissions.includes("aprobar");
  const publishes = permissions.includes("publicar");
  const review = approves && publishes ? "Aprueba y publica." : approves ? "Aprueba; no publica." : publishes ? "Publica; no aprueba." : "No aprueba ni publica.";
  return `Gestiona campañas y prepara hallazgos, planes e informes. ${review}`;
}

// The warning shown wherever a profile is chosen (tenant-access-control: «Identidad de demostración explícita»).
export const NO_PASSWORD_NOTICE = "Acceso sin contraseña. No utilices datos reales.";
