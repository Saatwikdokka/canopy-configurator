import { PDFDocument, StandardFonts, rgb, type PDFImage, type PDFPage } from 'pdf-lib';
import { paintDesign, type ArtworkImages } from './artwork';
import { configurationId } from './configuration-id';
import type { Artwork, Configuration, SectionDesign } from './configuration';
import type { Quote } from './commerce';
import { canopy, defaultSectionColors, panelSize, type Section, type SectionId } from './product';

type Report = {
  configuration: Configuration;
  quote?: Quote;
  previews: string[];
  images: ArtworkImages;
  outlines: ReadonlyMap<SectionId, Path2D>;
};

const pageSize: [number, number] = [612, 792];
const margin = 40;
const pageRight = pageSize[0] - margin;
const pageWidth = pageRight - margin;
const ink = rgb(0.114, 0.114, 0.114);
const amber = rgb(0.945, 0.698, 0.259);
const muted = rgb(0.36, 0.33, 0.31);
const line = rgb(0.88, 0.85, 0.83);
const pale = rgb(0.96, 0.94, 0.92);

function hexColor(hex: string) {
  return rgb(...([1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]));
}

function panelArtwork(section: Section, design: SectionDesign, images: ArtworkImages, outline?: Path2D) {
  const canvas = document.createElement('canvas');
  const [width, height] = panelSize[section.surface];
  canvas.width = width * 2;
  canvas.height = height * 2;
  const context = canvas.getContext('2d')!;
  context.scale(2, 2);
  if (outline) context.clip(outline);
  paintDesign(context, section.surface, design, images);
  return canvas.toDataURL('image/png');
}

function placeImage(page: PDFPage, image: PDFImage, x: number, y: number, width: number, height: number) {
  const size = image.scaleToFit(width, height);
  page.drawImage(image, {
    x: x + (width - size.width) / 2, y: y + (height - size.height) / 2, ...size,
  });
}

function percent(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 }).format(value);
}

