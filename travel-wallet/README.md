# Travel Wallet

A phone-wallet for travel documents. Five folder tabs on the right, each with up to 5 PDFs, Word/Excel files, and photos. No account. Files stay in the browser (IndexedDB, one store per tab) and survive refresh.

This is a **progressive web app**, not a native App Store app.

## Run locally

```bash
cd travel-wallet
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

## Use it

- Tap **Add document** or drop a file onto the wallet
- Name the card (Passport, ID(Taiwan), ID(Singapore), Travel doc1–5, Booking, …) and rename it later if you need to
- Tap a card’s **name** to rename it. Tap the **pencil** to replace the file or remove the card. Tap the rest of a filled card to open the document full screen. Photos preview in place. Multi-page PDFs render with pdf.js and scroll. Word and Excel files that can’t display in Safari get Open and Download instead of a dead end. Tap the screen again (or outside the fallback card) to return to the wallet.
- Five folders on the right edge. Tap a tab to open it; tap the open tab’s name to rename it. Tap the color dot on a tab to change that folder’s color. Pencil → **Card color** to recolor a slot. Colors are stored in IndexedDB.
- Each folder has its own 5 slots.
- Five cards maximum per folder for new files — empty slots stay visible until they are filled. Cards already stored above that (from the old 10-slot layout) are kept and stay tappable; they are not deleted.

## iPhone

Laid out for iPhone 15 Pro Max at a CSS viewport of **430×932**. Safe-area insets keep content below the Dynamic Island and above the home indicator. The billfold fills the phone with no page overflow. Add to Home Screen uses the leather-wallet PNG (`apple-touch-icon.png` and `apple-touch-icon-180x180.png` 180, plus 192/512/1024). Cache-bust with `?v=leather` so iOS drops a screenshot, a wallet-on-a-plate icon, or a generated letter tile. iOS also auto-requests `/apple-touch-icon-180x180.png` with no query string; that file is shipped so a missing conventional path does not fall back to a black “W”. After this ships, delete the old home-screen icon and Add to Home Screen again from the wallet page (not from a sign-in wall). Splash is 1290×2796.

## Home screen widget

True iOS widgets (WidgetKit / Lock Screen / StandBy) need a native wrapper. A website cannot install those.

What this PWA *can* ship:

- **Install the wallet:** iPhone Safari → Share → **Add to Home Screen**. Android Chrome can install from the browser menu. The web app manifest marks it `standalone`, with Apple `apple-mobile-web-app-capable` meta so it opens like an app (no Safari chrome).
- **Compact widget view:** open `/widget` (or `/widget.html`). It shows 2–4 card names and the slot count. Tap the tile to open the full wallet.
- **Pin the compact tile:** while on `/widget`, Add to Home Screen. That is an iOS web clip / installed PWA shortcut, not WidgetKit. Android can also long-press the installed app icon and use the **Wallet widget** manifest shortcut.
- Manifest `shortcuts` are included for browsers that support them (Chrome/Android). iOS Safari does not show those shortcuts.

## Offline

After the first visit (or Add to Home Screen), the service worker precaches the app shell: HTML, JS, CSS, icons, fonts, manifests, splash, `widget.html`, and the pdf.js chunks. Precache failures abort install instead of leaving a half-empty cache. `/` and `/widget` are aliased to the cached HTML so those routes work offline. pdf.js is bundled and does not fetch WASM, CMaps, or system fonts. Documents already in IndexedDB still preview, add, rename, replace, and delete with no network. File bytes are stored as `Uint8Array` (not a `File`/`Blob` handle) so photos and PDFs still preview after Safari kills the PWA. An **Offline** pill appears when `navigator.onLine` is false. Each folder uses its own IndexedDB store (`docs-tab-1` … `docs-tab-5`). A blocked or half-upgraded database (Safari / iOS PWA / private mode) no longer blanks the app: missing stores are created, the old `documents` store is copied into the first folder, and the wallet still opens if one folder fails. There is no backend and no secrets.

## Safari sign-in on the published URL

Safari asking for a Grok/Cursor account is not an in-app login. The live app is published as **Private** in Cursor Publish Settings, so the host requires a signed-in Cursor/Grok account before the wallet HTML loads. Code cannot change that visibility, unpublish the app, or bypass the host gate. To let anyone open the wallet (and Add to Home Screen without a sign-in page), set the app to **Public** in Publish Settings. Travel Wallet itself has no account, identity check, or Grok gate.

Adding to Home Screen from that sign-in page produces Safari’s default letter icon (black square, white **W**, label like “Wallet doc”) because the host page has no leather `apple-touch-icon`. Add from the wallet after it loads.

## Demo seed (local only)

A new install opens with **empty slots** (0 / 5 per folder). Production never auto-fills demo cards and does not wipe cards already stored on the device.

`?seed=1` wipes IndexedDB and loads sample cards **only while `npm run dev` is running**. Production builds drop that module and ignore the query, so a published URL cannot fill someone’s wallet.

## Build

```bash
npm run build
npm run preview
```
