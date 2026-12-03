import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  BAG_SIZE,
  LOW_HP,
  WRATH,
  itemScore,
  playerStats,
  regionOf,
  xpToNext,
  type Action,
  type LogEntry,
} from '../engine';
import {
  MAP_H,
  MAP_W,
  SIGHT,
  descend,
  drinkPotion,
  isFloor,
  menuAction,
  nudge,
  onStairs,
  openTalents,
  shell,
  smite,
  step,
  tapTile,
  tileIndex,
  type CrawlState,
} from '../crawl/sim';
import { sound, type Effect } from './audio';
import { PackSheet } from './PackSheet';
import { Icon, Meter, Orb, Sheet, Sprite, spriteUrl } from './parts';
import { buzz } from './pwa';
import { Stage } from './Stage';
import { ARRIVALS, Story } from './Story';
import { loadArrival, saveArrival, saveCrawl, type Records } from './storage';
import { CRAWL_TIPS, TIPS, crawlTipFor, tipFor, type Tip } from './tips';

interface CrawlProps {
  /** The run to play. Kept by reference and changed in place; this component saves it. */
  state: CrawlState;
  records: Records;
  onRecords: (update: (records: Records) => Records) => void;
  seenTips: string[];
  onSeenTip: (id: string) => void;
  onResetTips: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
  onNewRun: (seed?: string) => void;
  onQuit: () => void;
}

const RARITY_COLOUR: Record<string, string> = {
  common: '#d9d2c5',
  uncommon: '#7f9bff',
  rare: '#f5e36b',
  epic: '#ff8f3a',
  legendary: '#d59bff',
};

const FLOAT_COLOUR = { hit: '#ffe9a8', crit: '#ffb347', hurt: '#ff5a48', heal: '#86d98f', miss: '#b9c4d6' } as const;

function effectFor(entry: LogEntry): Effect | null {
  if (entry.cue) return entry.cue;
  if (entry.tone === 'hit') return 'hit';
  if (entry.tone === 'hurt') return 'hurt';
  if (entry.tone === 'loot') return 'pickup';
  return null;
}

