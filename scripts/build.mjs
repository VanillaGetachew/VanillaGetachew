// Draws every picture on the profile README from live GitHub data.
// Run: GITHUB_TOKEN=... node scripts/build.mjs   (runs nightly in .github/workflows/redraw.yml)
// The look matches vanilla-getachew.vercel.app: warm cream / ink, amber accent, Inter Tight + JetBrains Mono.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '..', 'assets');
const LOGIN = 'VanillaGetachew';
mkdirSync(OUT, { recursive: true });

/* ------------------------------------------------------------------ data */

async function fetchContributions() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) {
    const query = `query($login:String!){ user(login:$login){
      repositories(ownerAffiliations:OWNER, privacy:PUBLIC){ totalCount }
      contributionsCollection{ contributionCalendar{ totalContributions
        weeks{ contributionDays{ date contributionCount contributionLevel } } } } } }`;
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-build' },
      body: JSON.stringify({ query, variables: { login: LOGIN } }),
    });
    const json = await res.json();
    if (json.data?.user) {
      const u = json.data.user;
      const lv = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
      const days = u.contributionsCollection.contributionCalendar.weeks
        .flatMap((w) => w.contributionDays)
        .map((d) => ({ date: d.date, count: d.contributionCount, level: lv[d.contributionLevel] ?? 0 }));
      return { days, total: u.contributionsCollection.contributionCalendar.totalContributions, repos: u.repositories.totalCount };
    }
    console.warn('GraphQL failed, falling back:', JSON.stringify(json.errors || json).slice(0, 200));
  }
  // no token: public mirror of the contribution calendar
  const r = await fetch(`https://github-contributions-api.jogruber.de/v4/${LOGIN}?y=last`).then((x) => x.json());
  const u = await fetch(`https://api.github.com/users/${LOGIN}`, { headers: { 'User-Agent': 'profile-build' } }).then((x) => x.json());
  return { days: r.contributions, total: r.total.lastYear, repos: u.public_repos ?? 0 };
}

function streaks(days) {
  let longest = 0, run = 0;
  for (const d of days) { run = d.count > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
  let i = days.length - 1, current = 0;
  if (days[i] && days[i].count === 0) i--; // today may not have started yet
  for (; i >= 0 && days[i].count > 0; i--) current++;
  return { current, longest };
}

/* ---------------------------------------------------------------- design */

const THEMES = {
  light: {
    bg: '#f7f5f0', bg2: '#efece4', surface: '#ffffff', ink: '#141412', ink2: '#3d3b36', muted: '#77736a',
    line: '#e2ded4', line2: '#d4cfc2', accent: '#c2820e', accentInk: '#8a5a05', accentSoft: '#f6e7c8', ok: '#1f9d55', glow: 0.22,
  },
  dark: {
    bg: '#111110', bg2: '#1a1a18', surface: '#161614', ink: '#f1efe9', ink2: '#c9c5bb', muted: '#8d897f',
    line: '#2a2926', line2: '#3a3833', accent: '#f0b43c', accentInk: '#f6c766', accentSoft: '#2b2112', ok: '#3ccf7a', glow: 0.16,
  },
};

const font = (file) => readFileSync(join(here, 'fonts', file)).toString('base64');
const FONTS = {
  d7: `@font-face{font-family:D;font-weight:700;src:url(data:font/woff2;base64,${font('display-700.woff2')}) format('woff2')}`,
  d5: `@font-face{font-family:D;font-weight:500;src:url(data:font/woff2;base64,${font('display-500.woff2')}) format('woff2')}`,
  m5: `@font-face{font-family:M;font-weight:500;src:url(data:font/woff2;base64,${font('mono-500.woff2')}) format('woff2')}`,
};
const PHOTO = `data:image/webp;base64,${readFileSync(join(here, 'photo.webp')).toString('base64')}`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const BASE_CSS = `.d{font-family:D,'Inter Tight',Inter,system-ui,sans-serif}.m{font-family:M,'JetBrains Mono',ui-monospace,monospace;font-weight:500}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

function svg({ w, h, label, fonts, css = '', body }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title><defs><style>${fonts.map((f) => FONTS[f]).join('')}${BASE_CSS}${css}</style></defs>${body}</svg>`;
}

