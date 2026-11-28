'use strict';

(() => {
  const $ = (selector) => document.querySelector(selector);

  const match = location.pathname.match(/^\/table\/(T\d+)$/i);
  if (!match) {
    location.replace('/table/T1');
    return;
  }
  const table = match[1].toUpperCase();

  const money = (value) => `₹${value.toLocaleString('en-IN')}`;
  const CART_KEY = `zaika:cart:${table}`;
  const FLOW = ['placed', 'in_kitchen', 'ready'];
  const LABEL = {
    placed: 'Placed',
    in_kitchen: 'In kitchen',
    ready: 'Ready',
    paid: 'Paid',
  };

  let menu = null;
  let itemsById = new Map();
  let cart = loadCart();
  let orders = [];
  let requests = [];
  let socket = null;
  let lastBillAt = 0;

  document.title = `Zaika · Table ${table}`;
  $('#table-no').textContent = table;

  // ------------------------------------------------------------ cart storage

  function loadCart() {
    try {
      const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      return new Map(Array.isArray(raw) ? raw : []);
    } catch {
      return new Map();
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify([...cart]));
    } catch {
      /* storage unavailable — cart still works for this session */
    }
  }

  const cartCount = () => [...cart.values()].reduce((sum, qty) => sum + qty, 0);

  function cartTotal() {
    let total = 0;
    for (const [id, qty] of cart) {
      const item = itemsById.get(id);
      if (item) total += item.price * qty;
    }
    return total;
  }

  // ------------------------------------------------------------ menu

  async function loadMenu() {
    try {
      const res = await fetch('/api/menu');
      if (!res.ok) throw new Error('The menu is unavailable right now.');
      menu = await res.json();

      for (const category of menu.categories) {
        for (const item of category.items) itemsById.set(item.id, item);
      }

      for (const id of [...cart.keys()]) {
        if (!itemsById.has(id)) cart.delete(id);
      }
      saveCart();

      renderCategories();
      renderMenu();
      updateCartUI();
    } catch (err) {
      const root = $('#menu');
      root.innerHTML = '';
      const message = document.createElement('p');
      message.className = 'cart-empty';
      message.textContent = err.message || 'Could not load the menu.';
      root.append(message);
    }
  }

  function renderCategories() {
    const nav = $('#cats');
    nav.innerHTML = '';
    for (const category of menu.categories) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = category.name;
      chip.dataset.target = `cat-${category.id}`;
      chip.addEventListener('click', () => {
        document.getElementById(`cat-${category.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      nav.append(chip);
    }
    nav.firstElementChild?.classList.add('active');
  }

  function renderMenu() {
    const root = $('#menu');
    root.innerHTML = '';

    for (const category of menu.categories) {
      const section = document.createElement('section');
      section.className = 'cat';
      section.id = `cat-${category.id}`;

      const title = document.createElement('h2');
      title.className = 'cat-title';
      title.textContent = category.name;
      section.append(title);

      for (const item of category.items) section.append(itemCard(item));
      root.append(section);
    }
  }

  function itemCard(item) {
    const card = document.createElement('article');
    card.className = 'item';
    card.dataset.id = item.id;

    const main = document.createElement('div');

    const heading = document.createElement('h3');
    const veg = document.createElement('span');
    veg.className = item.veg ? 'veg' : 'veg nonveg';
    veg.title = item.veg ? 'Vegetarian' : 'Non-vegetarian';
    heading.append(veg, document.createTextNode(item.name));

    if (item.tags && item.tags.length) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = item.tags[0];
      heading.append(tag);
    }

    const desc = document.createElement('p');
    desc.className = 'desc';
    desc.textContent = item.desc;

    const price = document.createElement('div');
    price.className = 'price';
    price.textContent = money(item.price);

    main.append(heading, desc, price);

    const action = document.createElement('div');
    action.className = 'item-action';

    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'add-btn';
    add.dataset.act = 'inc';
    add.dataset.id = item.id;
    add.textContent = 'Add';

    const stepper = document.createElement('div');
    stepper.className = 'stepper';
    stepper.hidden = true;

    const minus = document.createElement('button');
    minus.type = 'button';
    minus.dataset.act = 'dec';
    minus.dataset.id = item.id;
    minus.setAttribute('aria-label', `Remove one ${item.name}`);
    minus.textContent = '−';

    const qty = document.createElement('span');
    qty.className = 'qty';
    qty.textContent = '0';

    const plus = document.createElement('button');
    plus.type = 'button';
    plus.dataset.act = 'inc';
    plus.dataset.id = item.id;
    plus.setAttribute('aria-label', `Add one ${item.name}`);
    plus.textContent = '+';

    stepper.append(minus, qty, plus);
    action.append(add, stepper);
    card.append(main, action);
    return card;
  }

  // ------------------------------------------------------------ cart ui

  function changeQty(id, delta) {
    if (!itemsById.has(id)) return;
    const next = Math.min(20, Math.max(0, (cart.get(id) || 0) + delta));
    if (next === 0) cart.delete(id);
    else cart.set(id, next);
    saveCart();
    updateCartUI();
  }

  function updateCartUI() {
    for (const card of document.querySelectorAll('.item')) {
      const qty = cart.get(card.dataset.id) || 0;
      const add = card.querySelector('.add-btn');
      const stepper = card.querySelector('.stepper');
      if (!add || !stepper) continue;
      add.hidden = qty > 0;
      stepper.hidden = qty === 0;
      const value = stepper.querySelector('.qty');
      if (value) value.textContent = String(qty);
    }

    const count = cartCount();
    $('#cartbar').hidden = count === 0;
    $('#cart-count').textContent = `${count} item${count === 1 ? '' : 's'}`;
    $('#cart-total').textContent = money(cartTotal());
    $('#sheet-total').textContent = money(cartTotal());

    if ($('#sheet').classList.contains('open')) renderCartRows();
    $('#place-order').disabled = count === 0;
  }

  function renderCartRows() {
    const root = $('#cart-items');
    root.innerHTML = '';

    if (cart.size === 0) {
      const empty = document.createElement('p');
      empty.className = 'cart-empty';
      empty.textContent = 'Your cart is empty. Add something tasty from the menu.';
      root.append(empty);
      return;
    }

    for (const [id, qty] of cart) {
      const item = itemsById.get(id);
      if (!item) continue;

      const row = document.createElement('div');
      row.className = 'cart-row';
      row.dataset.id = id;

      const info = document.createElement('div');
      const name = document.createElement('div');
      name.className = 'c-name';
      name.textContent = item.name;
      const unit = document.createElement('div');
      unit.className = 'c-price';
      unit.textContent = `${money(item.price)} each`;
      info.append(name, unit);

      const stepper = document.createElement('div');
      stepper.className = 'stepper';

      const minus = document.createElement('button');
      minus.type = 'button';
      minus.dataset.act = 'dec';
      minus.dataset.id = id;
      minus.setAttribute('aria-label', `Remove one ${item.name}`);
      minus.textContent = '−';

      const count = document.createElement('span');
      count.className = 'qty';
      count.textContent = String(qty);

      const plus = document.createElement('button');
      plus.type = 'button';
      plus.dataset.act = 'inc';
      plus.dataset.id = id;
      plus.setAttribute('aria-label', `Add one ${item.name}`);
      plus.textContent = '+';

      stepper.append(minus, count, plus);

      const line = document.createElement('div');
      line.className = 'c-line';
      line.textContent = money(item.price * qty);

      row.append(info, stepper, line);
      root.append(row);
    }
  }

  function openSheet() {
    if (cart.size === 0) return;
    renderCartRows();
    $('#sheet').classList.add('open');
    $('#sheet').setAttribute('aria-hidden', 'false');
    $('#backdrop').classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeSheet() {
    $('#sheet').classList.remove('open');
    $('#sheet').setAttribute('aria-hidden', 'true');
    $('#backdrop').classList.remove('open');
    document.body.style.overflow = '';
  }

  // ------------------------------------------------------------ socket helpers

  function request(event, payload) {
    return new Promise((resolve, reject) => {
      if (!socket || !socket.connected) {
        reject(new Error('Not connected to the server. Ask a server for help.'));
        return;
      }
      socket.timeout(6000).emit(event, payload, (err, res) => {
        if (err) {
          reject(new Error('The server did not respond. Please try again.'));
          return;
        }
        if (!res || !res.ok) {
          reject(new Error(res?.error || 'Something went wrong.'));
          return;
        }
        resolve(res);
      });
    });
  }

  function setLive(online, label) {
    const el = $('#live');
    el.classList.toggle('off', !online);
    $('#live-label').textContent = label || (online ? 'Live' : 'Offline');
  }

  function connect() {
    if (typeof io !== 'function') {
      setLive(false, 'Offline');
      return;
    }

    socket = io();

    socket.on('connect', () => {
      setLive(true, 'Live');
      socket.emit('join', { table }, (res) => {
        if (res && res.ok) applyState(res);
      });
    });

    socket.on('disconnect', () => setLive(false, 'Reconnecting'));
    socket.on('connect_error', () => setLive(false, 'Offline'));

    socket.on('order:new', upsertOrder);
    socket.on('order:updated', upsertOrder);

    socket.on('waiter:call', (req) => {
      if (req && req.table === table) upsertRequest(req);
    });

    socket.on('waiter:resolved', (req) => {
      if (!req || req.table !== table) return;
      requests = requests.filter((entry) => entry.id !== req.id);
      renderWaiter();
    });

    socket.on('bill:paid', settleBill);
  }

  // ------------------------------------------------------------ orders + bill

  function applyState(state) {
    orders = (state.orders || [])
      .filter((order) => order.table === table && order.status !== 'paid')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    requests = (state.requests || []).filter(
      (request) => request.table === table && request.status === 'pending',
    );
    renderOrders();
    renderWaiter();
  }

  function upsertOrder(order) {
    if (!order || order.table !== table) return;
    if (order.status === 'paid') {
      orders = orders.filter((entry) => entry.id !== order.id);
    } else {
      const index = orders.findIndex((entry) => entry.id === order.id);
      if (index >= 0) orders[index] = order;
      else orders.push(order);
      orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    renderOrders();
  }

  function upsertRequest(request) {
    if (!request || request.table !== table) return;
    if (request.status !== 'pending') {
      requests = requests.filter((entry) => entry.id !== request.id);
    } else if (!requests.some((entry) => entry.id === request.id)) {
      requests.unshift(request);
    }
    renderWaiter();
  }

  function renderOrders() {
    const section = $('#orders-section');
    const root = $('#orders');
    root.innerHTML = '';

    const due = orders.reduce((sum, order) => sum + order.total, 0);

    if (orders.length === 0) {
      section.hidden = true;
      $('#bill-card').hidden = true;
      return;
    }

    section.hidden = false;
    for (const order of orders.slice(0, 6)) root.append(orderCard(order));

    $('#bill-card').hidden = due === 0;
    $('#bill-total').textContent = money(due);
    $('#pay-bill').textContent = `Pay ${money(due)}`;
  }

  function orderCard(order) {
    const card = document.createElement('article');
    card.className = `order-card${order.status === 'ready' ? ' ready' : ''}`;

    const top = document.createElement('div');
    top.className = 'order-top';

    const code = document.createElement('span');
    code.className = 'order-code';
    code.textContent = `ORDER ${order.id} · ${timeAgo(order.createdAt)}`;

    const status = document.createElement('span');
    status.className = `status ${order.status}`;
    status.textContent = LABEL[order.status] || order.status;

    top.append(code, status);
    card.append(top);

    const lines = document.createElement('ul');
    lines.className = 'order-lines';
    for (const line of order.items) {
      const li = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = line.name;
      if (line.ready) label.classList.add('line-ready');
      const qty = document.createElement('span');
      qty.className = 'q';
      qty.textContent = `×${line.qty}`;
      li.append(label, qty);
      lines.append(li);
    }
    card.append(lines);

    const total = document.createElement('div');
    total.className = 'order-total';
    const totalLabel = document.createElement('span');
    totalLabel.textContent = 'Total';
    const totalValue = document.createElement('span');
    totalValue.textContent = money(order.total);
    total.append(totalLabel, totalValue);
    card.append(total);

    card.append(progress(order));

    if (order.status === 'ready') {
      const hint = document.createElement('p');
      hint.className = 'ready-hint';
      hint.textContent = 'Your food is ready — a server is bringing it over.';
      card.append(hint);
    }

    if (order.note) {
      const note = document.createElement('p');
      note.className = 'order-note';
      note.textContent = `“${order.note}”`;
      card.append(note);
    }

    return card;
  }

  function progress(order) {
    const list = document.createElement('ol');
    list.className = 'steps';
    const current = FLOW.indexOf(order.status);

    for (const [index, step] of FLOW.entries()) {
      const li = document.createElement('li');
      if (index < current) li.className = 'done';
      else if (index === current) li.className = 'current';

      const dot = document.createElement('span');
      dot.className = 'dot';
      const label = document.createElement('span');
      label.textContent = step === 'in_kitchen' ? 'Kitchen' : LABEL[step];
      li.append(dot, label);
      list.append(li);
    }

    return list;
  }

  function renderWaiter() {
    for (const button of document.querySelectorAll('.waiter-btn')) {
      const type = button.dataset.waiter;
      const pending = requests.some((request) => request.type === type);
      button.disabled = pending;
      button.classList.toggle('pending', pending);
      const label = button.querySelector('.w-label');
      if (label) label.textContent = pending ? 'On the way' : type;
    }
  }

  function settleBill(bill) {
    if (!bill || bill.table !== table) return;
    if (Date.now() - lastBillAt < 1500) return;
    lastBillAt = Date.now();

    orders = [];
    requests = [];
    renderOrders();
    renderWaiter();
    toast(bill.total ? `Paid ${money(bill.total)} — thank you!` : 'Bill settled — thank you!');
  }

  // ------------------------------------------------------------ actions

  async function placeOrder() {
    const button = $('#place-order');
    const note = $('#note').value.trim();

    button.disabled = true;
    button.textContent = 'Sending…';

    try {
      const res = await request('place_order', {
        table,
        items: [...cart].map(([id, qty]) => ({ id, qty })),
        note,
      });

      cart.clear();
      saveCart();
      $('#note').value = '';
      updateCartUI();
      closeSheet();
      upsertOrder(res.order);
      toast(`Order ${res.order.id} placed`);
      setTimeout(() => {
        $('#orders-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 250);
    } catch (err) {
      toast(err.message || 'Could not place the order.', true);
    } finally {
      button.textContent = 'Place order';
      button.disabled = cartCount() === 0;
    }
  }

  async function callWaiter(type) {
    try {
      const res = await request('call_waiter', { table, type });
      if (res.request) upsertRequest(res.request);
      toast(
        type === 'Bill'
          ? 'Bill requested — a server is on the way'
          : `Asked for ${type.toLowerCase()} — a server is on the way`,
      );
    } catch (err) {
      toast(err.message || 'Could not call the waiter.', true);
    }
  }

  async function payBill() {
    const button = $('#pay-bill');
    button.disabled = true;

    try {
      const res = await request('pay_bill', { table });
      settleBill(res);
      if (res.alreadySettled) toast('This bill was already settled');
    } catch (err) {
      toast(err.message || 'Could not settle the bill.', true);
    } finally {
      button.disabled = false;
    }
  }

  // ------------------------------------------------------------ misc

  let toastTimer = null;
  function toast(message, isError = false) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.toggle('error', isError);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function timeAgo(iso) {
    const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (seconds < 60) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  }

  // ------------------------------------------------------------ events

  document.addEventListener('click', (event) => {
    const control = event.target.closest('[data-act]');
    if (control) {
      changeQty(control.dataset.id, control.dataset.act === 'inc' ? 1 : -1);
      return;
    }

    const waiter = event.target.closest('[data-waiter]');
    if (waiter) {
      callWaiter(waiter.dataset.waiter);
      return;
    }

    if (event.target.closest('#open-cart')) openSheet();
    else if (event.target.closest('#close-cart')) closeSheet();
    else if (event.target.id === 'backdrop') closeSheet();
    else if (event.target.closest('#place-order')) placeOrder();
    else if (event.target.closest('#pay-bill')) payBill();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeSheet();
  });

  const nav = $('#cats');
  let scrollQueued = false;
  window.addEventListener('scroll', () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      let active = null;
      for (const section of document.querySelectorAll('.cat')) {
        if (section.getBoundingClientRect().top <= 140) active = section.id;
      }
      for (const chip of nav.querySelectorAll('.chip')) {
        chip.classList.toggle('active', chip.dataset.target === active);
      }
    });
  }, { passive: true });

  setInterval(() => {
    if (orders.length) renderOrders();
  }, 30000);

  async function init() {
    await loadMenu();
    try {
      const res = await fetch(`/api/state?table=${encodeURIComponent(table)}`);
      if (res.ok) applyState(await res.json());
    } catch {
      /* socket join will resync */
    }
    connect();
  }

  init();
})();
