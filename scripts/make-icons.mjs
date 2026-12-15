// Renders our own stopwatch mark to PNG icons using headless Chrome (playwright-core).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const mark = (ring, hand, size, pad) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${-pad} ${-pad} ${64 + pad * 2} ${64 + pad * 2}">
  <circle cx="32" cy="37" r="22" fill="none" stroke="${ring}" stroke-width="6"/>
  <rect x="26" y="5" width="12" height="7" rx="2" fill="${ring}"/>
  <path d="M32 37 L43 26" stroke="${hand}" stroke-width="5" stroke-linecap="round"/>
  <circle cx="32" cy="37" r="4" fill="${hand}"/>
</svg>`;

const jobs = [
  { file: 'public/icon-192.png', size: 192, bg: '#ffffff', svg: mark('#D82228', '#000000', 192, 6) },
  { file: 'public/icon-512.png', size: 512, bg: '#ffffff', svg: mark('#D82228', '#000000', 512, 6) },
  { file: 'public/icon-maskable-512.png', size: 512, bg: '#D82228', svg: mark('#ffffff', '#ffffff', 512, 22) },
  { file: 'public/apple-touch-icon.png', size: 180, bg: '#D82228', svg: mark('#ffffff', '#ffffff', 180, 14) },
];
mkdirSync('public', { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const j of jobs) {
  const page = await browser.newPage({ viewport: { width: j.size, height: j.size } });
  await page.setContent(`<body style="margin:0;background:${j.bg}">${j.svg}</body>`);
  await page.screenshot({ path: j.file });
  await page.close();
}
await browser.close();
console.log('icons done');
