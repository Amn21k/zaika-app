'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

// ----------------------------------------------------------------
// Configuration
// ----------------------------------------------------------------

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

// 6 tables, 3 kitchen stations, 3 waiter request types
const TABLES = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'];
const STATIONS = ['Tandoor', 'Curry', 'Drinks'];
const WAITER_TYPES = ['Water', 'Napkins', 'Bill'];

// ----------------------------------------------------------------
// Menu data (Zaika Indian Kitchen)
// ----------------------------------------------------------------

const MENU = {
  restaurant: 'Zaika',
  tagline: 'Indian Kitchen',
  categories: [
    {
      id: 'starters',
      name: 'Starters',
      items: [
        { id: 'paneer-tikka', name: 'Paneer Tikka', price: 320, station: 'Tandoor', veg: true, desc: 'Charred cottage cheese, hung curd marinade, mint chutney.', tags: ['Bestseller'] },
        { id: 'chicken-65', name: 'Chicken 65', price: 340, station: 'Tandoor', veg: false, desc: 'Crisp fried chicken, curry leaf, red chilli and yoghurt dip.', tags: ['Spicy'] },
        { id: 'samosa-chaat', name: 'Samosa Chaat', price: 260, station: 'Curry', veg: true, desc: 'Crushed samosa, chickpeas, tamarind and mint chutneys, sev.' },
        { id: 'tandoori-mushroom', name: 'Tandoori Mushroom', price: 300, station: 'Tandoor', veg: true, desc: 'Button mushrooms, smoked paprika marinade, lemon.' },
        { id: 'amritsari-fish', name: 'Amritsari Fish', price: 380, station: 'Tandoor', veg: false, desc: 'Gram flour crusted river fish, ajwain, kachumber salad.' },
      ],
    },
    {
      id: 'mains',
      name: 'Mains',
      items: [
        { id: 'butter-chicken', name: 'Butter Chicken', price: 420, station: 'Curry', veg: false, desc: 'Tandoori chicken in a slow-simmered tomato and cream gravy.', tags: ['Bestseller'] },
        { id: 'dal-makhani', name: 'Dal Makhani', price: 320, station: 'Curry', veg: true, desc: 'Black lentils, 12 hours on the fire, finished with butter.', tags: ["Chef's pick"] },
        { id: 'paneer-butter-masala', name: 'Paneer Butter Masala', price: 360, station: 'Curry', veg: true, desc: 'Cottage cheese, cashew-tomato gravy, dried fenugreek.' },
        { id: 'rogan-josh', name: 'Rogan Josh', price: 460, station: 'Curry', veg: false, desc: 'Kashmiri mutton curry, fennel, ginger and red chilli.', tags: ['Spicy'] },
        { id: 'hyderabadi-biryani', name: 'Hyderabadi Biryani', price: 380, station: 'Curry', veg: false, desc: 'Dum-cooked basmati, saffron, fried onion, raita.' },
        { id: 'palak-paneer', name: 'Palak Paneer', price: 340, station: 'Curry', veg: true, desc: 'Silken spinach, cottage cheese, garlic tempering.' },
      ],
    },
    {
      id: 'breads',
      name: 'Breads',
      items: [
        { id: 'garlic-naan', name: 'Garlic Naan', price: 80, station: 'Tandoor', veg: true, desc: 'Tandoor-baked, garlic butter, coriander.' },
        { id: 'laccha-paratha', name: 'Laccha Paratha', price: 70, station: 'Tandoor', veg: true, desc: 'Flaky layered whole wheat bread.' },
        { id: 'tandoori-roti', name: 'Tandoori Roti', price: 50, station: 'Tandoor', veg: true, desc: 'Whole wheat, blistered on the tandoor wall.' },
        { id: 'jeera-rice', name: 'Jeera Rice', price: 180, station: 'Curry', veg: true, desc: 'Basmati tempered with cumin and ghee.' },
      ],
    },
    {
      id: 'drinks',
      name: 'Drinks',
      items: [
        { id: 'masala-chai', name: 'Masala Chai', price: 90, station: 'Drinks', veg: true, desc: 'Assam tea, ginger, cardamom, fennel.' },
        { id: 'sweet-lassi', name: 'Sweet Lassi', price: 120, station: 'Drinks', veg: true, desc: 'Thick set curd, sugar, a whisper of rose.' },
        { id: 'mango-lassi', name: 'Mango Lassi', price: 140, station: 'Drinks', veg: true, desc: 'Alphonso pulp, curd, cardamom.', tags: ['Bestseller'] },
        { id: 'lime-soda', name: 'Fresh Lime Soda', price: 100, station: 'Drinks', veg: true, desc: 'Sweet, salted or mixed. Your call.' },
      ],
    },
  ],
};

