# MinTCG

A static site for a personal trading-card collection — five pages, no framework,
no backend. All data lives in `data/*.json`; card photos live in `images/`.

It started as a Pokémon tracker and now holds several games side by side:
**Pokémon**, the **One Piece Card Game** and **Riftbound: League of Legends**.
Each card and sealed product names its game, prices are fetched per game, and
the Portfolio, Cards and Sealed pages can be filtered to one game or show the
split across all of them.

```bash
npm run build     # build into dist/
npm start         # build, then serve at http://localhost:5173
```

There are no dependencies to install. Node 18+ is all you need.

> **Open the served URL, not the files.** The pages load their data with
> `fetch()` and use ES modules, which browsers block over `file://`. Use
> `npm start`.

---

## The five pages

| Page | File | What it shows |
|---|---|---|
| **Portfolio** | `src/index.html` | Cards with a price, most valuable first, plus the total. Cards with no price are omitted by design. |
| **Cards** | `src/cards.html` | Every card. Grid or sortable table, with filters for set, language, tag and has-price, plus search. |
| **Sets** | `src/sets.html` | Set completion as binder pockets. Filled = owned; dashed = missing. |
| **Sealed** | `src/sealed.html` | Unopened boxes, bundles and collections, with quantities and line values. |
| **Wishlist** | `src/wishlist.html` | Missing set slots **plus** standalone wants, in list or card view, grouped by set, with a max-price filter. |

Clicking any card, pocket, wishlist row or sealed product opens a **detail
sheet**: the big image, every field, the price with its source and date, and
TCGplayer / PriceCharting buttons. ‹ › and the arrow keys step through the list
you are looking at; Esc closes it.

The leaf button in the top bar switches the whole site between the **purple**
and **green** palettes (independent of light/dark); the choice is remembered. "Got it" on the Wishlist is a local note in your browser
(`localStorage`) — it greys the row out across tabs but does **not** change the
JSON. Update the files for real changes.

---

## Everyday workflows

Say these in the Claude Code chat panel; each one is a skill in `.claude/skills/`.

### Adding cards you just got — "add cards"

Drop photos of the new cards into the chat. Claude reads each card, saves your
photo to `images/cards/c###.jpg` (plus a thumbnail), appends it to
`data/cards.json`, fills the matching set slot and ticks it off the wishlist.

The photos saved are **your own** — the skill does not download card art.

### Adding cards you want — "add to wishlist"

Drop a photo, paste a name, or paste a TCGplayer/PriceCharting URL. Claude
confirms the card, checks you do not already own it or already list it, looks up
the price, and appends it to `data/wishlist.json`.

### Refreshing prices — "update prices"

