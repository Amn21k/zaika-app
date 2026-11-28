const fs = require('node:fs');

// Generate 192x192 orange circle with 'Z'
const createIcon = (size, filename) => {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}'>
    <rect width='${size}' height='${size}' fill='%230f0f0f'/>
    <circle cx='${size/2}' cy='${size/2}' r='${size*0.3}' fill='%23f97316'/>
    <text x='${size/2}' y='${size/2 + size*0.15}' font-family='Georgia, serif' font-size='${size*0.4}' font-weight='bold' fill='%230f0f0f' text-anchor='middle'>Z</text>
  </svg>`;
  const buf = Buffer.from(svg);
  fs.writeFileSync(`public/icons/${filename}`, buf);
};

createIcon(192, 'icons-192.png');
createIcon(512, 'icons-512.png');
console.log('Icons generated');