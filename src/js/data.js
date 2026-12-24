/* Shared data layer: loads the four JSON files and exposes helpers. */
/* Card-shaped placeholder: a dashed outline and a mint leaf over a short
   label. Two of them, because "no picture" means different things: a card the
   owner does not have yet, and a card they own but have not photographed. The
   owned one must not read NOT YET, or a freshly filled set slot looks empty. */
const placeholder = (label, aria) => `<span class="ph" aria-label="${aria}"><svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
  <rect x="2" y="2" width="96" height="136" rx="6" fill="none" stroke="currentColor" stroke-opacity=".4" stroke-width="2.5" stroke-dasharray="7 5"/>
  <g transform="translate(50 56) rotate(32)" opacity=".5">
    <path d="M0 -25 C 13 -17 17 -2 9 11 C 6 16 3 19 0 21 C -3 19 -6 16 -9 11 C -17 -2 -13 -17 0 -25 Z"
      fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>
    <path d="M0 -17 L0 29" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M0 -3 L8 -10 M0 7 L9 0 M0 -3 L-8 -10 M0 7 L-9 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  </g>
  <text x="50" y="100" text-anchor="middle" font-family="ui-sans-serif,system-ui,sans-serif" font-size="10.5" font-weight="800" fill="currentColor" fill-opacity=".7" letter-spacing="1.2">${label}</text>
</svg></span>`;
/* A card the owner does not have yet. */
export const PLACEHOLDER = placeholder('NOT YET', 'Not owned yet');
/* A card the owner has, with no photo of it on file. */
export const NO_PHOTO = placeholder('NO PHOTO', 'Owned, no photo yet');

const FILES = ['cards', 'sets', 'prices', 'wishlist', 'need-images', 'sealed', 'sprites', 'games'];

