// Editorial photography of work environments (8.1, direction B "Human Culture").
// No photograph is versioned yet: new assets need a written authorisation and a licence recorded in
// docs/design/autorizacion-activos-marca.md. Until then every slot renders nothing; it never shows a
// stand-in, a generated image or the reference mock-ups.
export type PhotoSlot = "inicio" | "pulse" | "resultados" | "portal";

export type Photo = {
  src: string;
  alt: string; // what the scene shows, without describing people's traits
  credit: string; // author and licence, as recorded in the authorisation register
};

// Fill only with authorised, licensed images (import them from frontend/assets/photos/).
export const photos: Partial<Record<PhotoSlot, Photo>> = {};

export default function EditorialPhoto({ slot }: { slot: PhotoSlot }) {
  const photo = photos[slot];
  if (!photo) return null;
  return (
    <figure className="editorial-photo">
      <img src={photo.src} alt={photo.alt} loading="lazy" />
      <figcaption>{photo.credit}</figcaption>
    </figure>
  );
}
