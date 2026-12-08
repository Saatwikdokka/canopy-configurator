import type { Artwork, SectionDesign } from './configuration';
import { panelSize, type Surface } from './product';

export type ArtworkImages = ReadonlyMap<string, HTMLImageElement>;

export async function decodeArtworkImage(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

export function artworkBounds(art: Artwork, surface: Surface, images: ArtworkImages) {
  const [width, height] = panelSize[surface];
  const image = art.kind === 'image' ? images.get(art.src) : undefined;
  const w = art.width * width;
  const h = image ? w * image.naturalHeight / image.naturalWidth : Math.min(w * 0.35, height * 0.55);
  return { x: art.x * width - w / 2, y: art.y * height - h / 2, w, h };
}

export function paintDesign(
  ctx: CanvasRenderingContext2D,
  surface: Surface,
  design: SectionDesign,
  images: ArtworkImages,
) {
  const [width, height] = panelSize[surface];
  ctx.fillStyle = design.color;
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const art of design.artwork) {
    const { x, y, w, h } = artworkBounds(art, surface, images);
    if (art.kind === 'text') {
      ctx.fillStyle = art.color;
      ctx.font = `700 ${h * 0.86}px Arial, sans-serif`;
      ctx.fillText(art.text, art.x * width, art.y * height, w);
    } else {
      const image = images.get(art.src);
      if (image) ctx.drawImage(image, x, y, w, h);
    }
  }
}
