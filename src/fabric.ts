import {
  CanvasTexture, Float32BufferAttribute, Mesh, MeshStandardMaterial, SRGBColorSpace,
  Vector3, type BufferGeometry, type Object3D,
} from 'three';
import { paintDesign, type ArtworkImages } from './artwork';
import type { Designs } from './configuration';
import { canopy, panelSize, sides, type SectionId } from './product';

const tile = 512;
const padding = 8;
const columns = 4;
const rows = Math.ceil(canopy.sections.length / columns);

const sectionSlots = new Map(canopy.sections.map(({ id }, index) => [id, {
  x: index % columns * tile, y: Math.floor(index / columns) * tile,
}]));

function project(section: SectionId, x: number, y: number, z: number) {
  if (section === 'lining') return [x, z];
  const side = sides.find(({ id }) => section.startsWith(id + '-'))!;
  const [sideX, sideZ] = side.direction;
  return [x * sideZ - z * sideX, -y];
}

function assignOuterTriangles(geometry: BufferGeometry) {
  const { position, uv } = geometry.attributes;
  const parent = Array.from({ length: position.count }, (_, index) => index);
  function root(index: number) {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }
    return index;
  }

  const welded = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i), uv.getX(i), uv.getY(i)]
      .map((value) => Math.round(value * 1e5)).join(',');
    const previous = welded.get(key);
    if (previous === undefined) welded.set(key, i);
    else parent[i] = previous;
  }
  for (let i = 0; i < position.count; i += 3) {
    parent[root(i + 1)] = root(i);
    parent[root(i + 2)] = root(i);
  }

  // A seam duplicates positions with different UVs. Weld only vertices that match in
  // both spaces so the area-weighted normal identifies the fabric island as a whole.
  const islands = new Map<number, { normal: Vector3; area: number; section?: SectionId }>();
  const a = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  for (let i = 0; i < position.count; i += 3) {
    const index = root(i);
    let island = islands.get(index);
    if (!island) {
      island = { normal: new Vector3(), area: 0 };
      islands.set(index, island);
    }
    a.fromBufferAttribute(position, i);
    ab.fromBufferAttribute(position, i + 1).sub(a);
    ac.fromBufferAttribute(position, i + 2).sub(a);
    ab.cross(ac);
    island.normal.add(ab);
    island.area += ab.length();
  }
  for (const island of islands.values()) {
    const { x, y, z } = island.normal;
    const side = Math.abs(z) >= Math.abs(x) ? (z >= 0 ? 'front' : 'back') : (x >= 0 ? 'right' : 'left');
    island.section = `${side}-${y > island.area * 0.3 ? 'roof' : 'valance'}`;
  }

  return {
    section(index: number) { return islands.get(root(index))!.section!; },
    weight(index: number) { return islands.get(root(index))!.area; },
  };
}