export async function loadAll() {
  const out = {};
  await Promise.all(FILES.map(async (f) => {
    try {
      const r = await fetch(`data/${f}.json`, { cache: 'no-cache' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      out[f] = await r.json();
    } catch (e) {
      console.error(`Could not load data/${f}.json:`, e);
      out[f] = (f === 'prices' || f === 'need-images' || f === 'sprites') ? {} : [];
      out._err = out._err || [];
      out._err.push(f);
    }
  }));
  // Product pictures for owned cards with no photo of the owner's own, keyed
  // owned|<id> beside the wishlist art (see fetch-missing-images.mjs).
  OWNED_ART = out['need-images'] || {};
  return out;
}
let OWNED_ART = {};
/* The image for an owned card: the clean TCGplayer picture of the product it
   is priced from, which the owner prefers to see; their own photo where no
   product image was found; otherwise none. */
export function ownedImage(card, { thumb = false } = {}) {
  if (!card) return null;
  const f = OWNED_ART[`owned|${card.id}`];
  if (f) return { src: `images/need/${f}`, stock: true };
  if (card.image) return { src: `${thumb ? 'images/thumbs' : 'images/cards'}/${card.image}`, stock: false };
  return null;
}

/* --- prices --- */
/* prices.json: { checked_date, sources, <set_key>: { <number>: usd } }
   Cards carry a set NAME, not a set key, so we resolve via sets.json where
   possible and fall back to scanning every price bucket for the card number. */
export function priceIndex(prices, sets) {
  const byKeyNum = new Map();
  const META = new Set(['checked_date', 'sources', '_note']);
  for (const [k, v] of Object.entries(prices || {})) {
    if (META.has(k) || k.startsWith('_') || typeof v !== 'object' || v === null) continue;
    for (const [num, p] of Object.entries(v)) {
      if (typeof p === 'number') byKeyNum.set(`${k}|${normNum(num)}`, p);
    }
  }
  // set NAME -> key, so a card that stores only a display name can still resolve.
  const nameToKey = new Map();
  for (const s of sets || []) nameToKey.set(s.name, s.key);

  /* A price is only used when we can tie it to a specific set bucket. Card
     numbers repeat across sets (and across printings of one card, e.g. the
     stamped vs plain Umbreon ex 060/131), so guessing by number alone would
     assign one card's value to another. Unmatched cards report null instead. */
  function forCard(card) {
    if (!card) return null;
    const n = normNum(card.number);
    const key = card.set_key || nameToKey.get(card.set);
    if (key && byKeyNum.has(`${key}|${n}`)) return byKeyNum.get(`${key}|${n}`);
    return null;
  }
  return {
    byKeyNum, nameToKey,
    get: forCard,
    getSlot(setKey, number) {
      const v = byKeyNum.get(`${setKey}|${normNum(number)}`);
      return v === undefined ? null : v;
    },
    get isEmpty() { return byKeyNum.size === 0; },
  };
}

export function normNum(n) {
  return String(n == null ? '' : n).trim().toUpperCase().replace(/\s+/g, ' ');
}

/* --- games (multi-TCG) ------------------------------------------------
   Every card and sealed product belongs to one game. Records written before
   the tracker handled more than one carry no `game` field, so anything
   unlabelled is Pokémon — the collection it started as. data/games.json is
   the registry; this fallback keeps the pages working if that file fails to
   load, since the whole UI now asks it for names and badges. */
export const DEFAULT_GAME = 'pokemon';
const GAMES_FALLBACK = [{ key: 'pokemon', name: 'Pokémon', short: 'PKM', tcg_search: 'pokemon', pc_type: 'pokemon', default: true }];

export function gameIndex(games) {
  const list = (Array.isArray(games) && games.length) ? games : GAMES_FALLBACK;
  const by = new Map(list.map((g) => [g.key, g]));
  const fallback = by.get(DEFAULT_GAME) || list[0];
  return {
    list,
    get: (key) => by.get(key || DEFAULT_GAME) || fallback,
    name: (key) => (by.get(key || DEFAULT_GAME) || fallback).name,
    has: (key) => by.has(key),
    /* The games actually represented in a set of records, in registry order,
       so a filter never offers a game the owner holds nothing from. */
    present(...lists) {
      const seen = new Set();
      for (const l of lists) for (const r of l || []) seen.add(gameOf(r));
      return list.filter((g) => seen.has(g.key));
    },
  };
}

/* A record's game, defaulting to Pokémon for anything written earlier. */
export const gameOf = (r) => (r && r.game) || DEFAULT_GAME;

/* Small coloured chip naming the game. Carries a readable label rather than
   just a colour, since the games have no universally known colour coding. */
export function gameBadge(gi, key, { full = false } = {}) {
  const g = gi.get(key);
  return `<span class="game-badge" data-game="${esc(g.key)}" title="${esc(g.name)}">${esc(full ? g.name : (g.short || g.name))}</span>`;
}

/* The game's own wordmark, used on the per-game tiles to label holdings.
   Falls back to the text badge for a game with no logo on file. */
export function gameLogo(gi, key) {
  const g = gi.get(key);
  if (!g || !g.logo) return gameBadge(gi, key, { full: true });
  const [w, h] = g.logo_size || [0, 0];
  return `<img class="game-logo" data-game="${esc(g.key)}" src="images/games/${esc(g.logo)}"
    alt="${esc(g.name)}"${w && h ? ` width="${w}" height="${h}"` : ''} decoding="async">`;
}

/* --- formatting --- */
export const usd = (n) => n == null ? '—'
  : '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const usd0 = (n) => n == null ? '—'
  : '$' + Math.round(n).toLocaleString('en-US');

export function parseDate(s) {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d) ? null : d;
}
export function daysSince(s) {
  const d = parseDate(s);
  return d == null ? null : Math.floor((Date.now() - d.getTime()) / 86400000);
}

/* --- links ---
   Both sites scope a search by category. Pokémon has a known path on each;
   for the other games the generic search is used rather than a guessed slug,
   and anything with a `tcgplayer_id` links straight to the product instead. */
export const tcgUrl = (q, game) =>
  `https://www.tcgplayer.com/search/${game === 'pokemon' || game == null ? 'pokemon' : 'all'}/product?q=${encodeURIComponent(q)}`;
export const pcUrl = (name, number, game) => {
  const q = encodeURIComponent(`${name} ${number ?? ''}`.trim());
  return (game === 'pokemon' || game == null)
    ? `https://www.pricecharting.com/search-products?type=pokemon&q=${q}`
    : `https://www.pricecharting.com/search-products?q=${q}`;
};

/* --- images --- */
export function imgTag(card, { thumb = false, lazy = true } = {}) {
  const im = ownedImage(card, { thumb });   // only owned cards come through here
  if (!im) return NO_PHOTO;
  const alt = esc(`${card.name} ${card.number}`);
  return `<img src="${esc(im.src)}" alt="${alt}"${im.stock ? ' class="stock-art"' : ''}${lazy ? ' loading="lazy" decoding="async"' : ''}>`;
}

/* Art for a card the owner does NOT own yet, from images/need/.
   Falls back to the leaf placeholder when no product image was found. */
export function needImg(map, key, label) {
  const f = map && map[key];
  if (!f) return PLACEHOLDER;
  return `<img class="need-art" src="images/need/${esc(f)}" alt="${esc(label || '')}" loading="lazy" decoding="async">`;
}

/* Decorative species sprite for a card name. Purely ornamental: it never
   replaces a card photo or NEED art, so it is always alt="" and aria-hidden.
   Returns '' when the species has no sprite (Gen 9 is not in the set). */
export function sprite(map, name, cls = 'sprite') {
  const f = map && map[name];
  if (!f) return '';
  return `<img class="${cls}" src="images/sprites/${esc(f)}" alt="" aria-hidden="true"
    loading="lazy" decoding="async" width="40" height="30">`;
}

/* --- misc --- */
export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
export const langBadge = (l) => `<span class="lang ${l === 'JP' ? 'JP' : 'EN'}">${esc(l || 'EN')}</span>`;
export const byText = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true });