/** Sprites are loaded as they are first drawn, and kept. */
const images = new Map<string, HTMLImageElement>();
function image(name: string): HTMLImageElement | null {
  let img = images.get(name);
  if (!img) {
    img = new Image();
    img.src = spriteUrl(name);
    images.set(name, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Everything the bars and buttons show, as one string, so they redraw only when it changes. */
function signature(s: CrawlState): string {
  const p = s.player;
  return [
    p.hp, p.wrath, p.potions, p.gold, p.shards, p.level, p.xp, p.bag.length, s.depth, s.logSeq, s.pendingBoons,
    s.menu?.type ?? '', onStairs(s) ? 1 : 0, s.sealed ? 1 : 0, s.mobs.length,
    s.mobs.some((m) => m.windup > 0) ? 1 : 0, s.hero.target ?? '', s.drops.length,
  ].join('|');
}

export function Crawl({ state, records, onRecords, seenTips, onSeenTip, onResetTips, soundOn, onToggleSound, onNewRun, onQuit }: CrawlProps) {
  const s = state;
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [sheet, setSheet] = useState<'pack' | 'menu' | null>(null);
  const [arrived, setArrived] = useState(loadArrival);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paused = useRef(false);
  const view = useRef({ w: 0, h: 0, tile: 48 });

  const { player, menu } = s;
  const stats = playerStats(player);
  const region = regionOf(s.depth);
  const dead = menu?.type === 'dead';
  const hurtBadly = !dead && player.hp < stats.maxHp * LOW_HP;

  // Reaching a new region stops the game for a page.
  const arrivalKey = `${s.seed}|${region.id}`;
  const arrival = !menu && region.from > 1 && s.depth === region.from && arrived !== arrivalKey ? ARRIVALS[region.id] : undefined;
  useEffect(() => saveArrival(arrived), [arrived]);

  // One hint at a time: about the world while walking, about the panel while a menu is open.
  const menuTip = menu ? tipFor(shell(s), seenTips) : null;
  const worldTip = menu || arrival ? null : crawlTipFor(s, seenTips);
  const tipId: string | null = menuTip ?? worldTip;
  const tip: Tip | null = menuTip ? TIPS[menuTip] : worldTip ? CRAWL_TIPS[worldTip] : null;
  const shownTip = useRef<string | null>(null);
  useEffect(() => {
    const previous = shownTip.current;
    shownTip.current = tipId;
    if (previous && previous !== tipId) onSeenTip(previous);
  }, [tipId, onSeenTip]);
  // The first heavy blow waits for the player, once.
  const holding = worldTip === 'c-windup';

  paused.current = sheet !== null || arrival !== undefined || holding;

  const act = useCallback(
    (action: Action) => {
      menuAction(s, action);
      saveCrawl(s);
      redraw();
    },
    [s],
  );

  // Count the run once it has ended.
  useEffect(() => {
    if (!dead) return;
    const mark = `${s.seed}:${s.tally.turns}:${s.depth}`;
    onRecords((r) =>
      r.lastRun === mark
        ? r
        : { bestDeck: Math.max(r.bestDeck, s.depth), runs: r.runs + 1, lastRun: mark, lastWasBest: r.runs > 0 && s.depth > r.bestDeck },
    );
    saveCrawl(s);
  }, [dead, s, onRecords]);

  useEffect(
    () => sound.setMood({ deck: s.depth, low: hurtBadly, dead, safe: menu?.type === 'sanctum' }),
    [s.depth, hurtBadly, dead, menu?.type],
  );

  // The loop: move the world on, draw it, play what was just heard, and keep the bars in step.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let frame = 0;
    let last = performance.now();
    let shown = signature(s);
    let heard = s.log.at(-1)?.id ?? -1;
    let lastHp = s.player.hp;
    let sinceSave = 0;
    const keys = new Set<string>();

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      view.current = { w: box.width, h: box.height, tile: Math.max(38, Math.min(62, Math.round(box.width / 8.5))) };
      canvas.width = Math.round(box.width * dpr);
      canvas.height = Math.round(box.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(100, now - last);
      last = now;
      if (!paused.current) {
        if (!s.menu && s.hero.t >= 1 && keys.size > 0) {
          const dx = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
          const dy = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0);
          if (dx || dy) nudge(s, dx, dy);
        }
        step(s, dt);
        sinceSave += dt;
      }
      draw(ctx, s, view.current, now);

      const fresh = s.log.filter((entry) => entry.id > heard);
      heard = s.log.at(-1)?.id ?? heard;
      for (const entry of fresh.slice(-3)) {
        const effect = effectFor(entry);
        if (effect) sound.play(effect);
      }
      if (s.player.hp < lastHp) buzz(s.player.hp === 0 ? [40, 60, 120] : 12);
      lastHp = s.player.hp;

      const next = signature(s);
      if (next !== shown) {
        shown = next;
        redraw();
      }
      if (sinceSave > 2000) {
        sinceSave = 0;
        saveCrawl(s);
      }
    };
    frame = requestAnimationFrame(tick);

    const KEY: Record<string, string> = {
      arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down', arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right',
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || paused.current) return;
      const key = event.key.toLowerCase();
      const dir = KEY[key];
      if (dir) {
        event.preventDefault();
        if (event.type === 'keydown') keys.add(dir);
        else keys.delete(dir);
        return;
      }
      if (event.type !== 'keydown' || event.repeat) return;
      if (key === 'q' || key === '1') drinkPotion(s);
      else if (key === ' ' || key === '2') smite(s);
      else if (key === 'e' || key === 'enter') descend(s);
      else if (key === 't') openTalents(s);
      else return;
      event.preventDefault();
      redraw();
    };
    const save = () => saveCrawl(s);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', save);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', save);
      saveCrawl(s);
    };
  }, [s]);

  // A tap walks, fights or uses. Holding and dragging keeps the hero following the finger.
  const pointer = useRef({ down: false, last: 0 });
  const tapAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || s.menu) return;
    const box = canvas.getBoundingClientRect();
    const { w, h, tile } = view.current;
    const hero = s.hero;
    const wx = lerp(hero.fx, hero.x, hero.t) + (clientX - box.left - w / 2) / tile;
    const wy = lerp(hero.fy, hero.y, hero.t) + (clientY - box.top - h / 2) / tile;
    // A monster is a small thing to hit with a thumb: take the nearest one within reach of the tap.
    let best: { x: number; y: number } | null = null;
    let bestD = 0.8;
    for (const mob of s.mobs) {
      if (!s.visible[tileIndex(mob.x, mob.y)]) continue;
      const d = Math.hypot(lerp(mob.fx, mob.x, mob.t) - wx, lerp(mob.fy, mob.y, mob.t) - 0.2 - wy);
      if (d < bestD) {
        bestD = d;
        best = mob;
      }
    }
    if (best) tapTile(s, best.x, best.y);
    else tapTile(s, Math.round(wx), Math.round(wy));
    if (shownTip.current === 'c-windup' || shownTip.current === 'c-move') onSeenTip(shownTip.current);
  };

  const toggleSound = onToggleSound;
  const canDrink = !dead && player.potions > 0 && player.hp < stats.maxHp;
  const canSmite = !menu && player.wrath >= WRATH.max;
  const upgrades = player.bag.filter((item) => itemScore(item) > itemScore(player.equipment[item.slot])).length;
  const lines = s.log.filter((entry) => entry.text).slice(-3);
  const standing = !menu && onStairs(s);
  const coach = tip?.target;

  return (
    <div className={`app play crawl ${hurtBadly ? 'is-low' : ''}`} data-coach={coach}>
      {arrival && (
        <Story cards={[{ ...arrival, kicker: `Depth ${s.depth}` }]} doneLabel="Go on" onDone={() => setArrived(arrivalKey)} />
      )}
      <header className="bar">
        <div className="where">
          <span className="where-name">{region.name}</span>
          <span className="where-depth num">{s.depth}</span>
          <span className="where-room">{s.sealed ? 'Its lord is here' : s.mobs.length === 0 ? 'Silent' : `${s.mobs.length} still walk`}</span>
        </div>
        <span className="purse num">
          <span className="shards">{player.shards} shards</span>
          <span className="gold">
            <Sprite name="gold" /> {player.gold}
          </span>
        </span>
      </header>

      <div className={`field region-${region.id} ${menu ? 'field-held' : ''} ${standing || s.pendingBoons > 0 ? 'field-prompted' : ''}`}>
        <canvas
          ref={canvasRef}
          className="field-canvas"
          aria-label="The dungeon. Tap to walk, tap a monster to fight it."
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            pointer.current = { down: true, last: performance.now() };
            sound.start();
            tapAt(event.clientX, event.clientY);
          }}
          onPointerMove={(event) => {
            const now = performance.now();
            if (!pointer.current.down || now - pointer.current.last < 140 || s.hero.target !== null) return;
            pointer.current.last = now;
            tapAt(event.clientX, event.clientY);
          }}
          onPointerUp={() => (pointer.current.down = false)}
          onPointerCancel={() => (pointer.current.down = false)}
        />

        {tip && tipId && !menu && (
          <aside className="tip field-tip">
            <p>
              <strong>{tip.title}</strong> {tip.text}
            </p>
            <button className="btn btn-small" onClick={() => onSeenTip(tipId)}>
              Got it
            </button>
          </aside>
        )}

        {!menu && (
          <div className="field-log" role="log" aria-live="polite" aria-label="Event log">
            {lines.map((entry) => (
              <p key={entry.id} className={`log-${entry.tone}`}>
                {entry.text}
              </p>
            ))}
          </div>
        )}

        {!menu && (standing || s.pendingBoons > 0) && (
          <div className="field-prompts">
            {s.pendingBoons > 0 && (
              <button className="btn btn-primary" data-coach-id="talent" onClick={() => (openTalents(s), redraw())}>
                Learn a talent
              </button>
            )}
            {standing && (
              <button className="btn btn-primary" data-coach-id="stairs" onClick={() => (descend(s), saveCrawl(s), redraw())}>
                Take the stairs down
              </button>
            )}
          </div>
        )}

        {menu && (
          <section key={menu.type} className={`panel stage stage-${menu.type} field-panel`} aria-label="Current situation">
            {tip && tipId && (
              <aside className="tip">
                <p>
                  <strong>{tip.title}</strong> {tip.text}
                </p>
                <button className="btn btn-small" onClick={() => onSeenTip(tipId)}>
                  Got it
                </button>
              </aside>
            )}
            <Stage
              game={shell(s)}
              dispatch={act}
              speed={1}
              learned={{ abilities: true, pace: true }}
              newBest={dead && records.lastWasBest === true}
              onToggleSpeed={() => {}}
              onResolve={() => {}}
              onNewRun={() => onNewRun()}
              onRetry={() => onNewRun(s.seed)}
            />
          </section>
        )}
      </div>

      <footer className="belt">
        <span className="coach-spot" data-coach-id="life">
          <Orb kind="life" label="Life" value={player.hp} max={stats.maxHp} urgent={hurtBadly} />
        </span>
        <div className="belt-mid">
          <div className="belt-xp">
            <span className="num">Level {player.level}</span>
            <Meter label="Experience" value={player.xp} max={xpToNext(player.level)} tone="xp" />
          </div>
          <nav className="belt-slots" aria-label="Potion, smite, pack and menu">
            <button
              className={`slot-btn ${hurtBadly && canDrink ? 'slot-urgent' : ''}`}
              data-coach-id="potion"
              disabled={!canDrink}
              onClick={() => (drinkPotion(s), redraw())}
              aria-label={`Drink a potion. ${player.potions} left.`}
            >
              <Sprite name="potion" />
              <span className="slot-count num">{player.potions}</span>
            </button>
            <button
              className={`slot-btn ${canSmite ? 'slot-ready' : ''}`}
              data-coach-id="smite"
              disabled={!canSmite}
              onClick={() => (smite(s), redraw())}
              aria-label={canSmite ? 'Smite: spend all your wrath on one great blow' : 'Smite. Not ready.'}
            >
              <Icon name="sword-clash" size="lg" />
              <span className="slot-label">Smite</span>
            </button>
            <button className="slot-btn" data-coach-id="pack" onClick={() => setSheet('pack')} aria-label={`Pack. ${player.bag.length} of ${BAG_SIZE}.`}>
              <Icon name="knapsack" size="lg" />
              <span className="slot-count num">{player.bag.length}</span>
              {upgrades > 0 && <span className="badge">{upgrades}</span>}
            </button>
            <button className="slot-btn slot-menu" onClick={() => setSheet('menu')}>
              Menu
            </button>
          </nav>
        </div>
        <Orb kind="wrath" label="Wrath" value={player.wrath} max={WRATH.max} urgent={canSmite} />
      </footer>

      <PackSheet open={sheet === 'pack'} onClose={() => setSheet(null)} player={player} inFight={false} dead={dead} dispatch={act} />

      <Sheet open={sheet === 'menu'} title="How to play" onClose={() => setSheet(null)}>
        <ol className="howto">
          <li>Tap the floor to walk there. Hold and drag to keep moving.</li>
          <li>Tap a monster to fight it. You keep striking until it dies or you walk away.</li>
          <li>A red ring under a monster means a heavy blow is coming. Step out from under it.</li>
          <li>Drink a potion when the red orb runs low. When the blue orb is full, Smite.</li>
          <li>Walk over loot to pick it up. Open your pack to wear it, or salvage it for gold and shards.</li>
          <li>Break open tombs. Pray at altars: each heals you once.</li>
          <li>Each level you gain teaches you a talent that lasts the whole run.</li>
          <li>Find the stairs to go deeper. The stair passes a sanctum: rest, and work at the anvil.</li>
          <li>Every fifth depth is held by its lord, and the stairs stay shut until it is dead.</li>
          <li>Death is final. The game saves as you go, so you can close it and come back.</li>
        </ol>
        <p className="note">Keyboard: arrows or WASD to walk, Q potion, Space smite, E stairs, T talent.</p>
        <p className="note">
          Dungeon seed <span className="num">{s.seed}</span> · deepest {records.bestDeck} · {records.runs} run
          {records.runs === 1 ? '' : 's'}
        </p>
        <p className="note">
          Art, sound and type <a href="./CREDITS.md">credits</a>.
        </p>
        <div className="actions actions-2">
          <button className="btn" onClick={toggleSound} aria-pressed={soundOn}>
            Sound: {soundOn ? 'on' : 'off'}
          </button>
          <button
            className="btn"
            onClick={() => {
              if (dead || window.confirm('Abandon this run? Your progress on it will be lost.')) {
                setSheet(null);
                onQuit();
              }
            }}
          >
            {dead ? 'Back to title' : 'Abandon run'}
          </button>
        </div>
        <div className="actions">
          <button
            className="btn btn-quiet"
            onClick={() => {
              onResetTips();
              setSheet(null);
            }}
          >
            Show the hints again
          </button>
        </div>
      </Sheet>
    </div>
  );
}

