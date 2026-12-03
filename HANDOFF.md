# Deckfall handover

Written 2026-11-09, mid-way through a change of art direction. Read this first.

## Where things stand

| | State |
| --- | --- |
| Live site | https://tullycrow.github.io/deckfall/ is still the **sci-fi** version (commit `939ee7a` on `main`) |
| Tag `sci-fi-v1` | The sci-fi game, kept so it can be restored in one step |
| Branch `gothic` | The **gothic (Diablo-like) rebuild**, work in progress, **not deployed** |

The owner asked to "change the art direction entirely, make it like Diablo, playable during a
work break, really lean into it", and said earlier "we can revert if it doesn't hit". The gothic
branch replaces the sci-fi setting completely. Nothing on it has been shown to the owner yet.

## What the gothic branch already has

- **Engine** (`src/engine`): all 27 tests pass. Renamed throughout: sanctum (was safe pod), anvil
  recipes temper / reforge / transmute / potion, shards (was parts), trinket slot (was gadget).
  New: **Wrath** and the **Smite** action (`WRATH` in `data.ts`), regions by depth
  (`regionOf`: Cathedral, Catacombs from 5, Caves from 10, Hell from 15), a `drop` log cue for
  Legendary and Mythic finds. Save version is 5.
- **Content** (`src/engine/data.ts`): gothic bestiary, lords, talents, item bases, door text,
  whispers, sanctum lines. Tier labels are Normal, Magic, Rare, Legendary, Mythic.
- **Art**: 59 sprites from Dungeon Crawl Stone Soup (CC0) in `public/sprites`, fetched by
  `scripts/fetch-sprites.mjs`, which refuses any tile on that project's unclear-licence list.
  22 game-icons.net icons in `public/icons` (`scripts/build-icons.mjs`). The NASA photographs,
  static GIF and hull texture were deleted; the NASA **audio** is kept.
- **Interface** (`src/ui`): `Scene.tsx` draws the room from tiles (wall, floor, hero, monster,
  doors, loot beam, damage numbers, torchlight). `App.tsx` has the top bar, scene, log, panel and
  the "belt": red life orb, four slots (potion, Smite, pack, menu), blue wrath orb. `Stage.tsx`,
  `parts.tsx`, `tips.ts`, `styles.css` are rewritten. Fonts are Cinzel and EB Garamond.
- Sound is now **off by default** (work-break play); the title screen has the toggle.

## Layout review (done 2026-11-09, uncommitted in the working tree until the owner says to commit)

The two layout bugs had one cause: the scene carries a class named after the phase
(`scene-doors` while choosing a door), and the row of door sprites inside it was also called
`.scene-doors`, which is absolutely positioned and one tile high. On every doors screen the whole
scene left the column. The inner row is now `.door-row`.

Every screen was then played and looked at on 375 x 667 and 390 x 844 (title, doors, combat, loot,
talent, sanctum, pack, menu, shrine, peddler, death, each with and without its tip). Also changed:

- Short phones no longer hide the scene while a tip is up; the room is drawn smaller instead.
- The caption inside the scene ("Cathedral · depth 1") is gone. It sat on the wall and the first
  door, and the bar directly above says the same thing.
- The log gives up its older lines before the panel below has to scroll.
- The way out is pinned at the bottom of the peddler and loot panels, as it already was in the sanctum.

What still scrolls, on purpose: the anvil, a peddler's stock, and a large pile of loot.

Small things seen and left alone:

- In the peddler's list a stat line can wrap with its " · " separator left at the end of the line.
- **The app icon (`public/pwa/*.png`) is still the sci-fi one** (cyan deck lines on navy). It needs
  redrawing for the gothic game; best done once the name is settled.

## Added 2026-11-10 after the owner played it ("I like the game, but it feels empty")

The owner then said "you do it and I'll test it". Built, uncommitted, awaiting their verdict:

- **Tells.** An enemy that can (see `tells` on each archetype; rats and bats cannot) sometimes
  winds up instead of striking: `heavy` or `spell`. The numbers are `TELLS` in `data.ts`.