/* Eeveelution display order used by the wishlist groups. */
const EEVEE_ORDER = ['Leafeon', 'Flareon', 'Vaporeon', 'Glaceon', 'Jolteon', 'Espeon', 'Umbreon', 'Eevee', 'Sylveon'];
export function eeveeRank(name) {
  const i = EEVEE_ORDER.findIndex((e) => String(name).toLowerCase().startsWith(e.toLowerCase()));
  return i === -1 ? 99 : i;
}

/* --- theme + nav (shared chrome) --- */
export function initChrome(active) {
  const KEY = 'mintcg-theme';
  const sysDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (_) {}
  document.documentElement.dataset.theme =
    (saved === 'light' || saved === 'dark') ? saved : (sysDark() ? 'dark' : 'light');

  const pages = [
    ['index.html', 'Portfolio', 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z'],
    ['cards.html', 'Cards',     'M3 5h18v14H3zM3 9h18'],
    ['sealed.html', 'Sealed',   'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10'],
    ['sets.html', 'Sets',       'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'],
    ['wishlist.html', 'Wishlist','M12 21s-7-4.6-7-10a4 4 0 017-2.6A4 4 0 0119 11c0 5.4-7 10-7 10z'],
  ];
  const icon = (d) => `<svg class="tab-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

  const nav = document.createElement('header');
  nav.className = 'nav';
  nav.innerHTML =
    `<a class="brand" href="index.html">
       <img class="brand-logo" src="img/logo.svg" alt="" width="30" height="30">
       <span class="brand-txt"><span>Min<span class="brand-tcg">TCG</span></span><span class="brand-sub">Tracker</span></span>
     </a>` +
    `<nav class="tabs" aria-label="Main">` +
    pages.map(([h, l, d]) =>
      `<a class="tab" href="${h}"${h === active ? ' aria-current="page"' : ''}>${icon(d)}<span>${l}</span></a>`).join('') +
    `</nav>` +
    `<div class="nav-btns"><button class="theme-btn pal-btn" id="palBtn" type="button">
       <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
         <path fill="currentColor" d="M20 4c-8.5-.6-15 3.4-15 10.2 0 1.6.5 3 1.3 4.1L4 20.6l1.4 1.4 2.3-2.3c1.1.8 2.5 1.3 4.1 1.3C18.6 21 22 13.6 20 4z"/>
         <path fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.5" stroke-linecap="round" d="M8.2 17.8c2.6-3.6 5.4-6.4 8.6-8.6"/>
       </svg></button>` +
    `<button class="theme-btn" id="themeBtn" type="button" aria-label="Switch colour theme">
       <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"
            stroke-linecap="round" aria-hidden="true">
         <circle cx="12" cy="12" r="4.2"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>
       </svg></button></div>`;
  document.body.prepend(nav);

  // Phone tab strip: same destinations, sticky at the TOP (a bottom bar sits
  // on top of iOS Safari's own toolbar and home indicator).
  const bar = document.createElement('nav');
  bar.className = 'mnav';
  bar.setAttribute('aria-label', 'Main (mobile)');
  bar.innerHTML = pages.map(([h, l, d]) =>
    `<a class="bt" href="${h}"${h === active ? ' aria-current="page"' : ''}>${icon(d)}<span>${l}</span></a>`).join('');
  nav.after(bar);

  // Credits: sources and copyright, on every page.
  const cr = document.createElement('footer');
  cr.className = 'credits';
  cr.innerHTML = `<p>Card and sealed product images are TCGplayer product shots via
    <a href="https://tcgcsv.com" target="_blank" rel="noopener">TCGCSV</a>, with the owner's own
    photos where no product shot is found;
    prices are TCGplayer market estimates, not an appraisal. Species sprites from
    <a href="https://github.com/msikma/pokesprite" target="_blank" rel="noopener">PokéSprite</a>
    (code and data MIT; sprite images © Nintendo / Creatures Inc. / GAME FREAK Inc.).
    Game names and logos are the trademarks of their publishers, shown only to
    label the games in a personal collection:
    Pokémon of Nintendo, Creatures Inc. and GAME FREAK Inc.;
    One Piece Card Game of Bandai Namco, Eiichiro Oda, Shueisha and Toei Animation;
    Riftbound: League of Legends of Riot Games. Personal, non-commercial tracker,
    not affiliated with or endorsed by any of them.</p>`;
  document.body.appendChild(cr);

  /* Build stamp. The whole point is to tell at a glance whether the page in
     front of you is the latest deploy, so it carries the build time and the
     commit, not just a version that only moves when someone remembers to
     move it. Written by scripts/build.mjs; absent in an unbuilt tree, in
     which case nothing is shown. */
  const stamp = document.createElement('p');
  stamp.className = 'build-stamp';
  cr.appendChild(stamp);
  fetch('data/build.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((b) => {
      if (!b) return;
      const d = new Date(b.built);
      const when = isNaN(d) ? null : d.toLocaleString('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }) + ' UTC';
      stamp.textContent = [`Version ${b.version}`, when && `built ${when}`, b.commit]
        .filter(Boolean).join(' · ');
    })
    .catch(() => {});

  // Palette: purple (default) or green. Independent of light/dark.
  const PKEY = 'mintcg-palette';
  const palBtn = document.getElementById('palBtn');
  const BAR = { purple: ['#e9e1fe', '#17121f'], green: ['#d6f3dd', '#0f1913'] };
  const setPal = (p, save) => {
    if (p === 'green') document.documentElement.dataset.palette = 'green';
    else delete document.documentElement.dataset.palette;
    const other = p === 'green' ? 'purple' : 'green';
    palBtn.setAttribute('aria-label', `Switch to the ${other} theme`);
    palBtn.title = `${other[0].toUpperCase()}${other.slice(1)} theme`;
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas[0]) metas[0].content = BAR[p][0];
    if (metas[1]) metas[1].content = BAR[p][1];
    if (save) { try { localStorage.setItem(PKEY, p); } catch (_) {} }
  };
  setPal(document.documentElement.dataset.palette === 'green' ? 'green' : 'purple', false);
  palBtn.addEventListener('click', () =>
    setPal(document.documentElement.dataset.palette === 'green' ? 'purple' : 'green', true));
  // keep other open tabs in step
  addEventListener('storage', (e) => { if (e.key === PKEY) setPal(e.newValue === 'green' ? 'green' : 'purple', false); });

  document.getElementById('themeBtn').addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme || (sysDark() ? 'dark' : 'light');
    const next = cur === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch (_) {}
  });

  initTransitions();
  initBackToTop();
}

/* "Back to top" — appears after ~2 screens of scrolling, on every page. */
function initBackToTop() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btt';
  btn.setAttribute('aria-label', 'Back to top');
  btn.title = 'Back to top';
  btn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>`;
  document.body.appendChild(btn);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0;
  const sync = () => { raf = 0; btn.classList.toggle('show', scrollY > innerHeight * 2); };
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(sync); }, { passive: true });
  addEventListener('resize', () => { if (!raf) raf = requestAnimationFrame(sync); }, { passive: true });
  sync();
  btn.addEventListener('click', () => {
    scrollTo({ top: 0, behavior: reduce.matches ? 'auto' : 'smooth' });
    // hand focus to the page heading so keyboard users land at the top too
    const h = document.querySelector('main h1');
    if (h) { if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  });
}

