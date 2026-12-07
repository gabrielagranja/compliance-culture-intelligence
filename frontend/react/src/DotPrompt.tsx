import { useState, type ReactNode } from "react";
import dotOriginal from "../../assets/dot/dot-original.png";
import dotAcompana from "../../assets/dot/dot-acompana.png";

// Dot, the Ethical Strategists character, as a pedagogical prompt (blueprint v0.2, §7 DotPrompt and §9).
// Allowed only in onboarding and non-sensitive preventive help: the welcome view, the consultancy welcome
// (approved on 7-12-2026, docs/design/autorizacion-activos-marca.md) and the start of the Pulse. Never in results, the public sources (harassment model), the documentary assistant or any
// sensitive case, and never presented as a conversational assistant.
const poses = {
  original: { src: dotOriginal, alt: "Dot, el personaje de Ethical Strategists, con un cuaderno" },
  acompana: { src: dotAcompana, alt: "Dot, el personaje de Ethical Strategists, acompañando con una lista" },
};

export default function DotPrompt({
  pose,
  title,
  children,
}: {
  pose: keyof typeof poses;
  title: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  const { src, alt } = poses[pose];
  return (
    <aside className="dot-prompt" aria-label="Sugerencia de Dot">
      <img src={src} alt={alt} width={112} height={112} />
      <div>
        <p className="dot-title">{title}</p>
        {children}
        <button type="button" className="text-button" onClick={() => setOpen(false)}>
          Ocultar sugerencia
        </button>
      </div>
    </aside>
  );
}