// rough text width for Inter Tight / JetBrains Mono, good enough to size pills
const textW = (s, size, mono = false) => s.length * size * (mono ? 0.6 : 0.53);

// greedy word-wrap by estimated width
function wrap(text, size, maxW) {
  const words = text.split(' '); const lines = []; let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (textW(t, size) > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

const write = (name, content) => { writeFileSync(join(OUT, name), content); console.log('  wrote', name, `${(content.length / 1024).toFixed(0)} KB`); };
const fmtDate = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const num = (n) => Number(n).toLocaleString('en-US');

/* ------------------------------------------------------------------ hero */

function hero(t, mode) {
  const W = 880, H = 330;
  const label = 'Vanilla Getachew. Software engineer, full-stack and integration. I build and integrate production web platforms with Next.js, React, TypeScript, NestJS and PostgreSQL. Addis Ababa, Ethiopia. Open to remote and full-time roles.';
  const css = `
  .up{animation:up .9s cubic-bezier(.2,.8,.2,1) both}.u2{animation-delay:.08s}.u3{animation-delay:.18s}.u4{animation-delay:.26s}.u5{animation-delay:.34s}
  @keyframes up{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
  .ping{transform-origin:47px 47px;animation:ping 2s cubic-bezier(.2,.8,.2,1) infinite}
  @keyframes ping{0%{transform:scale(.6);opacity:.8}100%{transform:scale(1.9);opacity:0}}
  .ph{animation:ph 1.1s .2s cubic-bezier(.2,.8,.2,1) both}@keyframes ph{from{opacity:0;transform:translateY(10px) rotate(2deg)}to{opacity:1;transform:none}}`;
  const body = `
  <radialGradient id="g" cx="78%" cy="18%" r="55%"><stop offset="0" stop-color="${t.accent}" stop-opacity="${t.glow}"/><stop offset="1" stop-color="${t.accent}" stop-opacity="0"/></radialGradient>
  <linearGradient id="bar" x1="0" x2="1"><stop offset="0" stop-color="${t.accent}"/><stop offset=".5" stop-color="#e9c46a"/><stop offset="1" stop-color="${t.accent}"/></linearGradient>
  <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></linearGradient>
  <clipPath id="pc"><rect x="626" y="64" width="222" height="222" rx="16"/></clipPath>
  <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="22" fill="${t.bg}" stroke="${t.line}"/>
  <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="22" fill="url(#g)"/>

  <g class="up">
    <rect x="32" y="33" width="262" height="28" rx="14" fill="${t.surface}" stroke="${t.line}"/>
    <circle cx="47" cy="47" r="4" fill="${t.ok}"/><circle class="ping" cx="47" cy="47" r="5" fill="none" stroke="${t.ok}" stroke-width="1.6"/>
    <text x="60" y="51.5" class="d" font-weight="500" font-size="13" fill="${t.ink2}">Open to remote &amp; full-time roles</text>
  </g>
  <text x="${W - 32}" y="51" text-anchor="end" class="m up" font-size="11" fill="${t.muted}" letter-spacing=".6">ADDIS ABABA · UTC+3</text>

  <text x="28" y="148" class="d up u2" font-weight="700" font-size="88" letter-spacing="-4.6" fill="${t.ink}">Vanilla</text>
  <text x="28" y="228" class="d up u3" font-weight="700" font-size="88" letter-spacing="-4.6" fill="${t.ink}">Getachew<tspan fill="${t.accent}">.</tspan></text>

  <text x="32" y="270" class="m up u4" font-size="11.5" letter-spacing="1" fill="${t.accentInk}">SOFTWARE ENGINEER — FULL-STACK &amp; INTEGRATION</text>
  <text x="32" y="298" class="d up u5" font-weight="500" font-size="15.5" fill="${t.ink2}">I build and integrate production web platforms, from the database to the dashboard.</text>

  <g class="ph">
    <rect x="618" y="56" width="238" height="238" rx="20" fill="${t.surface}" stroke="${t.line}"/>
    <rect x="618" y="56" width="238" height="5" rx="2.5" fill="url(#bar)"/>
    <g clip-path="url(#pc)">
      <image href="${PHOTO}" xlink:href="${PHOTO}" x="626" y="64" width="222" height="222" preserveAspectRatio="xMidYMid slice"/>
      <rect x="626" y="64" width="222" height="222" fill="url(#fade)"/>
    </g>
    <text x="640" y="270" class="m" font-size="10.5" letter-spacing=".4" fill="#fff" fill-opacity=".9">Next.js · NestJS · PostgreSQL</text>
  </g>`;
  write(`hero-${mode}.svg`, svg({ w: W, h: H, label, fonts: ['d7', 'd5', 'm5'], css, body }));
}

/* ----------------------------------------------------------------- links */

const ICONS = {
  site: (c) => `<circle cx="0" cy="0" r="7.5" fill="none" stroke="${c}" stroke-width="1.6"/><ellipse cx="0" cy="0" rx="3.2" ry="7.5" fill="none" stroke="${c}" stroke-width="1.6"/><path d="M-7.5 0h15" stroke="${c}" stroke-width="1.6"/>`,
  linkedin: (c) => `<rect x="-7.5" y="-7.5" width="15" height="15" rx="3.5" fill="none" stroke="${c}" stroke-width="1.6"/><path d="M-3.6 -0.8v4.6M-3.6 -3.4v.2M-0.6 3.8v-4.6M-0.6 0.6c0-1.6 4.2-2.4 4.2 .6v2.6" stroke="${c}" stroke-width="1.6" stroke-linecap="round" fill="none"/>`,
  mail: (c) => `<rect x="-8" y="-6" width="16" height="12" rx="2.5" fill="none" stroke="${c}" stroke-width="1.6"/><path d="m-7 -4.5 7 5 7-5" fill="none" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/>`,
  cv: (c) => `<path d="M-5.5 -8h7l4 4v12h-11z" fill="none" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/><path d="M-2.5 0h5M-2.5 3.5h5" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/>`,
};

function link(t, mode, key, label, primary = false) {
  const size = 14.5;
  const w = Math.round(52 + textW(label, size) + 20);
  const H = 48;
  const bg = primary ? t.ink : t.surface, fg = primary ? t.bg : t.ink, ic = primary ? t.accent : t.accentInk;
  const body = `
  <rect x="1" y="4" width="${w - 2}" height="40" rx="20" fill="${bg}" stroke="${primary ? bg : t.line2}"/>
  <g transform="translate(26 24)">${ICONS[key](ic)}</g>
  <text x="44" y="29" class="d" font-weight="${primary ? 700 : 500}" font-size="${size}" fill="${fg}">${esc(label)}</text>`;
  write(`link-${key}-${mode}.svg`, svg({ w, h: H, label, fonts: [primary ? 'd7' : 'd5'], body }));
}

/* ----------------------------------------------------------------- stats */

function stats(t, mode, s) {
  const W = 880, H = 128, gap = 14, tw = (W - gap * 3) / 4;
  const tiles = [
    [num(s.total), 'contributions on GitHub', 'in the past year'],
    [`${s.years}+ yrs`, 'shipping in production', 'since my first role, 2024'],
    [num(s.repos), 'public repositories', 'web, APIs, games, bots'],
    [`${s.longest} days`, 'longest streak', 'in the past year'],
  ];
  const label = `On GitHub: ${num(s.total)} contributions in the past year, ${s.repos} public repositories, longest streak ${s.longest} days. ${s.years}+ years shipping software in production.`;
  const css = `.t{animation:up .8s cubic-bezier(.2,.8,.2,1) both}@keyframes up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}`;
  const body = tiles.map(([v, l, sub], i) => {
    const x = i * (tw + gap);
    return `<g class="t" style="animation-delay:${i * 90}ms">
      <rect x="${x + 0.5}" y=".5" width="${tw - 1}" height="${H - 1}" rx="18" fill="${t.surface}" stroke="${t.line}"/>
      ${i === 0 ? `<rect x="${x + 0.5}" y=".5" width="${tw - 1}" height="${H - 1}" rx="18" fill="${t.accentSoft}" fill-opacity=".55" stroke="${t.accent}" stroke-opacity=".35"/>` : ''}
      <text x="${x + 22}" y="58" class="d" font-weight="700" font-size="38" letter-spacing="-1.6" fill="${t.ink}">${esc(v)}</text>
      <text x="${x + 22}" y="88" class="d" font-weight="500" font-size="14" fill="${t.ink2}">${esc(l)}</text>
      <text x="${x + 22}" y="108" class="m" font-size="10.5" fill="${t.muted}">${esc(sub)}</text>
    </g>`;
  }).join('');
  write(`stats-${mode}.svg`, svg({ w: W, h: H, label, fonts: ['d7', 'd5', 'm5'], css, body }));
}

/* ------------------------------------------------------------------ year */

function year(t, mode, days, total) {
  const W = 880, H = 214, cell = 12, gap = 3, step = cell + gap;
  const lastDays = days.slice(-371);
  const firstDow = new Date(lastDays[0].date + 'T00:00:00Z').getUTCDay();
  const gx = 32, gy = 78;
  const busiest = lastDays.reduce((a, b) => (b.count > a.count ? b : a), lastDays[0]);
  const fills = [t.bg2, mix(t.accent, t.bg2, 0.3), mix(t.accent, t.bg2, 0.55), mix(t.accent, t.bg2, 0.8), t.accent];
  let cells = '', months = '', lastMonth = -1;
  lastDays.forEach((d, i) => {
    const idx = i + firstDow, col = Math.floor(idx / 7), row = idx % 7;
    const x = gx + col * step, y = gy + row * step;
    cells += `<rect class="c" style="animation-delay:${col * 14}ms" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${fills[d.level] || fills[0]}"${d.level ? '' : ` stroke="${t.line}" stroke-width=".8"`}/>`;
    const m = new Date(d.date + 'T00:00:00Z').getUTCMonth();
    if (row === 0 && m !== lastMonth && col < 52) {
      months += `<text x="${x}" y="${gy - 10}" class="m" font-size="10" fill="${t.muted}">${new Date(d.date + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}</text>`;
      lastMonth = m;
    }
  });
  const legend = fills.map((f, i) => `<rect x="${W - 32 - (5 - i) * 15 - 34}" y="${H - 28}" width="11" height="11" rx="3" fill="${f}"${i ? '' : ` stroke="${t.line}" stroke-width=".8"`}/>`).join('');
  const label = `${num(total)} contributions in the past year, one square per day.${busiest.count ? ` Busiest day ${fmtDate(busiest.date)}, with ${busiest.count}.` : ''}`;
  const css = `.c{transform-box:fill-box;transform-origin:center;animation:pop .5s cubic-bezier(.2,.8,.2,1) both}@keyframes pop{from{transform:scale(0)}to{transform:scale(1)}}`;
  const body = `
  <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="20" fill="${t.surface}" stroke="${t.line}"/>
  <text x="32" y="40" class="d" font-weight="700" font-size="22" letter-spacing="-.6" fill="${t.ink}">${num(total)} <tspan font-weight="500" font-size="15" letter-spacing="0" fill="${t.muted}">contributions in the past year</tspan></text>
  ${busiest.count ? `<text x="${W - 32}" y="38" text-anchor="end" class="m" font-size="10.5" fill="${t.accentInk}">BUSIEST DAY · ${esc(fmtDate(busiest.date).toUpperCase())} · ${busiest.count}</text>` : ''}
  ${months}${cells}
  <text x="32" y="${H - 18}" class="m" font-size="10" fill="${t.muted}">Most of my day-to-day work lives in private company repositories.</text>
  <text x="${W - 32 - 5 * 15 - 40}" y="${H - 18.5}" text-anchor="end" class="m" font-size="10" fill="${t.muted}">less</text>${legend}
  <text x="${W - 32}" y="${H - 18.5}" text-anchor="end" class="m" font-size="10" fill="${t.muted}">more</text>`;
  write(`year-${mode}.svg`, svg({ w: W, h: H, label, fonts: ['d7', 'd5', 'm5'], css, body }));
}

function mix(a, b, p) { // a over b at p
  const h = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [x, y] = [h(a), h(b)];
  return '#' + x.map((v, i) => Math.round(v * p + y[i] * (1 - p)).toString(16).padStart(2, '0')).join('');
}

/* -------------------------------------------------------------- projects */

const PROJECTS = [
  { key: 'selamnew', tag: 'IE NETWORK SOLUTIONS · IN PRODUCTION', title: 'Selamnew Operations',
    desc: 'Operations platform that carries a project from demand through budget, sourcing, procurement, logistics, inventory and finance. I built Project Management, Budget, master data and Accounts Payable.',
    stack: 'Next.js 16 · NestJS · TypeORM · PostgreSQL · Docker' },
  { key: 'akukulu', tag: 'TELEGRAM MINI APP · MONOREPO', title: 'Akukulu', sub: 'አኩኩሉ',
    desc: 'Five real-time multiplayer games, including the Ethiopian card games Conquer and Crazy. Server-owned game state, tested rule engines, restart recovery and an idempotent points ledger.',
    stack: 'NestJS · Next.js · Socket.IO · PostgreSQL · Redis' },
  { key: 'license', tag: 'CUSTARD COMPUTING · PUBLIC SECTOR', title: 'Driving License Registration',
    desc: 'Key modules of the registration system for the Addis Ababa Transport Bureau: responsive, accessible Angular Material screens wired to backend REST APIs.',
    stack: 'Angular · Angular Material · TypeScript · REST' },
  { key: 'recruit', tag: 'FULL-STACK PROJECT', title: 'SmartRecruit',
    desc: 'A recruitment platform with role-based access for recruiters and candidates, job and candidate management, and notifications that keep both sides moving.',
    stack: 'React · Redux · NestJS · PostgreSQL' },
];

function art(key, t, x, y, w, h) {
  const cx = x + w / 2, cy = y + h / 2;
  if (key === 'selamnew') {
    const names = ['Project', 'Budget', 'Source', 'Procure', 'Logistics', 'Stock', 'Finance'];
    const nw = 50, sp = (w - 40 - nw) / 6;
    let g = `<path d="M${x + 20 + nw / 2} ${cy}H${x + w - 20 - nw / 2}" stroke="${t.line2}" stroke-width="1.6" stroke-dasharray="4 4" class="dash"/>`;
    names.forEach((n, i) => {
      const nx = x + 20 + i * sp, on = i !== 4 && i !== 5;
      g += `<g class="nd" style="animation-delay:${i * 0.35}s"><rect x="${nx}" y="${cy - 16}" width="${nw}" height="32" rx="8" fill="${on ? t.accentSoft : t.surface}" stroke="${on ? t.accent : t.line2}"/>
        <text x="${nx + nw / 2}" y="${cy + 3.5}" text-anchor="middle" class="m" font-size="8.5" fill="${on ? t.accentInk : t.muted}">${n}</text></g>`;
    });
    return g;
  }
  if (key === 'akukulu') {
    let g = '';
    for (let i = 0; i < 5; i++) {
      const px = cx - 2 * 44 + i * 44 - 15, hot = i === 1;
      g += `<g class="bob" style="animation-delay:${i * 0.2}s"><rect x="${px}" y="${cy - 15}" width="30" height="30" rx="8" fill="${hot ? t.accent : t.surface}" stroke="${hot ? t.accent : t.line2}"/><circle cx="${px + 15}" cy="${cy}" r="3.6" fill="${hot ? '#111' : t.ink}"/></g>`;
    }
    return g;
  }
  if (key === 'license') {
    return `<g transform="rotate(-5 ${cx} ${cy})"><rect x="${cx - 70}" y="${cy - 30}" width="140" height="60" rx="10" fill="${t.surface}" stroke="${t.line2}"/>
      <rect x="${cx - 60}" y="${cy - 20}" width="36" height="40" rx="6" fill="${t.accentSoft}" stroke="${t.accent}" stroke-opacity=".5"/>
      <rect x="${cx - 14}" y="${cy - 16}" width="72" height="6" rx="3" fill="${t.line2}"/><rect x="${cx - 14}" y="${cy - 3}" width="50" height="6" rx="3" fill="${t.line2}"/><rect x="${cx - 14}" y="${cy + 10}" width="34" height="6" rx="3" fill="${t.accent}"/></g>`;
  }
  // recruit
  let g = '';
  [-1, 0, 1].forEach((k) => {
    const px = cx + k * 52 - 22, py = cy - 28 + (k === 0 ? -5 : 0), hot = k === 0;
    g += `<g transform="rotate(${k * 6} ${px + 22} ${py + 28})"><rect x="${px}" y="${py}" width="44" height="58" rx="9" fill="${t.surface}" stroke="${hot ? t.accent : t.line2}"/>
      <circle cx="${px + 22}" cy="${py + 19}" r="8" fill="${hot ? t.accent : t.line2}"/><rect x="${px + 9}" y="${py + 36}" width="26" height="4" rx="2" fill="${t.line2}"/><rect x="${px + 13}" y="${py + 45}" width="18" height="4" rx="2" fill="${t.line}"/></g>`;
  });
  return g;
}

function project(t, mode, p) {
  const W = 430, H = 274, artH = 92;
  const lines = wrap(p.desc, 13, W - 48).slice(0, 4);
  const label = `${p.title}${p.sub ? ` (${p.sub})` : ''}: ${p.desc} Built with ${p.stack}.`;
  const css = `.dash{animation:dash 1s linear infinite}@keyframes dash{to{stroke-dashoffset:-8}}
  .bob{transform-box:fill-box;transform-origin:center;animation:bob 3s cubic-bezier(.4,0,.2,1) infinite}@keyframes bob{50%{transform:translateY(-7px) rotate(8deg)}}
  .nd{animation:nd 2.45s ease-in-out infinite}@keyframes nd{0%,100%{opacity:1}14%{opacity:.45}28%{opacity:1}}`;
  let grid = '';
  for (let gx = 22; gx < W; gx += 22) grid += `<path d="M${gx} 1V${artH}" stroke="${t.line}" stroke-width=".7"/>`;
  for (let gy = 22; gy < artH; gy += 22) grid += `<path d="M1 ${gy}H${W - 1}" stroke="${t.line}" stroke-width=".7"/>`;
  const body = `
  <clipPath id="cl"><rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="18"/></clipPath>
  <g clip-path="url(#cl)">
    <rect width="${W}" height="${H}" fill="${t.surface}"/>
    <rect width="${W}" height="${artH}" fill="${t.bg}"/>${grid}
    <path d="M0 ${artH}H${W}" stroke="${t.line}"/>
    ${art(p.key, t, 0, 0, W, artH)}
  </g>
  <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="18" fill="none" stroke="${t.line}"/>
  <text x="24" y="${artH + 28}" class="m" font-size="9.5" letter-spacing=".7" fill="${t.muted}">${esc(p.tag)}</text>
  <text x="24" y="${artH + 56}" class="d" font-weight="700" font-size="21" letter-spacing="-.6" fill="${t.ink}">${esc(p.title)}${p.sub ? `<tspan dx="8" font-weight="500" font-size="15" letter-spacing="0" fill="${t.muted}">${esc(p.sub)}</tspan>` : ''}</text>
  ${lines.map((l, i) => `<text x="24" y="${artH + 80 + i * 19}" class="d" font-weight="500" font-size="13" fill="${t.ink2}">${esc(l)}</text>`).join('')}
  <text x="24" y="${H - 18}" class="m" font-size="9.5" fill="${t.accentInk}">${esc(p.stack)}</text>`;
  // project cards include Ge'ez text; system fonts cover it, the embedded latin subset does not
  write(`project-${p.key}-${mode}.svg`, svg({ w: W, h: H, label, fonts: ['d7', 'd5', 'm5'], css, body }));
}

/* ------------------------------------------------------------------ main */

const data = await fetchContributions();
const st = streaks(data.days);
const years = Math.max(2, new Date().getFullYear() - 2024); // first engineering role: Jul 2024
console.log(`${LOGIN}: ${data.total} contributions, streak ${st.current}/${st.longest}, ${data.repos} public repos`);

for (const [mode, t] of Object.entries(THEMES)) {
  hero(t, mode);
  link(t, mode, 'site', 'vanilla-getachew.vercel.app', true);
  link(t, mode, 'linkedin', 'LinkedIn');
  link(t, mode, 'mail', 'Email');
  link(t, mode, 'cv', 'CV / Résumé');
  stats(t, mode, { total: data.total, repos: data.repos, ...st, years });
  year(t, mode, data.days, data.total);
  PROJECTS.forEach((p) => project(t, mode, p));
}
