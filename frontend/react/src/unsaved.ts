// Unsaved text in the workspace (insight drafts, comments, notes) lives only in memory until the person saves it
// through the server. Screens register what they hold here so that changing company, evaluation or page asks
// before throwing it away; nothing is copied to the browser's storage.
import { useEffect } from "react";

const pending = new Set<string>();
// What can save a pending change by itself: resolves to whether it was saved (false: the server refused it).
const savers = new Map<string, () => Promise<boolean>>();

/** Marks `key` as holding unsaved changes while `dirty` is true; `save`, when given, lets «Guardar y salir» keep them. */
export function useUnsaved(key: string, dirty: boolean, save?: () => Promise<boolean>) {
  useEffect(() => {
    if (dirty && save) savers.set(key, save);
    else savers.delete(key);
  });
  useEffect(() => {
    if (!dirty) return;
    pending.add(key);
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      pending.delete(key);
      savers.delete(key);
      window.removeEventListener("beforeunload", warn);
    };
  }, [key, dirty]);
}

export const hasUnsaved = () => pending.size > 0;

/**
 * «Guardar y salir»: saves what can be saved, one change at a time, and says whether the person may leave.
 * It stops at the first change the server refuses (the message stays on screen, nothing is lost). Pending text that
 * cannot be saved on its own (a reason for a decision, an unfinished action) asks before being discarded.
 */
export async function saveAndLeave(): Promise<boolean> {
  const saved = new Set<string>();
  for (const [key, save] of [...savers]) {
    if (!pending.has(key)) continue;
    if (!(await save())) return false;
    saved.add(key);
  }
  // What was just saved is no longer pending, even if its screen has not caught up yet.
  const left = [...pending].filter((key) => !saved.has(key));
  return left.length === 0 || window.confirm(DISCARD);
}

/** True when nothing is pending or the person agrees to discard it. */
export function confirmDiscard() {
  return !hasUnsaved() || window.confirm(DISCARD);
}
const DISCARD = "Tienes cambios sin guardar en esta observación. Si continúas, se perderán. ¿Quieres continuar?";
