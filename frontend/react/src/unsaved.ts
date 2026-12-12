// Unsaved text in the workspace (insight drafts, comments, notes) lives only in memory until the person saves it
// through the server. Screens register what they hold here so that changing company, evaluation or page asks
// before throwing it away; nothing is copied to the browser's storage.
import { useEffect } from "react";

const pending = new Set<string>();

/** Marks `key` as holding unsaved changes while `dirty` is true. */
export function useUnsaved(key: string, dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    pending.add(key);
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      pending.delete(key);
      window.removeEventListener("beforeunload", warn);
    };
  }, [key, dirty]);
}

export const hasUnsaved = () => pending.size > 0;

/** True when nothing is pending or the person agrees to discard it. */
export function confirmDiscard() {
  return !hasUnsaved() || window.confirm("Tienes cambios sin guardar en esta observación. Si continúas, se perderán. ¿Quieres continuar?");
}
