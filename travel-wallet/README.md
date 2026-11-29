# Travel Wallet

A phone-wallet for travel documents. Five folder tabs on the right, each with up to 10 PDFs, Word/Excel files, and photos. No account. Files stay in the browser (IndexedDB, one store per tab) and survive refresh.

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
- Each folder has its own 10 slots.
- Ten cards maximum per folder — empty slots stay visible until they are filled

## iPhone

Laid out for iPhone 15 Pro Max at a CSS viewport of **430×932**. Safe-area insets keep content below the Dynamic Island and above the home indicator. The billfold fills the phone with no page overflow. Add to Home Screen uses the leather-wallet PNG (`apple-touch-icon.png` 180, plus 192/512/1024) with a cache-busting `?v=glyph` so iOS does not keep a screenshot or a wallet-on-a-plate icon, and a 1290×2796 splash.

## Home screen widget

True iOS widgets (WidgetKit / Lock Screen / StandBy) need a native wrapper. A website cannot install those.

What this PWA *can* ship:

- **Install the wallet:** iPhone Safari → Share → **Add to Home Screen**. Android Chrome can install from the browser menu. The web app manifest marks it `standalone`, with Apple `apple-mobile-web-app-capable` meta so it opens like an app (no Safari chrome).
- **Compact widget view:** open `/widget` (or `/widget.html`). It shows 2–4 card names and the slot count. Tap the tile to open the full wallet.
- **Pin the compact tile:** while on `/widget`, Add to Home Screen. That is an iOS web clip / installed PWA shortcut, not WidgetKit. Android can also long-press the installed app icon and use the **Wallet widget** manifest shortcut.
- Manifest `shortcuts` are included for browsers that support them (Chrome/Android). iOS Safari does not show those shortcuts.

## Offline

After the first visit (or Add to Home Screen), the service worker precaches the app shell: HTML, JS, CSS, icons, fonts, manifests, splash, `widget.html`, and the pdf.js chunks. Precache failures abort install instead of leaving a half-empty cache. `/` and `/widget` are aliased to the cached HTML so those routes work offline. pdf.js is bundled and does not fetch WASM, CMaps, or system fonts. Documents already in IndexedDB still preview, add, rename, replace, and delete with no network. An **Offline** pill appears when `navigator.onLine` is false. Each folder uses its own IndexedDB store (`docs-tab-1` … `docs-tab-5`). A blocked or half-upgraded database (Safari / iOS PWA / private mode) no longer blanks the app: missing stores are created, the old `documents` store is copied into the first folder, and the wallet still opens if one folder fails. There is no backend and no secrets.

## Demo seed (local only)

Production and published builds always open with **empty slots** (0 / 10 per folder). They never auto-fill demo cards. The first launch of this version also clears cards left in IndexedDB from earlier demos; folder names and colors stay. After that, only the user adds or removes cards.

`?seed=1` wipes IndexedDB and loads sample cards **only while `npm run dev` is running**. Production builds drop that module and ignore the query, so a published URL cannot fill someone’s wallet.

## Build

```bash
npm run build
npm run preview
```
