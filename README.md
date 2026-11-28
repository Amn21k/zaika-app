# Zaika — QR table ordering

A small, self-contained restaurant ordering app. Each table gets a QR code that opens
that table's menu on a phone. Orders go to a live kitchen display over Socket.IO, and
guests watch their order move from **Placed → Preparing → Ready → Served** in real time.

```
Guest phone (QR)          Server                  Kitchen screen
  /t/4  ──POST order──▶  Express + Socket.IO  ──▶  /kitchen
        ◀──live status──────  data/orders.json  ◀──status updates──
```

## Run it

```bash
npm start
```

Then open:

| Page | URL |
| --- | --- |
| Landing | http://localhost:3000 |
| Guest menu, table 1 | http://localhost:3000/t/1 |
| Kitchen display | http://localhost:3000/kitchen |
| Printable QR sheet | http://localhost:3000/qr |

`npm run dev` restarts on file changes.

### Trying it with a phone

Put the phone on the same Wi-Fi as the machine running the server, then scan a code
from `/qr`. If the sheet was generated while you were on `localhost`, Zaika swaps in
the machine's LAN IP automatically so the code is scannable.

If the server is behind a proxy, NAT, or a tunnel, set the public address explicitly:

```bash
PUBLIC_URL=https://zaika.example.com npm start
```

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `TABLES` | `12` | Number of tables (`/t/1` … `/t/N`) |
| `PUBLIC_URL` | auto | Base URL encoded into QR codes |

## Menu and orders

- **`data/menu.json`** — categories, dishes, prices (in ₹), veg/non-veg flags and tags.
  Edit it and refresh; no build step.
- **`data/orders.json`** — order history, written automatically. Delete it to reset.
  (Order numbers continue from the saved `seq` value.)

Orders are validated server-side: unknown items are rejected, quantities must be
1–20, and totals are always recalculated from the menu — the client can't set prices.

Status transitions are enforced:

```
placed ──▶ preparing ──▶ ready ──▶ served
   │            │
   └────────────┴──▶ cancelled
```

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/menu` | Full menu |
| `GET` | `/api/config` | Restaurant name, table count |
| `GET` | `/api/orders?open=1&table=4` | List orders |
| `POST` | `/api/orders` | Create `{ table, items: [{ id, qty }], note }` |
| `PATCH` | `/api/orders/:id` | Update `{ status }` |
| `GET` | `/qr/:table` | PNG QR code for a table |

Socket events: `join` (`{ table }` or `{ role: "kitchen" }`), `orders:sync`,
`order:new`, `order:updated`.

## Layout

```
server.js            Express routes, QR generation, Socket.IO rooms
lib/store.js         Menu index, order state, validation, JSON persistence
data/menu.json       The menu
data/orders.json     Created at runtime
public/
  index.html         Landing page
  customer.html      Guest menu + cart + live tracker
  kitchen.html       Kitchen display
  qr.html            Printable QR sheet
  css/                style.css (shared), customer.css, kitchen.css
  js/                 customer.js, kitchen.js, qr.js
```

## Notes

This is a demo, not a production POS: there is no authentication, no payments and no
per-staff roles. The kitchen screen is open to anyone who can reach `/kitchen` — put it
behind auth before using it for real.