// ---------- Drawing ----------

function draw(ctx: CanvasRenderingContext2D, s: CrawlState, view: { w: number; h: number; tile: number }, now: number): void {
  const { w, h, tile } = view;
  const hero = s.hero;
  const region = regionOf(s.depth);
  const camX = lerp(hero.fx, hero.x, hero.t);
  const camY = lerp(hero.fy, hero.y, hero.t);
  const sx = (x: number) => Math.round((x - camX) * tile + w / 2 - tile / 2);
  const sy = (y: number) => Math.round((y - camY) * tile + h / 2 - tile / 2);

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);

  const floor = image(`floor_${region.id}`);
  const wall = image(`wall_${region.id}`);
  const spanX = Math.ceil(w / tile / 2) + 1;
  const spanY = Math.ceil(h / tile / 2) + 1;
  const x0 = Math.max(0, Math.floor(camX) - spanX);
  const x1 = Math.min(MAP_W - 1, Math.ceil(camX) + spanX);
  const y0 = Math.max(0, Math.floor(camY) - spanY);
  const y1 = Math.min(MAP_H - 1, Math.ceil(camY) + spanY);

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = tileIndex(x, y);
      if (!s.explored[i]) continue;
      const img = isFloor(s, x, y) ? floor : wall;
      if (img) ctx.drawImage(img, sx(x), sy(y), tile, tile);
      if (!s.visible[i]) {
        // Remembered, not seen: what the torch showed a while ago.
        ctx.fillStyle = 'rgb(0 0 0 / 0.68)';
        ctx.fillRect(sx(x), sy(y), tile, tile);
      }
    }
  }

  const sprite = (name: string, x: number, y: number, size = 1, alpha = 1) => {
    const img = image(name);
    if (!img) return;
    const px = tile * size;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, Math.round(sx(x) + (tile - px) / 2), Math.round(sy(y) + tile - px), px, px);
    ctx.globalAlpha = 1;
  };
  const seen = (x: number, y: number) => s.visible[tileIndex(x, y)] === 1;
  const known = (x: number, y: number) => s.explored[tileIndex(x, y)] === 1;

  if (!s.sealed && known(s.stairs % MAP_W, Math.floor(s.stairs / MAP_W))) {
    sprite('stairs', s.stairs % MAP_W, Math.floor(s.stairs / MAP_W), 1, seen(s.stairs % MAP_W, Math.floor(s.stairs / MAP_W)) ? 1 : 0.45);
  }

  // Where the hero is walking to.
  const end = hero.path.at(-1);
  if (end !== undefined) {
    const ex = sx(end % MAP_W) + tile / 2;
    const ey = sy(Math.floor(end / MAP_W)) + tile / 2;
    ctx.strokeStyle = 'rgb(240 213 144 / 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ex, ey - 6);
    ctx.lineTo(ex + 6, ey);
    ctx.lineTo(ex, ey + 6);
    ctx.lineTo(ex - 6, ey);
    ctx.closePath();
    ctx.stroke();
  }

  for (const drop of s.drops) {
    if (!known(drop.x, drop.y)) continue;
    const colour = drop.item ? (RARITY_COLOUR[drop.item.rarity] ?? '#fff') : '#e0463a';
    const cx = sx(drop.x) + tile / 2;
    const cy = sy(drop.y) + tile * 0.72;
    const pulse = 0.75 + 0.25 * Math.sin(now / 260 + drop.id);
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, tile * 0.55);
    glow.addColorStop(0, colour);
    glow.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.45 * pulse;
    ctx.fillStyle = glow;
    ctx.fillRect(cx - tile, cy - tile, tile * 2, tile * 2);
    if (drop.item && drop.item.rarity !== 'common' && seen(drop.x, drop.y)) {
      const beam = ctx.createLinearGradient(0, cy, 0, cy - tile * 2.4);
      beam.addColorStop(0, colour);
      beam.addColorStop(1, 'transparent');
      ctx.globalAlpha = 0.5 * pulse;
      ctx.fillStyle = beam;
      ctx.fillRect(cx - 2, cy - tile * 2.4, 4, tile * 2.4);
    }
    ctx.globalAlpha = 1;
    sprite(drop.item ? drop.item.icon : 'potion', drop.x, drop.y - 0.1, 0.72);
  }

  // Everything that stands up is drawn back to front.
  type Standing = { y: number; paint: () => void };
  const standing: Standing[] = [];
  for (const fixture of s.fixtures) {
    if (!known(fixture.x, fixture.y)) continue;
    standing.push({
      y: fixture.y,
      paint: () => sprite(fixture.sprite, fixture.x, fixture.y, 1.08, fixture.used ? 0.4 : seen(fixture.x, fixture.y) ? 1 : 0.5),
    });
  }
  for (const mob of s.mobs) {
    if (!seen(mob.x, mob.y)) continue;
    const mx = lerp(mob.fx, mob.x, mob.t);
    const my = lerp(mob.fy, mob.y, mob.t);
    standing.push({
      y: my,
      paint: () => {
        const cx = sx(mx) + tile / 2;
        const cy = sy(my) + tile * 0.86;
        const size = mob.kind === 'boss' ? 1.9 : mob.kind === 'elite' ? 1.3 : 1.1;
        if (mob.windup > 0) {
          // A heavy blow is coming down on this ring.
          const grow = 1 - mob.windup / 850;
          ctx.strokeStyle = `rgb(255 70 40 / ${0.5 + 0.5 * Math.sin(now / 60)})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(cx, cy, tile * (0.5 + grow * 1.0), tile * (0.28 + grow * 0.55), 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (mob.id === hero.target) {
          ctx.strokeStyle = 'rgb(240 213 144 / 0.8)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(cx, cy, tile * 0.42 * size, tile * 0.2 * size, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (mob.kind !== 'normal') {
          const aura = ctx.createRadialGradient(cx, cy - tile * 0.4, 0, cx, cy - tile * 0.4, tile * size * 0.7);
          aura.addColorStop(0, mob.kind === 'boss' ? 'rgb(224 70 58 / 0.4)' : 'rgb(90 125 255 / 0.4)');
          aura.addColorStop(1, 'transparent');
          ctx.fillStyle = aura;
          ctx.fillRect(cx - tile * size, cy - tile * size * 1.2, tile * size * 2, tile * size * 1.6);
        }
        const lift = mob.windup > 0 ? -tile * 0.12 * Math.abs(Math.sin(now / 90)) : 0;
        sprite(mob.icon, mx, my + lift / tile, size);
        if (mob.hurt > 0) {
          ctx.globalCompositeOperation = 'lighter';
          sprite(mob.icon, mx, my + lift / tile, size, 0.7);
          ctx.globalCompositeOperation = 'source-over';
        }
        if (mob.hp < mob.maxHp || mob.kind !== 'normal') {
          const bw = tile * 0.8 * (mob.kind === 'boss' ? 1.6 : 1);
          const bx = cx - bw / 2;
          const by = sy(my) + tile - tile * size - 7;
          ctx.fillStyle = 'rgb(0 0 0 / 0.75)';
          ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
          ctx.fillStyle = mob.kind === 'boss' ? '#e0463a' : mob.kind === 'elite' ? '#7f9bff' : '#b01212';
          ctx.fillRect(bx, by, (bw * mob.hp) / mob.maxHp, 4);
        }
        if (mob.windup > 0) {
          ctx.font = `700 ${Math.round(tile * 0.6)}px Cinzel, serif`;
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ff5a3c';
          ctx.fillText('!', cx, sy(my) + tile - tile * size - 12);
        }
      },
    });
  }
  standing.push({
    y: camY + 0.01,
    paint: () => {
      const img = image('hero');
      if (!img) return;
      const size = tile * 1.15;
      const lunge = hero.swing > 0 ? hero.face * tile * 0.16 : 0;
      const x = sx(camX) + tile / 2 + lunge;
      const y = sy(camY) + tile - size + (hero.hurt > 0 ? 2 : 0);
      ctx.save();
      ctx.translate(x, y);
      // The sprite faces left as drawn.
      ctx.scale(hero.face === 1 ? -1 : 1, 1);
      ctx.drawImage(img, -size / 2, 0, size, size);
      if (hero.hurt > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.5;
        ctx.drawImage(img, -size / 2, 0, size, size);
      }
      ctx.restore();
    },
  });
  standing.sort((a, b) => a.y - b.y);
  for (const thing of standing) thing.paint();

  // Torchlight: a pool round the hero that breathes, and the dark beyond it.
  const hx = sx(camX) + tile / 2;
  const hy = sy(camY) + tile / 2;
  const flicker = 1 + 0.025 * Math.sin(now / 130) + 0.02 * Math.sin(now / 47);
  const reach = tile * (SIGHT + 0.3) * flicker;
  const warm = ctx.createRadialGradient(hx, hy, 0, hx, hy, reach * 0.6);
  warm.addColorStop(0, 'rgb(255 170 80 / 0.16)');
  warm.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  const dark = ctx.createRadialGradient(hx, hy, tile * 1.2, hx, hy, reach);
  dark.addColorStop(0, 'transparent');
  dark.addColorStop(0.6, 'rgb(0 0 0 / 0.42)');
  dark.addColorStop(1, 'rgb(0 0 0 / 0.96)');
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, w, h);
  if (region.id === 'hell') {
    const ember = ctx.createLinearGradient(0, h, 0, h * 0.35);
    ember.addColorStop(0, 'rgb(200 40 10 / 0.26)');
    ember.addColorStop(1, 'transparent');
    ctx.fillStyle = ember;
    ctx.fillRect(0, 0, w, h);
  }

  // Numbers that rise off whoever was struck. Drawn over the dark so they are never lost in it.
  ctx.textAlign = 'center';
  for (const floater of s.floaters) {
    const life = floater.age / 900;
    const big = floater.tone === 'crit';
    ctx.font = `700 ${Math.round(tile * (big ? 0.5 : 0.36))}px Cinzel, serif`;
    ctx.globalAlpha = Math.max(0, 1 - life * life);
    const fx = sx(floater.x) + tile / 2;
    const fy = sy(floater.y) - tile * 0.25 - life * tile * 0.9;
    ctx.fillStyle = '#000';
    ctx.fillText(floater.text, fx + 1, fy + 2);
    ctx.fillStyle = FLOAT_COLOUR[floater.tone];
    ctx.fillText(floater.text, fx, fy);
  }
  ctx.globalAlpha = 1;
}
