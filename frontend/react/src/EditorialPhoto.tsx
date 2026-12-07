import cartera from "../../assets/photos/cartera.webp";
import analisis from "../../assets/photos/analisis.webp";
import pulse from "../../assets/photos/pulse.webp";

// Editorial photography of work environments (8.1, direction B "Human Culture").
// The three images were generated for the pilot and show fictitious scenes, not real employees or
// premises. Their use in the pilot and the private repository is recorded in
// docs/design/autorizacion-activos-marca.md; they carry no stock licence and are not for public use.
export type PhotoSlot =
  "inicio" | "cartera" | "pulse" | "resultados" | "portal";

export type Photo = {
  src: string;
  alt: string; // what the scene shows, without describing people's traits
  credit: string; // provenance, as recorded in the authorisation register
};

const GENERATED = "Imagen generada para el piloto · escena ficticia";

const team = {
  src: analisis,
  alt: "Un equipo conversa alrededor de una mesa de trabajo con un portátil",
  credit: GENERATED,
};

export const photos: Partial<Record<PhotoSlot, Photo>> = {
  cartera: {
    src: cartera,
    alt: "Tres personas conversan mientras caminan por la terraza de un edificio de oficinas",
    credit: GENERATED,
  },
  pulse: {
    src: pulse,
    alt: "Oficina luminosa con una mesa en primer plano y un grupo conversando al fondo",
    credit: GENERATED,
  },
  resultados: team,
  portal: team,
};

export default function EditorialPhoto({ slot }: { slot: PhotoSlot }) {
  const photo = photos[slot];
  if (!photo) return null;
  return (
    <figure className={`editorial-photo editorial-photo-${slot}`}>
      <img
        src={photo.src}
        alt={photo.alt}
        width={1672}
        height={941}
        loading="lazy"
      />
      <figcaption>{photo.credit}</figcaption>
    </figure>
  );
}