const ITEMS = new Map();
for (const category of MENU.categories) {
  for (const item of category.items) {
    ITEMS.set(item.id, { ...item, category: category.name, categoryId: category.id });
  }
}

// ----------------------------------------------------------------
// In-memory state (resets on server restart)
// ----------------------------------------------------------------

const state = {
  orders: [],
  requests: [],
  seq: 1000,
};

const clone = (value) => structuredClone(value);
const now = () => new Date().toISOString();

function fail(message) {
  const err = new Error(message);
  err.expected = true;
  throw err;
}

function tableId(value) {
  const id = String(value || '').toUpperCase();
  return TABLES.includes(id) ? id : null;
}

function findOrder(orderId) {
  return state.orders.find((order) => order.id === orderId);
}

function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0) fail('Add at least one item to the order.');
  if (items.length > 40) fail('Too many lines for one order.');

  const merged = new Map();
  for (const line of items) {
    const id = String(line?.id ?? '');
    const qty = Number(line?.qty);
    const item = ITEMS.get(id);
    if (!item) fail(`Unknown menu item: ${id || '(blank)'}`);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) fail('Quantities must be whole numbers from 1 to 20.');
    merged.set(id, (merged.get(id) || 0) + qty);
  }

  let totalQty = 0;
  const lines = [...merged].map(([id, qty]) => {
    const item = ITEMS.get(id);
    totalQty += qty;
    return { id, name: item.name, price: item.price, station: item.station, qty, ready: false };
  });
  if (totalQty > 60) fail('That is a lot of food for one order.');
  return lines;
}

// ----------------------------------------------------------------
// Order actions
// ----------------------------------------------------------------

function placeOrder({ table, items, note = '' }) {
  const id = tableId(table);
  if (!id) fail(`Unknown table. Use ${TABLES[0]}–${TABLES[TABLES.length - 1]}. `);

  const lines = normalizeItems(items);
  state.seq += 1;
  const stamp = now();

  const order = {
    id: `Z-${state.seq}`,
    table: id,
    items: lines,
    total: lines.reduce((sum, line) => sum + line.price * line.qty, 0),
    note: String(note ?? '').trim().slice(0, 240),
    status: 'placed',
    createdAt: stamp,
    updatedAt: stamp,
  };

  state.orders.unshift(order);
  trimHistory();
  return { order: clone(order) };
}

function sendToKitchen({ orderId }) {
  const order = findOrder(orderId);
  if (!order) fail('Order not found.');
  if (order.status !== 'placed') fail(`Order ${order.id} is already ${order.status}.`);

  order.status = 'in_kitchen';
  order.sentAt = now();
  order.updatedAt = order.sentAt;
  return { order: clone(order) };
}

function markReady({ orderId, itemId }) {
  const order = findOrder(orderId);
  if (!order) fail('Order not found.');
  if (order.status === 'paid') fail('This order is already paid.');
  if (order.status === 'placed') fail('Send the order to the kitchen first.');
  if (order.status === 'ready') fail('This order is already ready.');

  if (itemId) {
    const line = order.items.find((item) => item.id === itemId);
    if (!line) fail('That item is not on this order.');
    line.ready = true;
  } else {
    for (const line of order.items) line.ready = true;
  }

  order.updatedAt = now();
  if (order.items.every((line) => line.ready)) {
    order.status = 'ready';
    order.readyAt = order.updatedAt;
  }
  return { order: clone(order) };
}

function callWaiter({ table, type }) {
  const id = tableId(table);
  if (!id) fail('Unknown table.');
  const wanted = WAITER_TYPES.find((name) => name.toLowerCase() === String(type || '').toLowerCase());
  if (!wanted) fail('Request must be Water, Napkins or Bill.');

  const existing = state.requests.find(
    (request) => request.table === id && request.type === wanted && request.status === 'pending',
  );
  if (existing) return { request: clone(existing), duplicate: true };

  const request = {
    id: `R-${crypto.randomUUID().slice(0, 8)}`,
    table: id,
    type: wanted,
    status: 'pending',
    createdAt: now(),
  };
  state.requests.unshift(request);
  return { request: clone(request) };
}

