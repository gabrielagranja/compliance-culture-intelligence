import type { DemoUser } from "./consultancyApi";

// How each demo profile is named on the access screen and in the user menu. Only the shown name
// changes: the id, the role and the permissions come from the API and the server checks them as always.

// The two consultancy collaborators differ only by their portfolio, so they are named by it.
const byPortfolio: Record<string, string> = {
  "consultor-e2": "Consultor · Empresa 2",
  "consultora-e1": "Consultora · Empresa 1",
};

// Any other profile keeps the API label without the details in brackets (permissions, portfolio).
export function profileName(user: Pick<DemoUser, "id" | "label">) {
  return byPortfolio[user.id] ?? user.label.replace(/\s*\([^)]*\)\s*$/, "");
}

// The warning shown wherever a profile is chosen (tenant-access-control: «Identidad de demostración explícita»).
export const NO_PASSWORD_NOTICE = "Acceso sin contraseña. No utilices datos reales.";