function applyArtworkUV(geometry: BufferGeometry, lining: boolean, outlines: Map<SectionId, Path2D>) {
  const { position, uv } = geometry.attributes;
  if (!uv || !position) throw new Error('The fabric mesh is missing its source UVs.');
  const islands = lining ? null : assignOuterTriangles(geometry);
  const panels = new Map<SectionId, { weight: number; minX: number; minY: number; maxX: number; maxY: number }>();
  const coords: { section: SectionId; x: number; y: number }[] = [];

  for (let i = 0; i < position.count; i++) {
    const section = islands?.section(i) ?? 'lining';
    const weight = islands?.weight(i) ?? 1;
    const [x, y] = project(section, position.getX(i), position.getY(i), position.getZ(i));
    coords.push({ section, x, y });
    const panel = panels.get(section);
    if (!panel || weight > panel.weight) panels.set(section, { weight, minX: x, minY: y, maxX: x, maxY: y });
    else if (weight === panel.weight) {
      panel.minX = Math.min(panel.minX, x);
      panel.minY = Math.min(panel.minY, y);
      panel.maxX = Math.max(panel.maxX, x);
      panel.maxY = Math.max(panel.maxY, y);
    }
  }
  if (!lining && (panels.size !== 8 || [...panels.values()].some(({ weight }) => weight < 0.1))) {
    throw new Error('The outer fabric could not be mapped to eight panels.');
  }

  const normalized = (point: number, min: number, max: number) =>
    Math.min(1, Math.max(0, (point - min) / Math.max(max - min, 1e-6)));
  const layout = new Float32Array(position.count * 2);
  const points = coords.map(({ section, x, y }, index) => {
    const panel = panels.get(section)!;
    const slot = sectionSlots.get(section)!;
    const extent = tile - padding * 2;
    const u = normalized(x, panel.minX, panel.maxX);
    const v = normalized(y, panel.minY, panel.maxY);
    layout[index * 2] = (slot.x + padding + u * extent) / (columns * tile);
    layout[index * 2 + 1] = (slot.y + padding + v * extent) / (rows * tile);
    return { u, v };
  });

  for (let i = 0; i < points.length; i += 3) {
    const section = coords[i].section;
    const surface = section === 'lining' ? 'lining' : section.endsWith('-roof') ? 'roof' : 'valance';
    const [width, height] = panelSize[surface];
    const a = points[i];
    const b = points[i + 1];
    const c = points[i + 2];
    const area = (b.u - a.u) * (c.v - a.v) - (b.v - a.v) * (c.u - a.u);
    if (Math.abs(area) < 1e-10) continue;
    let path = outlines.get(section);
    if (!path) {
      path = new Path2D();
      outlines.set(section, path);
    }
    // Keep projected triangles wound in the same direction so overlaps still fill.
    path.moveTo(a.u * width, a.v * height);
    const second = area > 0 ? b : c;
    const third = area > 0 ? c : b;
    path.lineTo(second.u * width, second.v * height);
    path.lineTo(third.u * width, third.v * height);
    path.closePath();
  }
  geometry.setAttribute('uv1', new Float32BufferAttribute(layout, 2));
}

export function createFabricAtlas(root: Object3D) {
  const fabric = root.getObjectByName(canopy.fabricNode);
  if (!fabric) throw new Error('The model is missing its fabric node.');
  const canvas = document.createElement('canvas');
  canvas.width = columns * tile;
  canvas.height = rows * tile;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('The browser could not create the fabric texture.');

  const texture = new CanvasTexture(canvas);
  texture.channel = 1;
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const bound = new Set<string>();
  const outlines = new Map<SectionId, Path2D>();
  fabric.traverse((node) => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const material = node.material;
    if (material.name !== canopy.outerMaterial && material.name !== canopy.liningMaterial) return;
    const source = node.geometry;
    if (source.index) node.geometry = source.toNonIndexed();
    applyArtworkUV(node.geometry, material.name === canopy.liningMaterial, outlines);
    if (node.geometry !== source) source.dispose();
    const originalMap = material.map;
    material.map = texture;
    material.color.set('white');
    material.metalness = 0;
    material.roughness = 0.95;
    material.needsUpdate = true;
    originalMap?.dispose();
    if (originalMap?.image instanceof ImageBitmap) originalMap.image.close();
    bound.add(material.name);
  });
  if (bound.size !== 2) {
    texture.dispose();
    throw new Error('The model is missing an outer or inner fabric material.');
  }
  const painted = new Map<SectionId, Designs[SectionId]>();
  let lastImages: ArtworkImages | undefined;

  const paint = (designs: Designs, images: ArtworkImages) => {
    for (const { id, surface } of canopy.sections) {
      if (lastImages === images && painted.get(id) === designs[id]) continue;
      painted.set(id, designs[id]);
      const slot = sectionSlots.get(id)!;
      const [width, height] = panelSize[surface];
      const extent = tile - padding * 2;
      context.fillStyle = designs[id].color;
      context.fillRect(slot.x, slot.y, tile, tile);
      context.save();
      context.translate(slot.x + padding, slot.y + padding);
      context.beginPath();
      context.rect(0, 0, extent, extent);
      context.clip();
      context.scale(extent / width, extent / height);
      paintDesign(context, surface, designs[id], images);
      context.restore();
    }
    lastImages = images;
    texture.needsUpdate = true;
  };
  return { outlines, paint };
}
