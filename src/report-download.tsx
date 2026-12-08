import { useRef, useState, type RefObject } from 'react';
import { decodeArtworkImage, type ArtworkImages } from './artwork';
import type { Configuration, Designs } from './configuration';
import type { Quote } from './commerce';
import type { SectionId } from './product';

export type PreviewSource = {
  variantId: string;
  outlines: ReadonlyMap<SectionId, Path2D>;
  capture(designs: Designs, images: ArtworkImages): string[];
};

export function ReportDownload({ configuration, quote, images, previewSource, previewReady }: {
  configuration: Configuration;
  quote?: Quote;
  images: ArtworkImages;
  previewSource: RefObject<PreviewSource | null>;
  previewReady: boolean;
}) {
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const exporting = useRef(false);

  async function download() {
    if (exporting.current) return;
    const source = previewSource.current;
    if (!source || source.variantId !== configuration.variantId) {
      setMessage({ text: 'Wait for the 3D preview to finish loading.', error: true });
      return;
    }
    exporting.current = true;
    setRunning(true);
    setMessage(undefined);
    try {
      const reportImages = new Map(images);
      const required = new Set(Object.values(configuration.sections).flatMap(({ artwork }) =>
        artwork.flatMap((item) => item.kind === 'image' ? [item.src] : [])));
      const pdfModule = import('./production-pdf');
      const prepareImages = Promise.all([...required].map(async (src) => {
        if (reportImages.has(src)) return;
        try {
          reportImages.set(src, await decodeArtworkImage(src));
        } catch {
          throw new Error('An artwork image could not be read. Replace it and try again.');
        }
      }));
      const [{ createProductionPdf }] = await Promise.all([pdfModule, prepareImages]);
      if (previewSource.current !== source) throw new Error('The canopy size changed. Download the PDF again for the new size.');
      const previews = source.capture(configuration.sections, reportImages);
      const pdf = await createProductionPdf({ configuration, quote, previews, images: reportImages, outlines: source.outlines });
      const url = URL.createObjectURL(new Blob([new Uint8Array(pdf.bytes)], { type: 'application/pdf' }));
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = 'canopy-production-' + pdf.id.slice(4, 16) + '.pdf';
        document.body.append(link);
        try { link.click(); } finally { link.remove(); }
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
      setMessage({ text: 'Production PDF downloaded.' });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Could not export the PDF. Try again.', error: true });
    } finally {
      exporting.current = false;
      setRunning(false);
    }
  }

  return (
    <>
      <button type="button" className="download-pdf" disabled={!previewReady || running} onClick={() => void download()}>
        {running ? 'Preparing PDF…' : 'Download production PDF'}
      </button>
      {message && <p className={message.error ? 'error' : 'export-status'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    </>
  );
}

