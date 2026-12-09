import { StrictMode, useEffect, useRef, useState, type RefObject } from 'react';
import { createRoot } from 'react-dom/client';
import { canopy, sides, type ModelVariant, type SectionId, type Side, type Surface } from './product';
import { loadConfiguration, storageKey, type Designs, type SectionDesign } from './configuration';
import { decodeArtworkImage, type ArtworkImages } from './artwork';
import { Editor } from './editor';
import { PricingPanel } from './pricing-panel';
import { createViewer } from './viewer';
import type { PreviewSource } from './report-download';
import '@fontsource-variable/archivo/wght.css';
import '@fontsource-variable/source-sans-3/wght.css';
import './style.css';

function Viewer({ variant, section, designs, images, onLayout, previewSource }: {
  variant: ModelVariant; section: SectionId; designs: Designs; images: ArtworkImages;
  previewSource: RefObject<PreviewSource | null>;
  onLayout: (layout: { variantId: string; outlines: ReadonlyMap<SectionId, Path2D> }) => void;
}) {
  const previousSection = useRef(section);
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<ReturnType<typeof createViewer> | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    if (!host.current) return;
    let active = true;
    let instance: ReturnType<typeof createViewer> | undefined;
    try {
      instance = createViewer(host.current, variant);
      viewer.current = instance;
      instance.load().then((outlines) => {
        if (!active || !outlines) return;
        previewSource.current = {
          variantId: variant.id, outlines, capture: instance!.capturePreviews,
        };
        onLayout({ variantId: variant.id, outlines });
        setStatus('ready');
      }).catch((error) => {
        if (!active) return;
        console.error(error);
        setStatus('error');
      });
    } catch (error) {
      console.error(error);
      setStatus('error');
    }
    return () => {
      active = false;
      viewer.current = null;
      previewSource.current = null;
      instance?.dispose();
    };
  }, [onLayout, previewSource, variant]);

  useEffect(() => {
    if (status === 'ready' && previousSection.current !== section) viewer.current?.focus(section);
    previousSection.current = section;
  }, [section, status]);

  useEffect(() => {
    if (status === 'ready') viewer.current?.updateDesign(designs, images);
  }, [designs, images, status]);

  return (
    <section className="viewer" aria-label={variant.label + ' canopy 3D preview'}>
      <div className="canvas-host" ref={host} />
      <div className="viewer-label"><span className="view-dot" /> 3D preview</div>
      <span className="model-tag">{variant.label}</span>
      <div className="viewer-status" role="status">
        {status === 'loading' && 'Loading model…'}
        {status === 'error' && 'Could not render this model. Try another size or reload.'}
      </div>
      <div className="canvas-controls" aria-label="Camera controls">
        <button type="button" className="reset" aria-label="Front camera view" disabled={status !== 'ready'} onClick={() => viewer.current?.focus('front-valance')}>Front</button>
        <button type="button" className="reset" disabled={status !== 'ready'} onClick={() => viewer.current?.focus('back-valance')}>Rear</button>
        <button type="button" aria-label="Zoom out" title="Zoom out" disabled={status !== 'ready'}
          onClick={() => viewer.current?.zoom(1.25)}>−</button>
        <button type="button" aria-label="Zoom in" title="Zoom in" disabled={status !== 'ready'}
          onClick={() => viewer.current?.zoom(0.8)}>+</button>
        <button type="button" className="reset" disabled={status !== 'ready'}
          onClick={() => viewer.current?.reset()}>Reset view</button>
      </div>
    </section>
  );
}

function useArtworkImages(designs: Designs): ArtworkImages {
  const [images, setImages] = useState(new Map<string, HTMLImageElement>());
  const sources = JSON.stringify([...new Set(Object.values(designs).flatMap(({ artwork }) =>
    artwork.flatMap((item) => item.kind === 'image' ? [item.src] : [])))]);
  const cache = useRef(new Map<string, HTMLImageElement>());
  useEffect(() => {
    let active = true;
    const nextSources: string[] = JSON.parse(sources);
    const wanted = new Set(nextSources);
    for (const src of cache.current.keys()) {
      if (!wanted.has(src)) cache.current.delete(src);
    }
    setImages(new Map(cache.current));
    for (const src of nextSources) {
      if (cache.current.has(src)) continue;
      void decodeArtworkImage(src).then((image) => {
        if (!active) return;
        cache.current.set(src, image);
        setImages(new Map(cache.current));
      }).catch(() => { /* An unreadable saved image leaves the rest of the design usable. */ });
    }
    return () => { active = false; };
  }, [sources]);

  return images;
}

