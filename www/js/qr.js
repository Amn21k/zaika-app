'use strict';

(async () => {
  const grid = document.getElementById('grid');
  document.getElementById('print').addEventListener('click', () => window.print());

  try {
    const res = await fetch('/api/config');
    const config = await res.json();
    document.getElementById('base-url').textContent = config.baseUrl || location.origin;

    for (let table = 1; table <= config.tables; table += 1) {
      const card = document.createElement('div');
      card.className = 'qr-card';

      const link = document.createElement('a');
      link.href = `/qr/${table}`;
      link.target = '_blank';
      link.rel = 'noopener';
      link.title = `Open the QR code for table ${table}`;

      const img = document.createElement('img');
      img.src = `/qr/${table}`;
      img.alt = `QR code for table ${table}`;
      img.width = 720;
      img.height = 720;
      img.loading = 'lazy';
      link.append(img);

      const meta = document.createElement('div');
      meta.className = 'qr-meta';

      const label = document.createElement('b');
      label.textContent = `Table ${table}`;

      const path = document.createElement('span');
      path.textContent = `/t/${table}`;

      meta.append(label, path);
      card.append(link, meta);
      grid.append(card);
    }
  } catch {
    grid.textContent = 'Could not load the table list.';
  }
})();
