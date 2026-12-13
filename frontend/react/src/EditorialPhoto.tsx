import cartera from "../../assets/photos/cartera.webp";
import analisis from "../../assets/photos/analisis.webp";
import pulse from "../../assets/photos/pulse.webp";
import inicioConsultoria from "../../assets/photos/inicio-consultoria.webp";

// Editorial photography of work environments (8.1, direction B "Human Culture").
// The three images were generated for the pilot and show fictitious scenes, not real employees or
// premises. Their use in the pilot and the private repository is recorded in
// docs/design/autorizacion-activos-marca.md; they carry no stock licence and are not for public use.
export type PhotoSlot =
  "inicio" | "cartera" | "pulse" | "resultados" | "portal" | "consultoria-inicio";

export type Photo = {
  src: string;
  alt: string; // what the scene shows, without describing people's traits
  credit: string; // provenance, as recorded in the authorisation register
};

// The caption says what the image is, as agreed on 13-12-2026: generated with AI. No «escena ficticia» nor «piloto».
const GENERATED = "Imagen generada con IA";
// The access screen's photo: its generation with ChatGPT is recorded in the authorisation register.
const AI_GENERATED = "Imagen generada con IA";

const team = {
  src: analisis,
  alt: "Un equipo conversa alrededor de una mesa de trabajo con un portátil",
  credit: GENERATED,
};

export const photos: Partial<Record<PhotoSlot, Photo>> = {
  cartera: {
    src: cartera,
    alt: "Tres personas conversan mientras caminan por la terraza de un edificio de oficinas",
    credit: AI_GENERATED,
  },
  pulse: {
    src: pulse,
    alt: "Oficina luminosa con una mesa en primer plano y un grupo conversando al fondo",
    credit: GENERATED,
  },
  resultados: team,
  // Approved home of Alejandro's workspace (8-12-2026): Dot is part of the generated scene.
  "consultoria-inicio": {
    src: inicioConsultoria,
    alt: "Dot, el personaje de Ethical Strategists, sostiene una tablilla junto a cuatro personas que conversan sentadas frente a un edificio de oficinas",
    credit: GENERATED,
  },
  portal: team,
};

export default function EditorialPhoto({ slot, caption = true }: { slot: PhotoSlot; caption?: boolean }) {
  const photo = photos[slot];
  if (!photo) return null;
  return (
    <figure className={`editorial-photo editorial-photo-${slot}`}>
      <img
        src={photo.src}
        alt={photo.alt}
        width={slot === "consultoria-inicio" ? 1303 : 1672}
        height={slot === "consultoria-inicio" ? 658 : 941}
        loading="lazy"
      />
      {caption && <figcaption>{photo.credit}</figcaption>}
    </figure>
  );
}
