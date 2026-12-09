import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Configuration } from './configuration';
import { canopy } from './product';
import type { ArtworkImages } from './artwork';
import { ReportDownload, type PreviewSource } from './report-download';
import {
  mockPricingService, mockShopifyCart, pricingInput, pricingKey, type CartReceipt, type Quote,
} from './commerce';

type QuoteResult =
  | { key: string; attempt: number; kind: 'ready'; quote: Quote }
  | { key: string; attempt: number; kind: 'error' };

function money(cents: number, currency: string) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}

export function PricingPanel({ configuration, images, previewSource, previewReady }: {
  configuration: Configuration;
  images: ArtworkImages;
  previewSource: RefObject<PreviewSource | null>;
  previewReady: boolean;
}) {
  const { variantId, colorSections, textLayers, imageLayers } = pricingInput(configuration);
  const input = useMemo(() => ({ variantId, colorSections, textLayers, imageLayers }),
    [variantId, colorSections, textLayers, imageLayers]);
  const key = pricingKey(input);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<QuoteResult>();
  const [adding, setAdding] = useState(false);
  const [receipt, setReceipt] = useState<CartReceipt>();
  const [cartError, setCartError] = useState<string>();
  const pendingCart = useRef<{ configuration: Configuration; requestId: string } | undefined>(undefined);
  const submitting = useRef(false);
  const current = result?.key === key && result.attempt === attempt ? result : undefined;
  const quote = current?.kind === 'ready' ? current.quote : undefined;
  const addedSize = canopy.variants.find(({ id }) => id === receipt?.quote.variantId)?.label;

  useEffect(() => {
    const request = new AbortController();
    void mockPricingService.quote(input, request.signal).then((nextQuote) => {
      if (!request.signal.aborted) setResult({ kind: 'ready', key, attempt, quote: nextQuote });
    }).catch(() => {
      if (!request.signal.aborted) setResult({ kind: 'error', key, attempt });
    });
    return () => request.abort();
  }, [input, key, attempt]);

  async function addToCart() {
    if (!quote || submitting.current) return;
    submitting.current = true;
    setAdding(true);
    setCartError(undefined);

    try {
      if (pendingCart.current?.configuration !== configuration) {
        pendingCart.current = { configuration, requestId: crypto.randomUUID() };
      }
      const added = await mockShopifyCart.add({ ...pendingCart.current, quote });
      setReceipt(added);
      pendingCart.current = undefined;
    } catch (error) {
      setCartError(error instanceof Error ? error.message : 'Could not add this design. Try again.');
    } finally {
      submitting.current = false;
      setAdding(false);
    }
  }

  return (
    <section id="order-summary" className="panel-group pricing" aria-label="Price and cart">
      <div className="pricing-heading">
        <h2>Your estimate</h2>
        <span className="currency-label">USD</span>
      </div>
      {quote && (
        <dl className="price-breakdown">
          <div><dt>Canopy</dt><dd>{money(quote.baseCents, quote.currency)}</dd></div>
          {quote.charges.map((charge) => (
            <div key={charge.code}>
              <dt>{charge.label} × {charge.quantity}</dt><dd>{money(charge.amountCents, quote.currency)}</dd>
            </div>
          ))}
          <div className="price-total"><dt>Total ({quote.currency})</dt><dd>{money(quote.totalCents, quote.currency)}</dd></div>
        </dl>
      )}
      {!current && <p className="price-message" role="status">Updating price…</p>}
      {current?.kind === 'error' && (
        <div className="quote-error">
          <p role="alert">Could not get a price for this design.</p>
          <button type="button" onClick={() => setAttempt((previous) => previous + 1)}>Retry price</button>
        </div>
      )}
      <button className="add-to-cart" type="button" disabled={!quote || adding} onClick={() => void addToCart()}>
        {adding ? 'Adding to cart…' : 'Add to cart'}
      </button>
      <p className="cart-note">Preview cart only. No payment is taken.</p>
      <ReportDownload configuration={configuration} quote={quote} images={images}
        previewSource={previewSource} previewReady={previewReady} />
      {cartError && <p className="error" role="alert">{cartError}</p>}
      {receipt && (
        <div className="cart-receipt">
          <p role="status">
            Added {addedSize} canopy at {money(receipt.quote.totalCents, receipt.quote.currency)}. Cart contains {receipt.itemCount}{' '}
            {receipt.itemCount === 1 ? 'item' : 'items'}.
          </p>
          <details>
            <summary>Configuration details</summary>
            <dl>
              <dt>Configuration ID</dt><dd><code>{receipt.configurationId}</code></dd>
              <dt>Merchandise ID</dt><dd><code>{receipt.line.merchandiseId}</code></dd>
            </dl>
          </details>
        </div>
      )}
    </section>
  );
}