- **Guard and Bash** (`ABILITIES`). Guard turns most of a heavy blow and staggers the enemy; Bash
  breaks a spell. Each returns after four blows landed. The fight slows during a wind-up
  (`HOLD_MS` in `App.tsx`) and stops outright the first time a player meets each kind, until they
  answer it or dismiss the tip.
- **Encounters.** A new door kind, `event` ("Carved door"), opens one of six written encounters
  (`EVENTS` in `data.ts`). Options either cost something or are a d20 check: die + attribute
  against `checkDc(floor)`. Might, Grit and Guile are derived from stats in `attributes()`.
  Nothing in an encounter can kill.
- The first-run seed is now `first-28` (a bat, which has no tells). Save version is 6.
- Six more game-icons.net icons, one by a third author (Sbed), credited.
- Balance from 200 bot runs: median depth 15 when the bot answers every tell, 10 when it never
  does; checks succeed about 60% of the time.

Not done, and worth doing next if the owner likes the direction: more encounters (six repeat
within a long run), tells for the lords that are their own rather than the generic two, a reason
for the descent, something that carries between runs.

## Added 2026-11-11 after the owner said "Deckfall is a winner, it needs better onboarding, some more artwork"

Built, uncommitted, awaiting their verdict. The engine is untouched, so every seed plays as before.

- **Prologue.** A first-ever run opens with three story pages over engravings (`PROLOGUE` in
  `src/ui/Story.tsx`): why you are here, then "pick a door, win the room, go deeper". Told once
  (`intro` in the seen-tips list), skippable.
- **Region arrivals.** The first doors of depth 5, 10 and 15 are preceded by one page naming the
  region (`ARRIVALS`). Shown once per run; the last one shown is kept in `deckfall.arrival.v1`.
- **Hints that point.** Each tip now has a three-word title, at most two short sentences, and an
  optional `target`; the thing it is about (doors, life orb, potion, Smite, Guard, Bash, pack,
  loot) is ringed in gold while the tip is up (`data-coach` on `.app`, `data-coach-id` on targets).
- **Controls arrive when needed**, on the first run only: Guard and Bash stay hidden until an enemy
  that can wind up appears; Speed and Skip stay hidden until the first kill. "Room 1 of 3" is
  written beside the pips on depth 1. The menu has "Show the hints again".
- **Engravings** in `public/art` (Prout's Milan nave, Piranesi's Carceri XIV, Doré's gate of Hell,
  Lucifer and Death on the Pale Horse; all public domain), fetched and processed by
  `scripts/fetch-art.mjs`, which needs ImageMagick. Used on the title, the story pages and, faintly,
  the death panel.
- **Furnished rooms.** 13 more Stone Soup tiles (banners, columns, graves, skull pikes, statues,
  cobwebs) stand at the back of each room, chosen per region and fixed per room by a hash in
  `Scene.tsx` (`DECOR`, `furnish`); two CSS wall torches light every room that is not a door choice.
  One candidate tile was on the unclear-licence list and the fetch script refused it, as designed.
- Checked in a headless browser at 390 x 844, 375 x 667 and 360 x 640.

Not done: `public/og.jpg` and `docs/demo.gif` still show the old title screen; the app icon is
still the sci-fi one.

## The walking game, added 2026-11-11 (later the same day)

The owner played the new introduction and said: "the intro was great but the game doesn't match
it, could we make a browser Diablo 1 knockoff?" and "I love the cathedral aspect though". Built,
uncommitted, awaiting their verdict: a real-time dungeon crawler in that genre, in our own
cathedral setting. It is not a copy of Diablo: no names, monsters, levels, art or layout of theirs.

- **It is now the game.** "Enter the cathedral" starts it. The door-by-door game is still in the
  code and reachable from the title ("The older game: one door at a time"); its saves are only
  resumed if it was the last game chosen (`deckfall.classic.v1`).
- **Rules** are in `src/crawl/sim.ts`, pure and testable: a 40 x 40 level of rooms and corridors
  built from seed and depth, a torch radius with line of sight, tap-to-walk pathfinding, monsters
  that wake when seen and chase, real-time blows, heavy blows that are wound up and can be stepped
  away from, loot on the floor, tombs to break open (one in eight is a mimic), altars that heal
  once, stairs, a lord on every fifth depth who keeps the stairs shut.
