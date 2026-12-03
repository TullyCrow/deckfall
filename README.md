# Deckfall

A gothic dungeon crawl for a work break, in the browser. Something has woken
beneath the cathedral. Each room offers a few doors; you choose which to open,
kill what is behind it, take what it drops, and go deeper until something
kills you.

**Play it: https://tullycrow.github.io/deckfall/** (works on a phone, installs as an app, plays offline)

<p align="center"><img src="docs/demo.gif" alt="A short recording of Deckfall being played on a phone" width="250"></p>

This is a build-in-public project: the game is playable from the first commit and
grows in the open. It began as a sci-fi game set on a dead ship (the tag
`sci-fi-v1` keeps that version); "Deckfall" is a working title from those days.

## Roadmap

- [x] Seeded runs, route choice, talents, loot tiers, a lord on every fifth depth
- [x] Phone-first layout, installable, offline, guided first run
- [x] Sound and atmosphere: slowed NASA recordings, heartbeat, whispers
- [x] A sanctum between depths, with an anvil for crafting
- [x] Gothic art direction: the room drawn from pixel tiles by torchlight, life and wrath orbs
- [x] Wrath and Smite
- [x] Enemies that wind up, and Guard and Bash to answer them
- [x] Encounters behind carved doors, settled with a d20 and three attributes
- [ ] Classes
- [ ] A reason for the descent, and something that carries between runs
- [ ] Balance pass from real play data

## Tone

Four regions lie under the cathedral: the Cathedral itself, the Catacombs from
depth 5, the Caves from depth 10 and Hell from depth 15. Each has its own walls,
floor and dead.

The top of the screen is the room you are standing in, drawn from 32-pixel
tiles: a wall, a floor, your knight in a pool of torchlight, and whatever you
are facing. Blows land as lunges and numbers. Loot of a better tier falls under
a pillar of light in its colour. On the deeper levels something occasionally
stands in the far dark for a tenth of a second, and is not in the room.

Sound is off until you turn it on, so the game is safe to open at a desk. With
it on, the ambience is real spacecraft recordings from NASA, slowed down until
they sound like a place far underground. Between rooms the log sometimes notes
things that change nothing in the game and are there only to make you doubt
the dark. When you are badly hurt you hear a heartbeat and red closes in from
the edges of the screen.

Every asset is free and credited in [public/CREDITS.md](public/CREDITS.md).

## What makes it different

- **You choose your route.** Every room is a pick between two or three doors
  with a hint about what is behind each. Some doors are unmarked and tell you
  nothing.
- **Seeded runs.** A seed builds the same dungeon every time, so a run can be
  retried, shared or raced. There is a daily seed.
- **Talents, not stat points.** Each level offers three talents; pick one.
  A shrine will sell you another for a share of your life.
- **Wrath.** Every blow you land or take fills the blue orb. When it is full,
  Smite spends it all on one great blow.
- **A sanctum between depths.** The stair always passes a chapel no one has
  defiled: rest once, and work at the anvil. Salvage and kills give shards;
  shards brew potions, temper what you wear, reforge it, or transmute three
  pieces into one of the next tier.
- **Fights play themselves until the enemy winds up.** Then the fight slows
  and it is your move. A crushing blow is met with Guard, which turns most of
  it and staggers the enemy; a spell is broken with Bash. Each comes back after
  four blows of your own, so one spent carelessly is not there when it is
  needed. You can also drink a potion (it costs you your next blow), Smite,
  flee, or skip to the end.
- **Not every door is a fight.** A carved door is an encounter: a chained
  reliquary, a skeleton with a dice cup, a dying knight. Some choices cost
  something; others are a check, one roll of a d20 plus Might, Grit or Guile
  against a number that rises with depth. The three attributes come from the
  stats your gear and talents already give you.

## On a phone

- **Installable and offline.** It is a progressive web app: add it to the home
  screen and it opens full-screen and plays with no connection. A small
  hand-written service worker (`pwa/sw.template.js`, filled in by a build step
  in `vite.config.ts`) stores every file on first visit.
- **Laid out for thumbs.** The decision of the moment sits in the lower half of
  the screen, above a fixed belt: the life orb, potion, Smite, pack and menu,
  and the wrath orb. On a 375 x 667 screen only the long lists scroll (the
  anvil, a peddler's stock, a large pile of loot), and the way out of each
  stays pinned in reach.
- **A guided first five minutes.** A new player gets one button, a hand-picked
  first dungeon whose opening fight is winnable and drops a weapon (a test
  keeps that true), and one-time tips that appear only when their moment comes
  up. Low life pulses the red orb and lights the potion slot.

## Running it

```sh
npm install
npm run dev      # play locally
npm test         # engine tests
npm run build    # typecheck and build to dist/
npm run deploy   # test, build and publish dist/ to GitHub Pages
```

## How it is built

- **`src/engine/`** is the whole game as plain TypeScript with no browser or
  framework code. `reduce(state, action)` is a pure function: the same state
  and action always give the same result. The random number generator's state
  is part of the game state, which is what makes saves, replays and seeded
  runs work.
- **`src/engine/bot.ts`** is a simple automatic player. The tests use it to
  play hundreds of full runs and fail if a balance change makes the game
  trivial or impossible.
- **`src/ui/`** is a thin React layer that draws the current state and sends
  actions. The game saves to the browser's local storage after every action.

Stack: TypeScript, React, Vite, Vitest. No other runtime dependencies.

## Credits

Inspired by [Dungeon Crawler on Demand](https://github.com/redpangilinan/dungeon-crawler-rpg-od)
by Red Pangilinan. Deckfall is a new codebase and shares no code or assets
with it.

Pixel art, engraving, sound, type and icon credits are in [public/CREDITS.md](public/CREDITS.md).

The pixel art is from [Dungeon Crawl Stone Soup](https://github.com/crawl/crawl)'s
tile set, released under CC0. The tile-by-tile list is in
[public/sprites/CREDITS.md](public/sprites/CREDITS.md). To add or change a
sprite, edit the list in `scripts/fetch-sprites.mjs` and run it; it refuses any
tile on that project's list of tiles with unclear licensing, and stops if it
cannot read that list.

The engravings behind the title, the opening story and each region's arrival
are public-domain works by Prout, Piranesi and Doré, taken from Wikimedia
Commons. The list is in [public/art/CREDITS.md](public/art/CREDITS.md);
`scripts/fetch-art.mjs` fetches and prepares them (it needs ImageMagick).

Icons are from [game-icons.net](https://game-icons.net) by Lorc, Delapouite and
Sbed, used under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) with their
background squares removed. The per-icon list is in
[public/icons/CREDITS.md](public/icons/CREDITS.md). To add or change icons,
edit the list in `scripts/build-icons.mjs` and run it against a clone of
[game-icons/icons](https://github.com/game-icons/icons).

## Licence

Code: GPL-3.0-only. See [LICENSE](LICENSE). Pixel art: CC0. Icons: CC BY 3.0. Audio: public domain. Fonts: SIL OFL 1.1.