export async function createProductionPdf({ configuration, quote, previews, images, outlines }: Report) {
  const id = await configurationId(configuration);
  const variant = canopy.variants.find(({ id: variantId }) => variantId === configuration.variantId);
  if (!variant) throw new Error('The selected canopy size is unavailable.');
  const doc = await PDFDocument.create();
  const title = 'Canopy production summary';
  doc.setTitle(title);
  doc.setAuthor('Canopy Configurator');
  doc.setSubject(id);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);

  function header() {
    const page = doc.addPage(pageSize);
    page.drawRectangle({ x: margin, y: 740, width: 14, height: 14, color: amber });
    page.drawText('CANOPY CONFIGURATOR', { x: margin + 22, y: 742, size: 9, font: bold, color: ink });
    page.drawLine({ start: { x: margin, y: 727 }, end: { x: pageRight, y: 727 }, thickness: 0.7, color: line });
    return page;
  }

  const overview = header();
  overview.drawText('Production summary', { x: margin, y: 684, size: 33, font: bold, color: ink });
  overview.drawText(canopy.name + '  /  ' + variant.label, { x: margin, y: 654, size: 15, font: regular, color: muted });

  if (quote) {
    const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: quote.currency })
      .format(quote.totalCents / 100) + ' ' + quote.currency;
    overview.drawText('ESTIMATED PRICE', { x: pageRight - bold.widthOfTextAtSize('ESTIMATED PRICE', 8), y: 669, size: 8, font: bold, color: muted });
    overview.drawText(amount, { x: pageRight - bold.widthOfTextAtSize(amount, 14), y: 650, size: 14, font: bold, color: ink });
  }
  overview.drawText('CONFIGURATION ID', { x: margin, y: 627, size: 8, font: bold, color: muted });
  overview.drawText(id, { x: margin, y: 612, size: 9, font: mono, color: ink });

  const viewWidth = (pageWidth - 12) / 2;
  for (const [index, label] of ['Front and right', 'Back and left'].entries()) {
    const picture = await doc.embedJpg(previews[index]);
    const x = margin + index * (viewWidth + 12);
    placeImage(overview, picture, x, 425, viewWidth, 166);
    overview.drawText(label, { x, y: 413, size: 9, font: regular, color: muted });
  }

  overview.drawText('Fabric selections', { x: margin, y: 380, size: 17, font: bold, color: ink });
  overview.drawRectangle({ x: margin, y: 343, width: pageWidth, height: 23, color: pale });
  const columns = [margin + 9, 260, 408];
  ['Section', 'Fabric color', 'Artwork'].forEach((label, index) => {
    overview.drawText(label, { x: columns[index], y: 351, size: 9.5, font: bold, color: ink });
  });
  for (const [index, section] of canopy.sections.entries()) {
    const design = configuration.sections[section.id];
    const y = 326 - index * 24;
    const texts = design.artwork.filter(({ kind }) => kind === 'text').length;
    const imagesCount = design.artwork.length - texts;
    const parts = [
      ...(texts ? [`${texts} text`] : []),
      ...(imagesCount ? [`${imagesCount} image${imagesCount === 1 ? '' : 's'}`] : []),
    ];
    overview.drawText(section.label, { x: columns[0], y, size: 11, font: regular, color: ink });
    overview.drawRectangle({ x: columns[1], y: y - 1, width: 11, height: 11, color: hexColor(design.color), borderColor: line, borderWidth: 0.6 });
    overview.drawText(design.color.toUpperCase(), { x: columns[1] + 17, y, size: 10, font: mono, color: ink });
    overview.drawText(parts.join(' / ') || 'None', { x: columns[2], y, size: 10, font: regular, color: muted });
    overview.drawLine({ start: { x: margin, y: y - 7 }, end: { x: pageRight, y: y - 7 }, thickness: 0.5, color: line });
  }

  const textCanvas = document.createElement('canvas');
  const textContext = textCanvas.getContext('2d')!;
  const userFont = '600 11px Arial, sans-serif';
  const labelWidth = pageWidth - 92;
  function wrapLabel(value: string | undefined) {
    const text = value?.trim() ? value.replace(/[\r\n\t]/g, ' ') : '(blank)';
    textContext.font = userFont;
    const rows: string[] = [];
    let row = '';
    for (const token of text.match(/\S+|\s+/gu) ?? []) {
      if (row && textContext.measureText(row + token).width > labelWidth) {
        rows.push(row.trimEnd());
        row = '';
      }
      for (const segment of new Intl.Segmenter().segment(token)) {
        if (row && textContext.measureText(row + segment.segment).width > labelWidth) {
          rows.push(row.trimEnd());
          row = '';
        }
        row += segment.segment;
      }
    }
    rows.push(row.trimEnd());
    return rows;
  }

  async function drawUserText(page: PDFPage, value: string, x: number, y: number) {
    try {
      bold.encodeText(value);
      page.drawText(value, { x, y, size: 11, font: bold, color: ink });
    } catch {
      textContext.font = userFont;
      const width = Math.ceil(textContext.measureText(value).width) + 4;
      textCanvas.width = width * 3;
      textCanvas.height = 20 * 3;
      textContext.scale(3, 3);
      textContext.font = userFont;
      textContext.textBaseline = 'alphabetic';
      textContext.fillStyle = '#1d1d1d';
      textContext.fillText(value, 0, 14);
      const picture = await doc.embedPng(textCanvas.toDataURL('image/png'));
      page.drawImage(picture, { x, y: y - 6, width, height: 20 });
    }
  }

  let detailPage: PDFPage | undefined;
  let cursor = 0;
  function ensureSpace(height: number) {
    if (detailPage && cursor - height >= 61) return false;
    detailPage = header();
    detailPage.drawText('Section artwork and placement', { x: margin, y: 691, size: 23, font: bold, color: ink });
    detailPage.drawText('Positions show the artwork center, measured from the left and top of the panel.',
      { x: margin, y: 669, size: 9.8, font: regular, color: muted });
    detailPage.drawText('Width is relative to the full panel width. Layers are listed from back to front.',
      { x: margin, y: 654, size: 9.8, font: regular, color: muted });
    cursor = 625;
    return true;
  }

  async function drawArtwork(item: Artwork, rows: string[], index: number, fabricColor: string) {
    const rowHeight = Math.max(62, 36 + rows.length * 13);
    if (ensureSpace(rowHeight)) return false;
    const page = detailPage!;
    const x = margin + 71;
    page.drawText(`${index + 1}. ${item.kind === 'text' ? 'Text' : 'Image'}`, {
      x, y: cursor - 12, size: 8.5, font: regular, color: muted,
    });
    for (const [lineIndex, value] of rows.entries()) {
      await drawUserText(page, value, x, cursor - 27 - lineIndex * 13);
    }
    const placement = `X ${percent(item.x)}   Y ${percent(item.y)}   Width ${percent(item.width)}`;
    page.drawText(placement + (item.kind === 'text' ? '   Ink ' + item.color.toUpperCase() : ''),
      { x, y: cursor - 31 - rows.length * 13, size: 9, font: regular, color: muted });

    const thumbX = margin + 4;
    const thumbY = cursor - 54;
    page.drawRectangle({ x: thumbX, y: thumbY, width: 54, height: 46, color: item.kind === 'image' ? hexColor(fabricColor) : pale });
    if (item.kind === 'text') {
      page.drawRectangle({ x: thumbX + 15, y: thumbY + 13, width: 24, height: 20, color: hexColor(item.color), borderColor: line, borderWidth: 0.7 });
    } else {
      const image = images.get(item.src)!;
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 200 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      const picture = await doc.embedPng(canvas.toDataURL('image/png'));
      placeImage(page, picture, thumbX + 4, thumbY + 4, 46, 38);
    }
    cursor -= rowHeight;
    page.drawLine({ start: { x: margin, y: cursor }, end: { x: pageRight, y: cursor }, thickness: 0.5, color: line });
    return true;
  }

  for (const section of canopy.sections) {
    const design = configuration.sections[section.id];
    if (!design.artwork.length && design.color.toLowerCase() === defaultSectionColors[section.surface]) continue;
    const artwork = design.artwork.map((item) => wrapLabel(item.kind === 'text' ? item.text : item.name));
    const headerHeight = 136;
    ensureSpace(headerHeight + (artwork.length ? Math.max(62, 36 + artwork[0].length * 13) : 0));
    const panel = detailPage!;
    panel.drawText(section.label, { x: margin, y: cursor - 16, size: 15.5, font: bold, color: ink });
    const panelImage = await doc.embedPng(panelArtwork(section, design, images, outlines.get(section.id)));
    panel.drawRectangle({ x: margin, y: cursor - 125, width: 225, height: 98, color: pale });
    placeImage(panel, panelImage, margin + 6, cursor - 120, 213, 88);
    panel.drawText('FABRIC COLOR', { x: margin + 249, y: cursor - 49, size: 8, font: bold, color: muted });
    panel.drawRectangle({ x: margin + 249, y: cursor - 70, width: 13, height: 13, color: hexColor(design.color), borderColor: line, borderWidth: 0.6 });
    panel.drawText(design.color.toUpperCase(), { x: margin + 270, y: cursor - 67, size: 10.5, font: mono, color: ink });
    const count = design.artwork.length;
    panel.drawText(count ? `${count} artwork layer${count === 1 ? '' : 's'}` : 'No artwork', {
      x: margin + 249, y: cursor - 93, size: 10, font: regular, color: muted,
    });
    cursor -= headerHeight;

    for (const [index, item] of design.artwork.entries()) {
      if (!await drawArtwork(item, artwork[index], index, design.color)) {
        detailPage!.drawText(section.label + ' (continued)', { x: margin, y: cursor - 16, size: 14, font: bold, color: ink });
        cursor -= 28;
        await drawArtwork(item, artwork[index], index, design.color);
      }
    }
    cursor -= 12;
  }

  const pages = doc.getPages();
  for (const [index, page] of pages.entries()) {
    const num = `${index + 1} / ${pages.length}`;
    page.drawLine({ start: { x: margin, y: 51 }, end: { x: pageRight, y: 51 }, thickness: 0.7, color: line });
    page.drawText(id, { x: margin, y: 35, size: 8, font: mono, color: muted });
    page.drawText(num, { x: pageRight - bold.widthOfTextAtSize(num, 9), y: 35, size: 9, font: bold, color: muted });
  }
  const manifest = { configurationId: id, configuration, ...(quote ? { quote } : {}) };
  await doc.attach(new TextEncoder().encode(JSON.stringify(manifest)), 'canopy-configuration.json', {
    mimeType: 'application/json', description: 'Structured production configuration',
  });
  return { id, bytes: await doc.save() };
}

