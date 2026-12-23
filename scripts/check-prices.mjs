#!/usr/bin/env node
/* Sanity checks on data/prices.json against data/cards.json.

   Run after any price sync: node scripts/check-prices.mjs --after-sync
   Exits non-zero if something is wrong, so it can gate a deploy. Without
   --after-sync (a deploy, a local check) a history total that no longer
   matches the collection is only a warning: the collection may have changed
   since the sync took its snapshot.
*/
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const P = (...a) => path.join(ROOT, ...a);

const cards = JSON.parse(await readFile(P('data/cards.json'), 'utf8'));
const sets = JSON.parse(await readFile(P('data/sets.json'), 'utf8'));
const prices = JSON.parse(await readFile(P('data/prices.json'), 'utf8'));
const nameKey = new Map(sets.map((s) => [s.name, s.key]));
const games = JSON.parse(await readFile(P('data/games.json'), 'utf8'));
const gameBy = new Map(games.map((g) => [g.key, g]));
const gameOf = (r) => (r && r.game) || 'pokemon';

// --after-sync: run by prices:write, straight after the sync wrote prices.json.
const AFTER_SYNC = process.argv.includes('--after-sync');
let fail = 0;
const bad = (m) => { console.error(`✗ ${m}`); fail++; };
const ok = (m) => console.log(`✓ ${m}`);

/* every card resolves */
const unresolved = [];
let total = 0, priced = 0;
for (const c of cards) {
  const k = c.set_key || nameKey.get(c.set);
  const v = k ? prices[k]?.[c.number] : undefined;
  if (typeof v === 'number') { priced++; total += v; }
  else unresolved.push(c);
}
/* Only a card that LOST its price fails the check. That is what a broken
   set_key or bucket looks like: a card the last sync priced (prices._prev)
   that no longer resolves. A card with no price yet is normal - every card
   starts that way on the day it is added, and some are simply not listed
   upstream - so it is reported but does not fail. Failing on it used to stop
   both the deploy and the whole price sync the moment a card was added, which
   froze every other price on the site too. The Portfolio omits unpriced cards
   by design. */
// By card id when the sync recorded which cards it priced: that survives a
// broken set_key, which a lookup by bucket cannot see past. Until a sync has
// written _priced_ids, fall back to the previous sync's buckets.
const pricedIds = Array.isArray(prices._priced_ids) ? new Set(prices._priced_ids) : null;
const prev = prices._prev || {};
const hadPrice = (c) => {
  if (pricedIds) return pricedIds.has(c.id);
  const k = c.set_key || nameKey.get(c.set);
  return Boolean(k && prev[k] && typeof prev[k][c.number] === 'number');
};
const lost = unresolved.filter(hadPrice);
const fresh = unresolved.filter((c) => !hadPrice(c));
if (lost.length) {
  bad(`${lost.length} card(s) lost the price they had at the last sync`);
  for (const c of lost.slice(0, 10)) console.error(`    ${c.id} ${c.name} ${c.number} (set_key=${c.set_key})`);
}
if (fresh.length) {
  console.log(`! ${fresh.length} card(s) not priced at the last sync (new since, or not listed upstream); the Portfolio omits them`);
  for (const c of fresh.slice(0, 10)) console.log(`    ${c.id} ${c.name} ${c.number} (set_key=${c.set_key})`);
}
if (!unresolved.length) ok(`all ${priced} cards resolve to a price ($${total.toFixed(2)})`);
else if (!lost.length) ok(`${priced} of ${cards.length} cards priced ($${total.toFixed(2)}); none lost a price`);

/* the stamped/plain split must stay separate */
const dupNums = new Map();
for (const c of cards) {
  const k = `${c.name}|${c.number}`;
  if (!dupNums.has(k)) dupNums.set(k, []);
  dupNums.get(k).push(c);
}
for (const [k, list] of dupNums) {
  if (list.length < 2) continue;
  const keys = new Set(list.map((c) => c.set_key));
  if (keys.size < list.length) {
    bad(`${k} has ${list.length} copies but only ${keys.size} distinct set_key - different printings would share one price`);
  } else ok(`${k}: ${list.length} printings kept in separate buckets`);
}

/* history must be chronological, one entry per date */
const hist = prices.history || [];
const dates = hist.map((h) => h.date);
if (new Set(dates).size !== dates.length) bad('history has duplicate dates');
else if (hist.length) ok(`history: ${hist.length} point(s), latest ${hist[hist.length - 1].date} = $${hist[hist.length - 1].total}`);