function resolveRequest({ requestId }) {
  const request = state.requests.find((entry) => entry.id === requestId);
  if (!request) fail('Request not found.');
  if (request.status !== 'pending') fail('That request is already resolved.');

  request.status = 'done';
  request.resolvedAt = now();
  return { request: clone(request) };
}

function payBill({ table }) {
  const id = tableId(table);
  if (!id) fail('Unknown table.');

  const stamp = now();
  const open = state.orders.filter((order) => order.table === id && order.status !== 'paid');
  for (const order of open) {
    order.status = 'paid';
    order.paidAt = stamp;
    order.updatedAt = stamp;
  }

  const requests = state.requests.filter((request) => request.table === id && request.status === 'pending');
  for (const request of requests) {
    request.status = 'done';
    request.resolvedAt = stamp;
  }

  return {
    table: id,
    total: open.reduce((sum, order) => sum + order.total, 0),
    orders: open.map(clone),
    requests: requests.map(clone),
    alreadySettled: open.length === 0,
  };
}

function trimHistory() {
  if (state.orders.length <= 400) return;
  for (let index = state.orders.length - 1; index >= 0 && state.orders.length > 400; index -= 1) {
    if (state.orders[index].status === 'paid') state.orders.splice(index, 1);
  }
}

// ----------------------------------------------------------------
// Helper functions
// ----------------------------------------------------------------

function tablesSnapshot() {
  return TABLES.map((id) => {
    const orders = state.orders.filter((order) => order.table === id && order.status !== 'paid');
    const requests = state.requests.filter((request) => request.table === id && request.status === 'pending');
    return {
      id,
      status: requests.some((request) => request.type === 'Bill')
        ? 'bill'
        : orders.length
          ? 'active'
          : 'free',
      openOrders: orders.length,
      due: orders.reduce((sum, order) => sum + order.total, 0),
      requests: requests.map((request) => ({ id: request.id, type: request.type, createdAt: request.createdAt })),
    };
  });
}

function snapshot({ table } = {}) {
  return {
    tables: tablesSnapshot(),
    orders: state.orders
      .filter((order) => !table || order.table === table)
      .map(clone),
    requests: state.requests
      .filter((request) => !table || request.table === table)
      .map(clone),
  };
}

// ----------------------------------------------------------------
// Express app setup
// ----------------------------------------------------------------

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.use(express.static(PUBLIC_DIR));

// ----------------------------------------------------------------
// Routes
// ----------------------------------------------------------------

app.get('/', (req, res) => res.redirect('/table/T1'));

app.get('/table/:id', (req, res) => {
  if (!tableId(req.params.id)) return res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.get('/staff', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'staff.html')));
app.get('/kitchen', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'kitchen.html')));
app.get('/qr', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'qr.html')));

app.get('/api/menu', (req, res) => res.json(MENU));

app.get('/api/config', (req, res) => {
  res.json({
    restaurant: MENU.restaurant,
    tables: TABLES,
    stations: STATIONS,
    baseUrl: `${req.protocol}://${req.get('host')}`,
  });
});

app.get('/api/state', (req, res) => {
  let table;
  if (req.query.table) {
    table = tableId(req.query.table);
    if (!table) return res.status(400).json({ error: 'Unknown table.' });
  }
  res.json(snapshot({ table }));
});

app.post('/api/orders', (req, res) => {
  try {
    const table = tableId(req.body?.table);
    if (!table) return res.status(400).json({ error: `Unknown table. Use ${TABLES.join('–')}.` });

    const order = placeOrder({
      table,
      items: req.body?.items,
      note: req.body?.note,
    });

    res.status(201).json({ order: order.order });
  } catch (err) {
    if (err.expected) return res.status(400).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Server error.' });
  }
});

app.get('/qr/:id', async (req, res, next) => {
  const id = tableId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Unknown table.' });

  const url = `${req.protocol}://${req.get('host')}/table/${id}`;
  try {
    const png = await QRCode.toBuffer(url, {
      type: 'png',
      width: 720,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#1F1B16', light: '#FFFFFF' },
    });
    res
      .type('png')
      .set('Cache-Control', 'public, max-age=3600')
      .set('X-QR-Target', url)
      .send(png);
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------
// Socket.IO setup
// ----------------------------------------------------------------

const http = require('node:http');
const server = http.createServer(app);
// Auto-detect origins for Socket.IO CORS
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      // Allow localhost for development and Render.com domain for production
      const allowedOrigins = ['http://localhost:3000', 'http://127.0.0.1:3000'];
      if (allowedOrigins.includes(origin) || !origin) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    methods: ['GET', 'POST'],
  },
});