function App() {
  const [config, setConfig] = useState(loadConfiguration);
  const previewSource = useRef<PreviewSource | null>(null);
  const [side, setSide] = useState<Side>('front');
  const [surface, setSurface] = useState<Surface>('roof');
  const [saveError, setSaveError] = useState(false);
  const [layout, setLayout] = useState<{ variantId: string; outlines: ReadonlyMap<SectionId, Path2D> }>();
  const variant = canopy.variants.find(({ id }) => id === config.variantId) ?? canopy.variants[0];
  const sectionId: SectionId = surface === 'lining' ? 'lining' : `${side}-${surface}`;
  const section = canopy.sections.find(({ id }) => id === sectionId)!;
  const images = useArtworkImages(config.sections);

  useEffect(() => {
    function save() {
      try {
        localStorage.setItem(storageKey, JSON.stringify(config));
        setSaveError(false);
      } catch {
        setSaveError(true);
      }
    }
    const pending = window.setTimeout(save, 150);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearTimeout(pending);
      window.removeEventListener('pagehide', save);
    };
  }, [config]);

  function editSection(edit: (prev: SectionDesign) => SectionDesign) {
    setConfig((prev) => ({
      ...prev,
      sections: { ...prev.sections, [sectionId]: edit(prev.sections[sectionId]) },
    }));
  }

  return (
    <>
      <main>
        <div className="intro">
          <div>
            <h1>{canopy.name}</h1>
            <p className="design-summary">{variant.label} canopy <span aria-hidden="true">/</span> Editing {section.label.toLowerCase()}</p>
          </div>
          <a className="review-estimate" href="#order-summary">Review estimate <span aria-hidden="true">↓</span></a>
        </div>
        <div className="workspace">
          <div className="preview">
            <Viewer key={variant.id} variant={variant} section={sectionId} designs={config.sections} images={images} onLayout={setLayout} previewSource={previewSource} />
            <p className="gesture-tip">Drag to rotate. Scroll or pinch to zoom.</p>
          </div>
          <aside className="panel" aria-label="Canopy design">
            <div className="panel-group">
              <h2>Canopy size</h2>
              <div className="size-options" role="group" aria-label="Canopy size">
                {canopy.variants.map((model) => (
                  <button key={model.id} type="button" aria-pressed={variant.id === model.id}
                    onClick={() => setConfig((prev) => ({ ...prev, variantId: model.id }))}>{model.label}</button>
                ))}
              </div>
            </div>
            <div className="panel-group">
              <h2>Design sections</h2>
              <div className="surface-options" role="group" aria-label="Fabric surface">
                {([['roof', 'Roof'], ['valance', 'Valance'], ['lining', 'Lining']] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={surface === value} onClick={() => setSurface(value)}>
                    {label}
                  </button>
                ))}
              </div>
              {surface !== 'lining' && (
                <div className="side-options" role="group" aria-label="Canopy side">
                  {sides.map(({ id, label }) => (
                    <button key={id} type="button" aria-pressed={side === id} onClick={() => setSide(id)}>{label}</button>
                  ))}
                </div>
              )}
              <Editor key={sectionId} section={section} design={config.sections[sectionId]} images={images}
                outline={layout?.variantId === variant.id ? layout.outlines.get(sectionId) : undefined}
                change={editSection} />
            </div>
            <PricingPanel configuration={config} images={images} previewSource={previewSource}
              previewReady={layout?.variantId === variant.id} />
            {saveError && <p className="error" role="alert">Browser storage is full or unavailable. Recent edits may be lost on reload.</p>}
          </aside>
        </div>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
