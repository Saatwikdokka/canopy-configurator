# Canopy Configurator

React, TypeScript, and Three.js tent configurator with synchronized 2D artwork and 3D preview, mock Shopify pricing and cart, and a production PDF download.

## Run the source

Use Node.js 22.12 or later. Place the three supplied GLBs in `public/models/` with their original filenames. In the review archive, those files are in `demo/models/`.

```sh
npm ci
npm run dev
```

Run `npm run build` to type-check and create the static build in `dist/`. Run `npm run preview` to preview it locally. For the bundled demo, run `node serve-demo.mjs` at the archive root.

## Architecture

The interface uses locally bundled Archivo and Source Sans 3. Their SIL Open Font Licenses are in public/font-licenses/.

- **Product and assets.** `src/product.ts` defines the variants and nine customizable sections. The supplied models are `Tent_5_5.glb`, `Tent 6.5_6.5.glb`, and `Tent_8_8.glb`. The largest supplied asset is the default. The archive contains three sizes and no standalone wall geometry. Models load one at a time.
- **Configuration and previews.** `src/configuration.ts` defines the versioned design, including layer order and normalized placement. Browser storage restores edits between reloads. `src/fabric.ts` resolves outer sections from the GLB UV seams, builds the corresponding editor outlines, and adds artwork UVs while preserving the source material maps. `src/artwork.ts` draws both previews.
- **Pricing and cart.** `src/commerce.ts` contains the replaceable pricing service and cart adapter. Prices use integer USD cents. The panel cancels obsolete quotes, and the adapter revalidates the submitted design and totals. The mock cart lives for the current page session. A live integration should calculate and validate prices on the server, persist designs by configuration ID, and map variants to actual Shopify merchandise IDs. The quote is passed as cart-line metadata through the [Shopify cart line schema](https://shopify.dev/docs/api/storefront/latest/input-objects/cartlineinput).
- **Production PDF.** The on-demand export includes two 3D views, fabric colors, artwork proofs, and placement measurements. It embeds the versioned design as JSON and shares the cart's configuration ID.

## Embed the demo

Serve the static build from an HTTPS origin or a local loopback server. The build supports subdirectories. An external page can embed it with:

```html
<iframe
  src="https://your-private-host.example/canopy/"
  title="Canopy Configurator"
  width="100%"
  height="900"
  style="border: 0"
></iframe>
```

Use the approved private sharing method for the assessment assets. The source repository excludes the GLBs, dependencies, and generated build.
