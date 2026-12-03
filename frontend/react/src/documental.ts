export type Citation = { section: string; quote: string };
export type Reply =
  | { status: "answered"; answer: string; citations: Citation[] }
  | { status: "abstained"; reason: string };
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const text = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0;
export function parseReply(v: unknown): Reply {
  if (record(v)) {
    if (v.status === "abstained" && text(v.reason))
      return { status: "abstained", reason: v.reason };
    if (
      v.status === "answered" &&
      text(v.answer) &&
      Array.isArray(v.citations) &&
      v.citations.length &&
      v.citations.every((c) => record(c) && text(c.section) && text(c.quote))
    )
      return {
        status: "answered",
        answer: v.answer,
        citations: v.citations.map((c) => ({
          section: c.section,
          quote: c.quote,
        })),
      };
  }
  throw Error("Respuesta documental no válida");
}
export async function consult(
  question: string,
  signal: AbortSignal,
): Promise<Reply> {
  const res = await fetch("/api/policy-assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
    signal,
    redirect: "error",
    cache: "no-store",
  });
  if (!res.ok) throw Error("Servicio no disponible");
  return parseReply(await res.json());
}
