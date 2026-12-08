import { canopy, defaultSectionColors } from './product';
import type { Configuration } from './configuration';
import { configurationId } from './configuration-id';

export type PricingInput = {
  variantId: string;
  colorSections: number;
  textLayers: number;
  imageLayers: number;
};

type Charge = { code: string; label: string; quantity: number; amountCents: number };

export type Quote = {
  id: string;
  pricingKey: string;
  variantId: string;
  currency: 'USD';
  baseCents: number;
  charges: readonly Charge[];
  totalCents: number;
};

export interface PricingService {
  quote(input: PricingInput, signal: AbortSignal): Promise<Quote>;
}

type CartLineInput = {
  merchandiseId: string;
  quantity: number;
  attributes: { key: string; value: string }[];
};
type CartRequest = { configuration: Configuration; quote: Quote; requestId: string };
export type CartReceipt = {
  configurationId: string;
  line: CartLineInput;
  quote: Quote;
  itemCount: number;
};

export interface CartAdapter {
  add(request: CartRequest): Promise<CartReceipt>;
}

const catalog = new Map([
  ['5x5', { baseCents: 24900, merchandiseId: 'gid://shopify/ProductVariant/10001' }],
  ['6-5x6-5', { baseCents: 32900, merchandiseId: 'gid://shopify/ProductVariant/10002' }],
  ['8x8', { baseCents: 42900, merchandiseId: 'gid://shopify/ProductVariant/10003' }],
]);
const surcharge = [
  { code: 'colorSections', label: 'Custom fabric colors', unitCents: 800 },
  { code: 'textLayers', label: 'Text layers', unitCents: 500 },
  { code: 'imageLayers', label: 'Uploaded images', unitCents: 1200 },
] as const;

export function pricingInput(configuration: Configuration): PricingInput {
  let colorSections = 0;
  let textLayers = 0;
  let imageLayers = 0;
  for (const { id, surface } of canopy.sections) {
    const design = configuration.sections[id];
    if (design.color.toLowerCase() !== defaultSectionColors[surface]) colorSections++;
    for (const layer of design.artwork) {
      if (layer.kind === 'image') imageLayers++;
      else if (layer.text.trim()) textLayers++;
    }
  }
  return { variantId: configuration.variantId, colorSections, textLayers, imageLayers };
}

export function pricingKey(input: PricingInput): string {
  return JSON.stringify([input.variantId, input.colorSections, input.textLayers, input.imageLayers]);
}

function calculate(input: PricingInput): Omit<Quote, 'id'> {
  const variant = catalog.get(input.variantId);
  if (!variant) throw new Error('This size is unavailable.');
  const charges = surcharge.flatMap(({ code, label, unitCents }) => {
    const quantity = input[code];
    return quantity ? [{ code, label, quantity, amountCents: unitCents * quantity }] : [];
  });
  return {
    pricingKey: pricingKey(input),
    variantId: input.variantId,
    currency: 'USD',
    baseCents: variant.baseCents,
    charges,
    totalCents: variant.baseCents + charges.reduce((total, charge) => total + charge.amountCents, 0),
  };
}

function serviceDelay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export const mockPricingService: PricingService = {
  async quote(input, signal) {
    await serviceDelay(280, signal);
    return { ...calculate(input), id: crypto.randomUUID() };
  },
};

const cartItems = new Map<string, { configuration: Configuration; receipt: CartReceipt }>();

export const mockShopifyCart: CartAdapter = {
  async add({ configuration, quote, requestId }) {
    const expected = calculate(pricingInput(configuration));
    if (quote.pricingKey !== expected.pricingKey || quote.variantId !== expected.variantId ||
        quote.totalCents !== expected.totalCents || quote.currency !== expected.currency) {
      throw new Error('The quote changed. Refresh the price and try again.');
    }

    const id = await configurationId(configuration);
    await serviceDelay(240);
    const existing = cartItems.get(requestId);
    if (existing) {
      if (existing.receipt.configurationId !== id) throw new Error('The cart request no longer matches this design.');
      return existing.receipt;
    }
    const line: CartLineInput = {
      merchandiseId: catalog.get(expected.variantId)!.merchandiseId,
      quantity: 1,
      attributes: [
        { key: 'configuration_id', value: id },
        { key: 'quote_id', value: quote.id },
        { key: 'quoted_total_minor', value: String(expected.totalCents) },
        { key: 'quoted_currency', value: expected.currency },
      ],
    };
    const receipt = { configurationId: id, quote: { ...expected, id: quote.id }, line, itemCount: cartItems.size + 1 };
    cartItems.set(requestId, { configuration: structuredClone(configuration), receipt });
    return receipt;
  },
};