/* sealed products */
let sealed = [];
try { sealed = JSON.parse(await readFile(P('data/sealed.json'), 'utf8')); } catch {}
let sealedTotal = 0, sealedUnpriced = 0;
for (const s of sealed) {
  if (typeof s.price_usd === 'number') sealedTotal += s.price_usd * (s.qty || 1);
  else sealedUnpriced++;
}
if (sealed.length) {
  ok(`sealed: ${sealed.length} product(s), $${sealedTotal.toFixed(2)}`
    + (sealedUnpriced ? ` (${sealedUnpriced} unpriced)` : ''));
}

/* the latest history total should match cards + sealed */
if (hist.length) {
  const last = hist[hist.length - 1];
  const expect = total + sealedTotal;
  if (last.date === prices.checked_date && Math.abs(last.total - expect) > 0.05) {
    const msg = `history total $${last.total} != computed $${expect.toFixed(2)} (cards $${total.toFixed(2)} + sealed $${sealedTotal.toFixed(2)})`;
    // Straight after a sync both figures come from the same data, so a gap is
    // the sync's own arithmetic going wrong. Anywhere else - a deploy, a local
    // check - it only means the collection changed since: owning a card whose
    // empty slot already had a price, or changing a sealed quantity, moves the
    // total while the chart's point stays a snapshot until the next sync. That
    // failed the deploy for adding Leafeon ex 200/187.
    if (AFTER_SYNC) bad(msg);
    else console.log(`! ${msg}: the collection changed since the last sync; the chart catches up at the next one`);
  } else if (last.date === prices.checked_date) {
    ok(`history total matches cards + sealed ($${expect.toFixed(2)})`);
  }
}

/* implausible prices are usually a mis-match, not a real value */
for (const [k, bucket] of Object.entries(prices)) {
  if (k.startsWith('_') || ['checked_date', 'sources', 'history'].includes(k)) continue;
  for (const [num, v] of Object.entries(bucket)) {
    if (typeof v !== 'number' || !(v > 0)) bad(`${k}/${num} is not a positive number: ${v}`);
    if (v > 5000) bad(`${k}/${num} = $${v} - implausible, check the match`);
  }
}

/* _prev: the previous sync's per-card prices, used for "biggest movers" */
if (prices._prev) {
  const pv = prices._prev;
  const pd = new Date(pv.date), cd = new Date(prices.checked_date);
  if (!pv.date || isNaN(pd)) bad('_prev has no valid date');
  else if (!(pd < cd)) bad(`_prev date ${pv.date} is not before checked_date ${prices.checked_date}`);
  let n = 0;
  for (const [k, bucket] of Object.entries(pv)) {
    if (k === 'date') continue;
    if (!bucket || typeof bucket !== 'object') { bad(`_prev/${k} is not a bucket`); continue; }
    for (const [num, v] of Object.entries(bucket)) {
      if (typeof v !== 'number' || !(v > 0)) bad(`_prev/${k}/${num} is not a positive number: ${v}`);
      else n++;
    }
  }
  if (pv.date && pd < cd) ok(`_prev: ${n} per-card price(s) from ${pv.date}`);
}

/* every record names a game the registry knows. An unknown key would send the
   matcher to an empty catalogue and silently leave the item unpriced. */
{
  const seen = new Map();
  for (const [label, list] of [['cards', cards], ['sealed', sealed], ['sets', sets]]) {
    for (const r of list) {
      const k = gameOf(r);
      if (!gameBy.has(k)) bad(`${label}: "${r.name || r.key}" names unknown game "${k}" - add it to data/games.json`);
      seen.set(k, (seen.get(k) || 0) + 1);
    }
  }
  if (![...seen.keys()].some((k) => !gameBy.has(k))) {
    ok(`games: ${[...seen].map(([k, n]) => `${gameBy.get(k)?.name || k} ${n}`).join(' · ')}`);
  }
}

/* a sealed line far above anything these games sell is a mis-match, not value */
for (const s of sealed) {
  if (typeof s.price_usd === 'number' && s.price_usd > 5000) {
    bad(`sealed "${s.name}" = $${s.price_usd} each - implausible, check the match`);
  }
}

console.log(fail ? `\n${fail} problem(s)` : '\nall checks passed');
process.exit(fail ? 1 : 0);
