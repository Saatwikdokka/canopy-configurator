import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import { artworkBounds, paintDesign, type ArtworkImages } from './artwork';
import { importArtworkImage, type Artwork, type SectionDesign } from './configuration';
import { panelSize, type Section } from './product';

type Props = {
  section: Section;
  design: SectionDesign;
  images: ArtworkImages;
  outline?: Path2D;
  change: (edit: (design: SectionDesign) => SectionDesign) => void;
};

export function Editor({ section, design, images, outline, change }: Props) {
  const [activeId, setActive] = useState<string>();
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dragOffset = useRef<{ id: string; x: number; y: number } | null>(null);
  const [width, height] = panelSize[section.surface];
  const active = design.artwork.find(({ id }) => id === activeId);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, width, height);
    context.save();
    if (outline) context.clip(outline);
    else if (section.surface === 'roof') {
      context.beginPath();
      context.moveTo(width / 2, 0);
      context.lineTo(width, height);
      context.lineTo(0, height);
      context.closePath();
      context.clip();
    }
    paintDesign(context, section.surface, design, images);
    if (active) {
      const bounds = artworkBounds(active, section.surface, images);
      context.lineWidth = 2;
      context.setLineDash([5, 4]);
      context.strokeStyle = '#fff';
      context.strokeRect(bounds.x, bounds.y, bounds.w, bounds.h);
      context.lineDashOffset = 5;
      context.strokeStyle = '#1d1d1d';
      context.strokeRect(bounds.x, bounds.y, bounds.w, bounds.h);
    }
    context.restore();
  }, [active, design, height, images, outline, section.surface, width]);

  function add(item: Artwork) {
    change((prev) => ({ ...prev, artwork: [...prev.artwork, item] }));
    setActive(item.id);
  }

  function update(id: string, edit: (item: Artwork) => Artwork) {
    change((prev) => ({
      ...prev, artwork: prev.artwork.map((item) => item.id === id ? edit(item) : item),
    }));
  }

  const placement = () => ({
    id: crypto.randomUUID(),
    x: 0.5,
    y: section.surface === 'roof' ? 0.72 : 0.5,
    width: 0.34,
  });

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadError('');
    setUploading(true);
    try {
      const src = await importArtworkImage(file);
      add({ ...placement(), kind: 'image', name: file.name, src });
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Could not load this image.');
    } finally {
      setUploading(false);
    }
  }

  function position(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height };
  }

  function startDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0) return;
    const point = position(event);
    const inside = outline
      ? event.currentTarget.getContext('2d')?.isPointInPath(outline, point.x * width, point.y * height)
      : section.surface !== 'roof' || Math.abs(point.x - 0.5) * 2 <= point.y;
    if (!inside) {
      setActive(undefined);
      return;
    }
    const layer = design.artwork.findLast((item) => {
      const bounds = artworkBounds(item, section.surface, images);
      const x = point.x * width;
      const y = point.y * height;
      return x >= bounds.x && x <= bounds.x + bounds.w && y >= bounds.y && y <= bounds.y + bounds.h;
    });
    setActive(layer?.id);
    if (!layer) return;
    dragOffset.current = { id: layer.id, x: point.x - layer.x, y: point.y - layer.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const drag = dragOffset.current;
    if (!drag) return;
    const point = position(event);
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    update(drag.id, (item) => ({ ...item, x: clamp(point.x - drag.x), y: clamp(point.y - drag.y) }));
  }

  return (
    <>
      <div className="editor-heading">
        <h2>{section.label}</h2>
        <label className="color-field">
          Fabric
          <input type="color" aria-label="Fabric color" value={design.color}
            onChange={(event) => {
              const color = event.target.value;
              change((prev) => ({ ...prev, color }));
            }} />
        </label>
      </div>
      <div className={'editor-stage ' + section.surface}>
        <canvas ref={canvas} width={width} height={height} aria-label={section.label + ' 2D artwork preview'}
          onPointerDown={startDrag} onPointerMove={move} onLostPointerCapture={() => { dragOffset.current = null; }} />
      </div>
      <div className="artwork-actions">
        <button type="button" onClick={() => add({ ...placement(), kind: 'text', text: 'Your text', color: '#203c32' })}>
          Add text
        </button>
        <label className="upload">
          {uploading ? 'Adding image…' : 'Upload image'}
          <input aria-label="Upload image" type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={upload} />
        </label>
      </div>
      {uploadError && <p className="error" role="alert">{uploadError}</p>}
      {design.artwork.length > 0 && (
        <div className="layer-controls">
          <label>Artwork
            <select value={activeId ?? ''} onChange={(event) => setActive(event.target.value || undefined)}>
              <option value="">Select an item</option>
              {design.artwork.map((item, index) => (
                <option key={item.id} value={item.id}>
                  {index + 1}. {item.kind === 'text' ? item.text || 'Text' : item.name}
                </option>
              ))}
            </select>
          </label>
          {active && <>
            {active.kind === 'text' && (
              <div className="text-fields">
                <label>Text
                  <input type="text" maxLength={80} value={active.text} onChange={(event) => {
                    const text = event.target.value;
                    update(active.id, (item) => item.kind === 'text' ? { ...item, text } : item);
                  }} />
                </label>
                <label className="color-field">Ink
                  <input type="color" aria-label="Text color" value={active.color} onChange={(event) => {
                    const color = event.target.value;
                    update(active.id, (item) => item.kind === 'text' ? { ...item, color } : item);
                  }} />
                </label>
              </div>
            )}
            <div className="placement-fields">
              {([['x', 'Horizontal', 0], ['y', 'Vertical', 0], ['width', 'Size', 5]] as const).map(([field, name, min]) => (
                <label key={field}>{name}
                  <input type="range" min={min} max="100" value={Math.round(active[field] * 100)} onChange={(event) => {
                    const value = Number(event.target.value) / 100;
                    update(active.id, (item) => ({ ...item, [field]: value }));
                  }} />
                </label>
              ))}
            </div>
            <button type="button" className="remove-art" onClick={() => {
              change((prev) => ({ ...prev, artwork: prev.artwork.filter(({ id }) => id !== active.id) }));
              setActive(undefined);
            }}>Remove artwork</button>
          </>}
        </div>
      )}
    </>
  );
}
