export type ModelVariant = {
  id: string;
  label: string;
  file: string;
  frameNodes: readonly [legs: string, mechanism: string];
};

export const sides = [
  { id: 'front', label: 'Front', direction: [0, 1] },
  { id: 'right', label: 'Right', direction: [1, 0] },
  { id: 'back', label: 'Back', direction: [0, -1] },
  { id: 'left', label: 'Left', direction: [-1, 0] },
] as const;

export type Side = (typeof sides)[number]['id'];
export type Surface = 'roof' | 'valance' | 'lining';
export type SectionId = `${Side}-${Exclude<Surface, 'lining'>}` | 'lining';
export type Section = { id: SectionId; surface: Surface; label: string };

export const canopy = {
  name: 'Pop-up canopy',
  defaultVariantId: '8x8',
  variants: [
    { id: '5x5', label: '5 × 5', file: 'Tent_5_5.glb', frameNodes: ['leg5', 'mechanism3'] },
    { id: '6-5x6-5', label: '6.5 × 6.5', file: 'Tent 6.5_6.5.glb', frameNodes: ['leg', 'mechanism'] },
    { id: '8x8', label: '8 × 8', file: 'Tent_8_8.glb', frameNodes: ['leg', 'mechanism'] },
  ] satisfies ModelVariant[],
  fabricNode: 'fabric',
  outerMaterial: 'fabric_Mat',
  liningMaterial: 'Inner_fabric',
  sections: [
    ...sides.flatMap(({ id, label }): Section[] => [
      { id: `${id}-roof`, surface: 'roof', label: `${label} roof` },
      { id: `${id}-valance`, surface: 'valance', label: `${label} valance` },
    ]),
    { id: 'lining', surface: 'lining', label: 'Inner lining' },
  ] satisfies Section[],
};

export const defaultSectionColors: Record<Surface, string> = {
  roof: '#eab645', valance: '#eab645', lining: '#eee6ce',
};

export const panelSize: Record<Surface, readonly [width: number, height: number]> = {
  roof: [560, 285], valance: [560, 104], lining: [440, 440],
};