function respond(ack, action) {
  try {
    const result = action();
    if (typeof ack === 'function') ack({ ok: true, ...result });
  } catch (err) {
    if (!err.expected) console.error(err);
    if (typeof ack === 'function') ack({ ok: false, error: err.message });
  }
}

function broadcastTables() {
  io.to('staff').emit('tables:update', tablesSnapshot());
}

function broadcastOrder(order) {
  io.to('staff').emit('order:updated', order);
  io.to('kitchen').emit('order:updated', order);
  io.to(`table:${order.table}`).emit('order:updated', order);
}

io.on('connection', (socket) => {
  socket.on('join', (payload, ack) => {
    const data = payload || {};
    if (data.role === 'staff') socket.join('staff');
    if (data.role === 'kitchen') socket.join('kitchen');

    const table = tableId(data.table);
    if (table) socket.join(`table:${table}`);

    const view = table ? snapshot({ table }) : snapshot();
    if (typeof ack === 'function') ack({ ok: true, ...view });
  });

  socket.on('place_order', (payload, ack) => {
    respond(ack, () => {
      const { order } = placeOrder(payload || {});
      io.to('staff').emit('order:new', order);
      io.to(`table:${order.table}`).emit('order:new', order);
      broadcastTables();
      return { order };
    });
  });

  socket.on('send_to_kitchen', (payload, ack) => {
    respond(ack, () => {
      const { order } = sendToKitchen(payload || {});
      broadcastOrder(order);
      broadcastTables();
      return { order };
    });
  });

  socket.on('mark_ready', (payload, ack) => {
    respond(ack, () => {
      const { order } = markReady(payload || {});
      broadcastOrder(order);
      broadcastTables();
      return { order };
    });
  });

  socket.on('call_waiter', (payload, ack) => {
    respond(ack, () => {
      const { request, duplicate } = callWaiter(payload || {});
      if (!duplicate) {
        io.to('staff').emit('waiter:call', request);
        io.to(`table:${request.table}`).emit('waiter:call', request);
        broadcastTables();
      }
      return { request, duplicate: Boolean(duplicate) };
    });
  });

  socket.on('resolve_request', (payload, ack) => {
    respond(ack, () => {
      const { request } = resolveRequest(payload || {});
      io.to('staff').emit('waiter:resolved', request);
      io.to(`table:${request.table}`).emit('waiter:resolved', request);
      broadcastTables();
      return { request };
    });
  });

  socket.on('pay_bill', (payload, ack) => {
    respond(ack, () => {
      const bill = payBill(payload || {});
      io.to('staff').emit('bill:paid', bill);
      io.to(`table:${bill.table}`).emit('bill:paid', bill);
      broadcastTables();
      return bill;
    });
  });
});

// ----------------------------------------------------------------
// Fallback error handlers
// ----------------------------------------------------------------

app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found.' });
  res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error(err);
  if (req.path.startsWith('/api/')) return res.status(500).json({ error: 'Server error.' });
  res.status(500).type('text').send('Something went wrong.');
});

// ----------------------------------------------------------------
// Start server
// ----------------------------------------------------------------

server.listen(PORT, () => {
  const local = `http://localhost:${PORT}`;
  const hostAddr = require('node:os').networkInterfaces();
  const lan = Object.values(hostAddr).flat().find(
    (ip) => ip.family === 'IPv4' && !ip.internal,
  );

  const lines = [
    '',
    '  Zaika is up',
    '  ──────────────────────────────────────────',
    `  Tables       http://localhost:${PORT}/table/T1`,
    `  Staff        http://localhost:${PORT}/staff`,
    `  Kitchen      http://localhost:${PORT}/kitchen`,
    `  QR codes     http://localhost:${PORT}/qr`,
  ];
  if (lan) lines.push(`  From phone   http://${lan.address}:${PORT}/table/T1   (same Wi-Fi)`);
  lines.push('', `  ${TABLES.length} tables · stations: ${STATIONS.join(', ')}`, '');
  console.log(lines.join('\n'));
});