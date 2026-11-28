'use strict';

(() => {
  const $ = (selector) => document.querySelector(selector);

  const OPEN = ['placed', 'preparing', 'ready'];
  const BADGE = { placed: 'New', preparing: 'Cooking', ready: 'Ready' };
  const ACTION = {
    placed: { next: 'preparing', label: 'Start cooking' },
    preparing: { next: 'ready', label: 'Mark ready' },
    ready: { next: 'served', label: 'Served' },
  };
  const EMPTY = {
    placed: ['No new orders', 'New orders will land here the moment a table sends one.'],
    preparing: ['Nothing on the stove', 'Orders you start cooking show up here.'],
    ready: ['Nothing waiting', 'Orders marked ready wait here for pickup.'],
    open: ['All caught up', 'New orders will land here the moment a table sends one.'],
  };

  let orders = [];
  let filter = 'placed';
  let soundOn = true;
  let audioCtx = null;

  // ------------------------------------------------------------ rendering

  function counts() {
    return {
      placed: orders.filter((o) => o.status === 'placed').length,
      preparing: orders.filter((o) => o.status === 'preparing').length,
      ready: orders.filter((o) => o.status === 'ready').length,
      open: orders.length,
    };
  }

  function render() {
    const board = $('#board');
    const numbers = counts();

    for (const key of ['placed', 'preparing', 'ready', 'open']) {
      const el = $(`#count-${key}`);
      if (el) el.textContent = String(numbers[key]);
    }
    document.title = numbers.open > 0 ? `(${numbers.open}) Zaika Kitchen` : 'Zaika — Kitchen';

    const visible = (filter === 'open' ? orders : orders.filter((o) => o.status === filter))
      .slice()
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    board.innerHTML = '';
    for (const order of visible) board.append(ticket(order));

    const [title, sub] = EMPTY[filter] || EMPTY.open;
    $('#empty-title').textContent = title;
    $('#empty-sub').textContent = sub;
    $('#empty').classList.toggle('show', visible.length === 0);
  }

  function ticket(order) {
    const card = document.createElement('article');
    card.className = `ticket ${order.status}`;
    card.dataset.id = order.id;

    const age = ageOf(order.createdAt);
    if (age.minutes < 0.5) card.classList.add('fresh');

    const head = document.createElement('header');
    head.className = 't-head';

    const table = document.createElement('div');
    table.className = 't-table';
    const tableNo = document.createElement('b');
    tableNo.textContent = String(order.table);
    const tableLabel = document.createElement('span');
    tableLabel.textContent = 'Table';
    table.append(tableNo, tableLabel);

    const meta = document.createElement('div');
    meta.className = 't-meta';
    const code = document.createElement('b');
    code.textContent = order.code;
    const when = document.createElement('span');
    when.textContent = age.label;
    if (age.minutes >= 15) when.classList.add('late');
    meta.append(code, when);

    const badge = document.createElement('span');
    badge.className = 't-badge';
    badge.textContent = BADGE[order.status] || order.status;

    head.append(table, meta, badge);

    const lines = document.createElement('ul');
    lines.className = 't-lines';
    for (const line of order.items) {
      const li = document.createElement('li');
      const qty = document.createElement('span');
      qty.className = 'q';
      qty.textContent = `${line.qty}×`;
      const name = document.createElement('span');
      name.textContent = line.name;
      li.append(qty, name);
      lines.append(li);
    }

    const foot = document.createElement('footer');
    foot.className = 't-foot';
    const total = document.createElement('span');
    total.className = 't-total';
    total.textContent = `₹${order.total.toLocaleString('en-IN')}`;
    foot.append(total);

    const action = ACTION[order.status];
    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 't-action';
      button.dataset.id = order.id;
      button.dataset.next = action.next;
      button.textContent = action.label;
      foot.append(button);
    }

    card.append(head, lines);
    if (order.note) {
      const note = document.createElement('p');
      note.className = 't-note';
      note.textContent = `Note: ${order.note}`;
      card.append(note);
    }
    card.append(foot);
    return card;
  }

  function ageOf(iso) {
    const minutes = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
    if (minutes < 1) return { minutes, label: 'just now' };
    if (minutes < 60) return { minutes, label: `${Math.floor(minutes)} min ago` };
    const hours = Math.floor(minutes / 60);
    const rest = Math.floor(minutes % 60);
    return { minutes, label: `${hours}h ${String(rest).padStart(2, '0')}m ago` };
  }

  // ------------------------------------------------------------ data

  function upsert(order) {
    const index = orders.findIndex((o) => o.id === order.id);
    if (!OPEN.includes(order.status)) {
      if (index >= 0) orders.splice(index, 1);
    } else if (index >= 0) {
      orders[index] = order;
    } else {
      orders.push(order);
    }
    render();
  }

  async function refresh() {
    try {
      const res = await fetch('/api/orders?open=1');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.orders)) {
        orders = data.orders;
        render();
      }
    } catch {
      /* offline — socket or next poll will recover */
    }
  }

  async function advance(id, next, button) {
    button.disabled = true;
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update the order.');
      upsert(data.order);
    } catch (err) {
      button.disabled = false;
      toast(err.message || 'Could not update the order.', true);
    }
  }

  // ------------------------------------------------------------ live

  function setConn(online, label) {
    const el = $('#conn');
    el.classList.toggle('online', online);
    $('#conn-label').textContent = label || (online ? 'Live' : 'Offline');
  }

  function connect() {
    if (typeof io !== 'function') {
      setConn(false, 'Offline');
      return;
    }

    const socket = io();

    socket.on('connect', () => {
      setConn(true, 'Live');
      socket.emit('join', { role: 'kitchen' });
    });
    socket.on('disconnect', () => setConn(false, 'Reconnecting'));
    socket.on('connect_error', () => setConn(false, 'Offline'));

    socket.on('orders:sync', (list) => {
      if (!Array.isArray(list)) return;
      orders = list;
      render();
    });

    socket.on('order:new', (order) => {
      if (!orders.some((o) => o.id === order.id)) beep();
      upsert(order);
    });

    socket.on('order:updated', upsert);
  }

  // ------------------------------------------------------------ sound

  function ensureAudio() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch {
      return null;
    }
  }

  function beep() {
    if (!soundOn) return;
    const ctx = ensureAudio();
    if (!ctx) return;

    const now = ctx.currentTime;
    [880, 1174.66].forEach((frequency, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + index * 0.16;

      osc.type = 'sine';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);

      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.55);
    });
  }

  // ------------------------------------------------------------ toast

  let toastTimer = null;
  function toast(message, isError = false) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.toggle('error', isError);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
  }

  // ------------------------------------------------------------ events

  $('#tabs').addEventListener('click', (event) => {
    const tab = event.target.closest('.ktab');
    if (!tab) return;
    filter = tab.dataset.filter;
    for (const other of $('#tabs').querySelectorAll('.ktab')) {
      other.classList.toggle('active', other === tab);
    }
    render();
  });

  $('#board').addEventListener('click', (event) => {
    const button = event.target.closest('.t-action');
    if (!button) return;
    advance(button.dataset.id, button.dataset.next, button);
  });

  $('#sound').addEventListener('click', () => {
    soundOn = !soundOn;
    const button = $('#sound');
    button.classList.toggle('on', soundOn);
    button.setAttribute('aria-pressed', String(soundOn));
    button.textContent = soundOn ? '🔔 Sound on' : '🔕 Sound off';
    if (soundOn) beep();
  });

  // Browsers need a gesture before audio can play.
  document.addEventListener('pointerdown', ensureAudio, { once: true });

  function clock() {
    $('#clock').textContent = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  clock();
  setInterval(clock, 15000);

  // Refresh relative times, but don't yank the page while someone is clicking.
  setInterval(() => {
    if (!document.activeElement?.closest?.('#board')) render();
  }, 30000);

  // Safety net if the socket drops without reconnecting.
  setInterval(refresh, 20000);

  refresh();
  connect();
})();
