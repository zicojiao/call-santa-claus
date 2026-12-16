# Asset provenance and scope

The project artwork (Santa, Mrs. Claus, Comet, the North Pole scenery, seasonal decorations, phone logo and sharing art) was generated with GPT Image for this project. Runtime exports and available masters are included. No competitor app bundle or downloaded competitor media is included.

Generated artwork is supplied for this example; the MIT code license does not guarantee exclusive copyright or suitability as someone else's brand. Replace it as appropriate for your product.

Fraunces and Nunito Sans fonts retain their SIL Open Font License files in `public/fonts/`. Those licenses apply to fonts separately from the MIT code license.

The Agora logo is a third-party trademark used for attribution. The MIT license does not grant trademark rights or imply endorsement. Review applicable brand usage rules before changing its use.

The waiting view uses the project’s generated portrait. Spatius avatars and ElevenLabs voices require provider access and the applicable usage rights.

Optional export scripts operate on local masters: `uv run scripts/export-images.py`, `uv run scripts/export-launch.py`, and `node scripts/export-home-images.mjs`. Normal builds use the committed runtime assets and do not require Python or an image-generation service.

## README screenshots

`docs/images/call-santa-claus.png` is a 390 × 844 mobile-viewport capture of the hosted Santa call with Spatius, taken on 2026-12-07. It documents the product UI and does not grant rights to reuse the provider character as an avatar asset.

`docs/images/santa-voice-call.webp` captures a connected Santa voice call in the local open-source example on 2026-12-01. The app had received Santa’s speech when the screenshot was taken. The capture uses a 357 × 678 CSS-pixel mobile viewport and no personalization. The voice screenshot is 714 × 1356 pixels.

`public/brand/og-image.jpg` is the separate social sharing image, exported from `public/brand/share-source.png`.

## Recipes catalog cover

`public/brand/recipe-cover.webp` reuses the project's original GPT Image sharing artwork. `node scripts/export-recipe-cover.mjs` exports a 1200px-wide WebP from `public/brand/og-image.jpg`, with a 150,000-byte limit. No new scene or third-party logo was generated. This illustration is retained as an alternative; the catalog submission uses the call-screen cover below.

## Recipes cover with the call screen

`public/brand/recipe-device-cover.webp` (1200 × 675) pairs the hosted Spatius call capture at `docs/images/call-santa-claus.png` with a title layout. The complete screen is resized without retouching, generated UI or a replacement avatar. `docs/images/call-santa-claus.webp` is a 600px-wide copy for both tutorials.

Run `node scripts/export-recipe-device-cover.mjs` to reproduce both exports. The cover must remain below 150,000 bytes. The catalog references the cover's public raw URL and the original screenshot's GitHub source link. This documentation image does not grant rights to reuse the provider's character as an avatar asset.

## Spatius recipe cover

`docs/images/spatius-santa-web-avatar-cover.webp` (1200 × 675) depicts a video call on Christmas morning. The large tile uses the project's generated Santa portrait from `public/images/santa.webp`, and the small tile uses a photo by Carlos Roberto. The tree and gifts are from a photo by Laura James. A snowy forest by Elina Volkova appears through the illustrated window, with falling snow added. The Agora and Spatius wordmarks sit in the lower-left corner. [Child portrait](https://www.pexels.com/photo/cute-child-in-santa-hat-with-christmas-tree-background-35390408/) · [Tree and gifts](https://www.pexels.com/photo/decorated-christmas-tree-with-wrapped-gifts-and-candles-in-cozy-apartment-6102553/) · [Snowy forest](https://www.pexels.com/photo/beautiful-snow-covered-pine-trees-in-a-winter-forest-19296658/) · [Pexels license](https://www.pexels.com/license/) · [Spatius wordmark](https://www.spatius.ai/assets/spatius-combination-white.DDfhzlse.svg)
