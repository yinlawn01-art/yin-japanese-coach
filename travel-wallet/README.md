# Travel Wallet

A phone-wallet for travel documents. Store up to 10 PDFs, Word/Excel files, and photos on this device. No account. Files stay in the browser (IndexedDB) and survive refresh.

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
- Tap a card to preview (images and PDFs), then download, share, or delete
- Ten cards maximum — empty slots stay visible until they are filled

## Build

```bash
npm run build
npm run preview
```