- **It reuses the old engine** for everything that is not walking: the hero, gear, talents,
  sanctum, anvil and death screen. `menuAction` dresses the state as a door-game state, runs
  `reduce`, and copies the result back; `Stage` and the pack sheet draw those screens unchanged.
- **Screen** is `src/ui/Crawl.tsx`: one canvas drawn every frame, with the bar, belt, hints and
  panels as ordinary elements over it. Saved every two seconds and on leaving (`deckfall.crawl.v1`).
  Keyboard: arrows or WASD, Q potion, Space smite, E stairs, T talent.
- **Hints** for it are `CRAWL_TIPS` in `tips.ts`. The first heavy blow stops the world until the
  player taps.
- **Balance** numbers are `TUNING` in `sim.ts`. `npx vite-node scripts/crawl-balance.mjs` plays 60
  runs with the bot in `src/crawl/bot.ts`: a player who never steps away from heavy blows reaches
  about depth 8. The bot that does step away often stalls, so its figures are not to be trusted
  yet. No person has judged the difficulty or the pace.
- Checked in a headless browser on a Pixel 7, a 360 x 640 phone and a 1280 x 800 window: walking,
  fighting, a wind-up, loot, talent, stairs, sanctum, next depth, region arrival, death, new run.

Not done, and the obvious next steps if the owner likes it: ranged and casting monsters (every
monster walks up and hits), anything to buy (the peddler is not in this game), the carved-door
encounters, a map, sound made for walking, lords with their own tricks, an ending. The README,
`og.jpg` and `demo.gif` still describe the door game.

**To play the working tree:** `npm run build`, then open https://deckfall.tac88.info (the owner's
private address; a `vite preview` of `dist/` on port 4317; it is a plain background process, so start it again
after a reboot: `PREVIEW_HOST=deckfall.tac88.info npm run preview -- --port 4317 --strictPort --host 127.0.0.1`). A rebuild is live
there at once. The public site is unaffected.

## Still to do before the gothic version can go live

- Show the gothic version to the owner. Nothing on this branch has been seen by them yet.
- Decide the name: "Deckfall" and the word "deck" no longer fit a cathedral dungeon. The owner
  said "I'm not sure about renaming". The interface now says "depth". The README, link-preview
  card and app icon all carry the name, so they follow this decision.
- Redraw the app icon (see above).
- Balance: the test bot dies around depth 10. Not yet judged by a person.
- Then merge `gothic` into `main` and run `npm run deploy`.

`README.md` and `public/CREDITS.md` now describe the gothic game. `public/og.jpg` and
`docs/demo.gif` were remade from the game itself (a headless-browser picture of the title tiles,
and a recording of the first three rooms); the scripts for that and for the screen-by-screen
walkthrough were throwaway and are not in the repo.

## How to work on it

```sh
npm install
npm run dev        # play locally
npm test           # engine tests
npm run build      # typecheck and build to dist/
npm run deploy     # test, build, publish dist/ to GitHub Pages (only from main, when ready)
```

Pushing needs the GitHub CLI's login:
`git -c credential.helper= -c credential.helper='!gh auth git-credential' push`.

To restore the sci-fi game on the live site: check out `sci-fi-v1` (or `main` while it is still
at `939ee7a`) and run `npm run deploy`.

## Decisions the owner has made

- Build in public; a portfolio piece. Code is GPL-3.0-only and public.
- "UI/UX are king." Phone first, installable, offline.
- Wants crafting and a safe place between levels (built: sanctum and anvil).
- Not ready to market it: "I don't think we have a shippable product yet". No Play Store.
- Free assets only, each credited, each with a licence that allows redistribution.

## Ideas discussed but not decided

- A reason for the descent, and something that carries between runs. (For the sci-fi version this
  was a "you are being broadcast" premise with a Director's voice and ratings; it has not been
  rethought for the gothic setting.)
- Classes with ability scores and d20 checks (the owner's original "sci-fi DnD" idea).
- Finishers, and an ending.
