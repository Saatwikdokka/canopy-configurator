import { canopy } from './product';
import type { Configuration } from './configuration';

export async function configurationId(configuration: Configuration): Promise<string> {
  const panels = canopy.sections.map(({ id }) => {
    const { color, artwork } = configuration.sections[id];
    return [id, color.toLowerCase(), artwork.map((item) => [
      item.id, item.x, item.y, item.width, item.kind,
      ...(item.kind === 'text' ? [item.text, item.color.toLowerCase()] : [item.name, item.src]),
    ])];
  });
  const data = new TextEncoder().encode(JSON.stringify([configuration.version, configuration.variantId, panels]));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return 'cfg_' + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
