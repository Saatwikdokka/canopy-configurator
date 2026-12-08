import { canopy, defaultSectionColors, type SectionId } from './product';

type Placement = { id: string; x: number; y: number; width: number };
export type Artwork = Placement & (
  { kind: 'text'; text: string; color: string } |
  { kind: 'image'; name: string; src: string }
);
export type SectionDesign = { color: string; artwork: Artwork[] };
export type Designs = Record<SectionId, SectionDesign>;

export type Configuration = {
  version: 1;
  variantId: string;
  sections: Designs;
};

export const storageKey = 'canopy-studio.configuration.v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function isNumberInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && value >= min && value <= max;
}

function isArtwork(value: unknown): value is Artwork {
  if (!isRecord(value) || typeof value.id !== 'string' ||
    !isNumberInRange(value.x, 0, 1) || !isNumberInRange(value.y, 0, 1) ||
    !isNumberInRange(value.width, 0.05, 1)) return false;
  if (value.kind === 'text') return typeof value.text === 'string' && isColor(value.color);
  return value.kind === 'image' && typeof value.name === 'string' &&
    typeof value.src === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/.test(value.src);
}

export function loadConfiguration(): Configuration {
  let saved: unknown;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
  } catch {
    // A fresh configuration is usable when browser storage is unavailable.
  }
  const previous = isRecord(saved) && saved.version === 1 ? saved : null;
  const previousSections = isRecord(previous?.sections) ? previous.sections : {};
  const sections = Object.fromEntries(canopy.sections.map(({ id, surface }) => {
    const design = previousSections[id];
    return [id, isRecord(design) && isColor(design.color) && Array.isArray(design.artwork)
      ? { color: design.color, artwork: design.artwork.filter(isArtwork) }
      : { color: defaultSectionColors[surface], artwork: [] }];
  })) as Designs;
  const variant = canopy.variants.find(({ id }) => id === previous?.variantId);

  return { version: 1, variantId: variant?.id ?? canopy.defaultVariantId, sections };
}

export async function importArtworkImage(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
    throw new Error('Choose a PNG, JPG, or WebP image under 12 MB.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not process the image.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.88);
  } finally {
    bitmap.close();
  }
}