You usually do not need to: the site refreshes prices **every Sunday** on its
own (see [Automatic weekly prices](#automatic-weekly-prices)). To refresh now,
open the repo's **Actions → Deploy to GitHub Pages → Run workflow**.

Saying "update prices" in Claude Code still works for a local preview or for
cards the sync cannot match: Claude writes `data/prices.json` with today's date,
flags anything that moved more than 20%, and reports the new collection total.

---

## Data files

### `data/games.json` — the games you track

The registry every other file refers to. One entry per game:

```json
{
  "key": "onepiece",
  "name": "One Piece",
  "short": "OP",
  "categories": { "EN": 68 },
  "tcg_search": "all",
  "publisher": "Bandai Namco / Eiichiro Oda / Shueisha / Toei Animation"
}
```

- `key` is what cards and sealed entries put in their `"game"` field.
- `short` is the badge label shown on rows and in the detail sheet.
- `categories` maps a language to its [TCGCSV](https://tcgcsv.com) category id —
  Pokémon has `EN: 3` and `JP: 85`; One Piece is `68`; Riftbound is `89`. The
  price sync downloads a game's catalogue only if something of that game is
  tracked, so adding a game here costs nothing until you own some of it.

**A record with no `"game"` field means Pokémon.** The original collection was
Pokémon-only and those records were never relabelled; anything new should name
its game. A card is only ever matched against its own game's catalogue, so a
wrong game leaves an item unpriced rather than mis-priced, and `npm run check`
fails outright on a game key that is not in the registry.

To add a game: find its category id in `https://tcgcsv.com/tcgplayer/categories`,
append an entry here, and add a `--g-<key>` / `--g-<key>-bg` colour pair to both
the light and dark token blocks in `src/css/main.css` so its badge is coloured
(without them the badge still renders, in neutral grey).

### `data/cards.json` — cards you own

```json
{
  "id": 20,
  "name": "Umbreon ex",
  "number": "060/131",
  "set": "Prismatic Evolutions",
  "set_key": "pre-dr",
  "rarity": "Double Rare",
  "printing": "Holofoil",
  "lang": "EN",
  "condition": "Near Mint",
  "binder_page": "p03",
  "image": "c020.jpg",
  "tags": ["eevee"],
  "search_string": "Umbreon ex 060"
}
```

- `id` — unique and permanent. Set slots and image filenames point at it, so
  never reuse one, even a gap in the numbering.
- `set_key` — the `key` of the matching set in `sets.json`, or `null`.
  **Prices resolve through this field** (see below).
- `image` — filename inside `images/cards/`, or `null` for a grey placeholder.
- `tags` — `eevee`, `pika`, `starter`, `ralts`, `mega`, `art`, `jp`.
- `warn` — optional note; the Cards page shows a ⚠ you can hover.

### `data/sets.json` — sets you are completing

```json
{
  "key": "pre-dr",
  "name": "Prismatic Evolutions: Eeveelution ex",
  "lang": "EN",
  "note": "The nine double rares, without stamps",
  "slots": [ { "number": "060/131", "name": "Umbreon ex", "card_id": 20 } ]
}
```

`card_id` is the owned card's `id`, or `null` for a gap. Every `null` slot shows
up automatically on the Wishlist page — do not also add it to `wishlist.json`,
or it will be listed twice.

### `data/prices.json` — market values

```json
{
  "checked_date": "Nov 11, 2026",
  "sources": { "pre-dr": "TCGplayer market" },
  "pre-dr": { "060/131": 155.25 }
}
```

Keyed by **set key**, then card number. A price is only applied to a card whose
`set_key` (or set name) matches that bucket — the site will not guess a price
from a card number alone, because numbers repeat across sets and printings. The
plain and the Surprise-Box-stamped `Umbreon ex 060/131` are different cards worth
different amounts, and are priced separately.

`checked_date` drives the "Prices last updated" banner, which turns yellow after
30 days. Prices are plain numbers; `null` means "looked up, not found".

### `data/sealed.json` — unopened product

```json
{
  "id": 9,
  "name": "The Time of Battle Booster Pack",
  "set": "The Time of Battle",
  "game": "onepiece",
  "qty": 8,
  "price_usd": 7.08,
  "price_checked": "Nov 15, 2026",
  "search_string": "The Time of Battle Booster Pack",
  "price_note": "OP-16 single booster packs, not sleeved packs"
}
```

`qty` is how many you own; the Sealed page shows unit price × quantity, and the
Portfolio's "Total holdings" tile adds the sealed value to the card value.

To add a product: give it the next `id`, its `name`, the `set` (use the upstream
group name — it is searched first), its `game`, and `qty`. Then:

```bash
node scripts/fetch-sealed-images.mjs --write   # product shot
npm run prices:write                           # price it, then verify
```

`search_string` overrides the name when the two differ upstream. `price_note` is
free text, and worth using when a product has a close sibling you do **not**
own — the Riftbound Player bundle rather than the Signature edition, a loose
booster pack rather than a sleeved one. The sync preserves such a note; it only
clears one attached to a hand-entered price it has replaced.

### `data/wishlist.json` — standalone wants

Cards you want that are **not** part of a tracked set. Same shape as a card
(including an optional `"game"`), plus `"owned": false`, `price_usd` and
`price_checked`. Setting `"owned": true` keeps
the history but hides it from the want list.

---

## Images

- `images/cards/c###.jpg` — ~800px wide, quality ~82.
- `images/thumbs/c###.jpg` — 200px wide; used by the table and pocket views.

Both use the card's zero-padded `id`. The site shows each owned card's
TCGplayer product image instead (see below); these photos are the fallback for
a card no product image is found for. A card with no photo uses `"image": null`.

To add one by hand:

```bash
python3 -I -c "
from PIL import Image; im=Image.open('photo.png').convert('RGB')
w,h=im.size
im.resize((800,round(h*800/w))).save('images/cards/c179.jpg','JPEG',quality=82,optimize=True)
im.resize((200,round(h*200/w))).save('images/thumbs/c179.jpg','JPEG',quality=78,optimize=True)"
```

---

## Syncing prices and missing-card art

Two scripts pull from [TCGCSV](https://tcgcsv.com), a free daily mirror of
TCGplayer's own price feed. No API key, no scraping.

```bash
npm run prices          # dry run: report, write nothing
npm run prices:write    # update data/prices.json, then sanity-check it
npm run images:need     # download art for cards you don't own
npm run check           # sanity-check prices without re-fetching
```

`fetch-prices` reads each card's **market price** (the median of recent sales),
never the lowest listing. When one number matches several different products —
a Pokémon Center Exclusive, or a same-numbered card from an unrelated set — it
prefers the plain printing, and if that still leaves a tie across sets it
reports the card as ambiguous and leaves it **unpriced** rather than averaging
two different cards together.

`npm run check` verifies every card resolves, that printings of one number stay
in separate buckets, and that no price is implausible. It exits non-zero, so it
can gate a deploy. It writes prices bucketed by `set_key`, fills in each
card's `set_key` so lookups resolve exactly, and appends one point to
`history[]` for the Portfolio chart. Re-running on the same day replaces that
day's point rather than adding a duplicate.

### Automatic weekly prices

`.github/workflows/pages.yml` runs `npm run prices:write` every Sunday at 21:23
UTC (and whenever you press **Run workflow**), then deploys. TCGCSV is queried
from the GitHub Actions runner, never from visitors' browsers.

The result is committed to a separate **`prices-data`** branch, not to `main`,
so `main`'s history holds only real changes. Every deploy, including a plain
push to `main`, merges that branch into `data/` first with
`scripts/apply-price-data.mjs`:

- `prices.json`: the newer `checked_date` wins, and the Portfolio `history[]`
  keeps every point from both sides. A local `prices:write` you commit to `main`
  is therefore never lost.
- `sealed.json`, `wishlist.json`, `cards.json`: only price fields (and a missing
  `set_key`) are taken from the branch. Which cards you own, quantities and
  wishlist entries always come from `main`; hand-entered sealed prices stay.

If the sync fails (TCGCSV down, `npm run check` rejects the data), nothing is
committed or deployed and the live site keeps its last prices. Leave the
`prices-data` branch alone; it is rewritten only by the workflow.

GitHub pauses scheduled workflows in a public repo after 60 days without
repository activity. If prices stop moving, check the Actions tab and re-enable
the workflow there.

`fetch-missing-images` downloads product shots for cards you do **not** own —
the empty set slots and the wishlist — into `images/need/`, and writes
`data/need-images.json` mapping each slot to its file. It also fetches a
product image for every owned card, the picture of the exact product the price
sync priced it from, keyed `owned|<id>`. The site shows that in place of your
photo, which stays as the fallback; this never touches `images/cards/`.

It covers every game in `data/games.json`, matching each card only inside its
own game's catalogue. You rarely need to run it yourself: the price sync runs it
straight after the prices and saves the art on the `prices-data` branch beside
them, and every deploy lays that art over `images/need/`. A card added to the
wishlist gets its picture on the next sync — the Sunday one, or **Run workflow**
now. Pictures already saved are kept, so only new wants download anything, and
a failed art step never stops the prices.

Not every card is found: McDonald's 2021 and Delta Species δ cards are named
differently on TCGplayer, so they keep the leaf placeholder.

```bash
node scripts/fetch-sealed-images.mjs --write   # product shots for data/sealed.json
```

Matches each sealed product by exact name on TCGCSV, **within its own game's
catalogue**, saves a 400px shot to `images/sealed/s<id>.jpg`, and records `image`
and `tcgplayer_id` on the entry (the TCGplayer button then links to the product
page itself).

A sealed product with no TCGCSV price row can carry a hand-entered price:
`"price_usd"`, `"price_source": "manual"` and a `"price_note"` saying where it
came from. `prices:write` keeps and counts it, and replaces it automatically once
the feed has a real price.

## Brand

MinTCG's logo is a cartoon mint leaf, drawn by `scripts/make-logo.py` rather
than by hand so its teeth stay even. `src/img/logo.svg` (the nav) and
`src/img/mintcg.svg` (the browser tab) are the leaf alone; the app icons
`src/img/mintcg-*.png` put it on a soft mint tile, and the maskable ones keep it
inside the area launchers never crop. `src/img/mintcg-32.png` is the tab icon for
browsers that cannot show an SVG one, such as Safari. The script's header says
how to regenerate them.

Icon files get a new name when the artwork changes: browsers cache a tab icon
hard and by its address, so a new picture under an old name may never show.

## Wallpapers and palettes

`src/img/bg-wide.webp` (desktop) and `src/img/bg-portrait.webp` (phones) are the
owner's sprite wallpapers. The green palette uses recoloured copies made with:

```bash
python3 -I scripts/recolor-wallpaper.py <source.png> src/img/bg-wide-green.webp '#d6f3dd' '#e7f7d3' '#fdf4dc'
```

It swaps only the sky gradient (top, middle, bottom colours) and leaves the
sprites alone. To use your own green art instead, save it over
`bg-wide-green.webp` / `bg-portrait-green.webp`; the sky colours to match are
`#d6f3dd` → `#e7f7d3` → `#fdf4dc` (light) and `#132a1d` → `#22261a` (dark).

## Regenerating JSON from the old Python files

If you still edit `cards_data.py`, `sets_data.py`, `prices.py` or `wish_data.py`:

```bash
python3 scripts/convert.py --src legacy            # dry run, writes nothing
python3 scripts/convert.py --src legacy --write    # actually write data/*.json
```

It handles tuple-style slots, fills in missing ids and search strings, infers
tags, and backfills each card's `set_key` from the set slots. **It overwrites
`data/*.json`** — commit first.

---

## Deploying

`npm run build` copies `src/`, `data/` and `images/` into `dist/`, after checking
that the JSON parses, that no two cards share an id, and that every referenced
image exists. It fails on broken JSON and warns about dangling references.

Point Vercel or GitHub Pages at `dist/` with no build step beyond `npm run build`.
`dist/` is gitignored.

---

## Current state

149 cards across binder pages p01–p20 · 16 tracked sets · 3 standalone wants ·
9 sealed products across three games. Cards show TCGplayer product images, with
the owner's photos as the fallback.

**Holdings** (Nov 15, 2026): **$3,527.87** — cards $2,094.08 + sealed $1,433.79.
By game: Pokémon $2,996.23 · Riftbound $475.00 · One Piece $56.64.

**The Riftbound Worlds Bundle 2026 carries a hand-entered price** of $175,
marked `"price_source": "manual"`. TCGCSV's Riftbound catalogue lists a *Worlds
Bundle 2025* but no 2026 bundle, so there is nothing upstream to read; the owner
confirmed the item is the 2026 one. The sync keeps and counts the manual figure
and replaces it automatically once a real price exists.

Card data came from the owner's own `cards_data.py` export, so set, number,
rarity and binder page are authoritative. All 147 entries matched a photo
one-to-one with nothing left over on either side.

**The Portfolio chart** reads `history[]` in `data/prices.json` — one point per
price sync. It draws a marker for the first point and a line from the second on.

**Missing cards** show the real card art, desaturated and dimmed, with a red
NEED chip — so you can see what you're hunting while it still reads clearly as
"not owned". Cards with no product image fall back to a leaf placeholder.

**Prices:** all 149 cards and 8 of 9 sealed products are priced from TCGplayer
market data (the ninth is hand-entered)
(`node scripts/fetch-prices.mjs --write`). Values are estimates, not an
appraisal.
