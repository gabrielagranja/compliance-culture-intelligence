import type { Campaign } from "./consultancyApi";

// Creating a survey: one in progress (open or draft) per company, as the API enforces, and the month a new one
// takes by default.

export const inProgress = (list: Campaign[]) => list.find((c) => c.status === "abierta") ?? list.find((c) => c.status === "borrador");


// The month a new survey suggests: the current one or, if the company already has it or a later one, the next free.
export function suggestedMonth(list: Campaign[], today = new Date()) {
  const now = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const latest = list.map((c) => c.id).sort().at(-1);
  if (!latest || latest < now) return now;
  const [year, month] = latest.split("-").map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
}
export const monthName = (id: string) => {
  const [year, month] = id.split("-").map(Number);
  const text = new Date(year, month - 1, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