/* Mint page transition. Clicking a link to another of the five pages
   snaps the two halves shut, then navigates; the next page's inline <head>
   script sees the flag and they pop open in CSS. Modified clicks, new-tab links,
   other sites and reduced-motion users get plain navigation. */
const PAGES = new Set(['index.html', 'cards.html', 'sealed.html', 'sets.html', 'wishlist.html']);
const pageOf = (u) => u.pathname.split('/').pop() || 'index.html';
function initTransitions() {
  const d = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (d.classList.contains('ball-arrive')) setTimeout(() => d.classList.remove('ball-arrive'), 700);
  // Back/forward cache restores the page exactly as it was left — shut. Reopen it.
  addEventListener('pageshow', (e) => { if (e.persisted) d.classList.remove('ball-leave', 'ball-arrive'); });
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !PAGES.has(pageOf(url))) return;
    if (pageOf(url) === pageOf(location) && url.search === location.search) {
      if (url.hash && url.hash !== location.hash) return;   // in-page anchor: let the browser jump
      e.preventDefault(); return;
    }
    if (reduce.matches || d.classList.contains('ball-leave')) return;
    e.preventDefault();
    try { sessionStorage.setItem('mintcg-transition', '1'); } catch (_) {}
    d.classList.remove('ball-arrive');
    void d.offsetWidth;                 // restart the animation cleanly
    d.classList.add('ball-leave');
    setTimeout(() => { location.href = url.href; }, 270);
  });
}

/* Wishlist "Got it" state, shared across tabs via localStorage. */
const GOT_KEY = 'mintcg-got';
export function getGot() {
  try { return new Set(JSON.parse(localStorage.getItem(GOT_KEY) || '[]')); }
  catch (_) { return new Set(); }
}
export function setGot(set) {
  try { localStorage.setItem(GOT_KEY, JSON.stringify([...set])); } catch (_) {}
}
export const wishKey = (w) => `${w.name}|${w.number}|${w.set}`;

/* Register the service worker so the site keeps working offline once loaded.
   Fails silently on file:// or unsupported browsers. */
export function initOffline() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

export function dataError(err) {
  if (!err || !err.length) return '';
  return `<div class="banner stale"><span class="banner-lab">⚠ Could not load ${esc(err.join(', '))}.json</span>
  <span class="banner-note">If you opened this file directly, the browser blocks local fetches — run <code>npm start</code> and use the served URL.</span></div>`;
}
