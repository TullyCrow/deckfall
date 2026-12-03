/**
 * The walking game: a level you cross on foot, in real time, by torchlight.
 *
 * Everything here is plain data and plain functions. `step` moves the world on by a slice of
 * time; the commands (`tapTile`, `drinkPotion`, `smite`, `descend`, ...) are what the player
 * does. Nothing touches the screen, so the whole game can be played by a test.
 *
 * The hero, the gear, the talents and the sanctum are the same ones the door-by-door game uses:
 * when a menu is open (a talent to choose, the sanctum, death) the state is handed to that
 * game's `reduce` and the result copied back. See `menuAction`.
 */
import {
  ARCHETYPES,
  BAG_SIZE,
  BASE_STATS,
  BOONS,
  KIND_SCALE,
  LEVEL_UP_HEAL,
  POTION_HEAL,
  SANCTUM_LINES,
  SHRINE_REST_HEAL,
  START_POTIONS,
  TELL_LINES,
  TELLS,
  WRATH,
  AMBUSH,
  regionOf,
} from '../engine/data';
import { isBossFloor, makeEnemy, newGame, playerStats, reduce, xpToNext } from '../engine/engine';
import { itemName, makeItem } from '../engine/items';
import { createRng, hashSeed, type Rng } from '../engine/rng';
import type { Action, Cue, EnemyKind, GameState, Item, LogEntry, LogTone, Phase, Player, Tally } from '../engine/types';

export const CRAWL_VERSION = 1;
export const MAP_W = 40;
export const MAP_H = 40;
/** How far the torch reaches, in tiles. */
export const SIGHT = 7;

/**
 * The door-by-door game sends monsters one at a time. Here they come in packs, and there are
 * four times as many to a depth, so each is a little weaker and pays a little less.
 */
export const TUNING = {
  mobHp: 0.75,
  mobAtk: 0.6,
  /** Milliseconds between a monster's blows at speed 90. */
  mobSwing: 1350,
  xp: 0.36,
  gold: 0.4,
  shardChance: 0.4,
  dropChance: 0.16,
  potionChance: 0.07,
  /** A heavy blow takes this long to land. Long enough to step out from under it. */
  windupMs: 850,
  windupChance: 0.22,
} as const;

const WALL = 0;
const FLOOR = 1;

export interface Mob {
  id: number;
  name: string;
  icon: string;
  kind: EnemyKind;
  level: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  spd: number;
  /** Whether it can wind up for a heavy blow. */
  heavy: boolean;
  /** The tile it occupies (or is walking into), the tile it came from, and how far along it is, 0 to 1. */
  x: number;
  y: number;
  fx: number;
  fy: number;
  t: number;
  awake: boolean;
  /** Milliseconds until it may strike again. */
  cd: number;
  /** Milliseconds left of a wind-up, or 0. */
  windup: number;
  /** Milliseconds left of the flash it shows when struck. */
  hurt: number;
}

export interface Drop {
  id: number;
  x: number;
  y: number;
  item?: Item;
  potion?: boolean;
}

/** Something that stands on a tile and cannot be walked through. */
export interface Fixture {
  kind: 'chest' | 'shrine' | 'prop';
  x: number;
  y: number;
  sprite: string;
  used: boolean;
}

export interface Floater {
  x: number;
  y: number;
  text: string;
  tone: 'hit' | 'crit' | 'hurt' | 'heal' | 'miss';
  age: number;
}

export interface Hero {
  x: number;
  y: number;
  fx: number;
  fy: number;
  t: number;
  cd: number;
  /** Tile indexes still to walk, nearest first. */
  path: number[];
  /** Id of the monster being fought. */
  target: number | null;
  /** Index of a chest or shrine the hero is walking to. */
  goal: number | null;
  face: 1 | -1;
  /** Milliseconds left of the swing shown when the hero strikes. */
  swing: number;
  hurt: number;
}

type Menu = Extract<Phase, { type: 'boon' | 'sanctum' | 'dead' }>;

export interface CrawlState {
  version: number;
  seed: string;
  depth: number;
  /** State of the generator used for blows and drops. Levels are built from their own. */
  rng: number;
  nextId: number;
  logSeq: number;
  tiles: number[];
  explored: number[];
  visible: number[];
  /** Steps from the hero to each tile, for the monsters. -1 where they cannot reach or it is too far. */
  dist: number[];
  /** Tile index of the stairs down. */
  stairs: number;
  /** A lord's depth: the stairs do not open until it is dead. */
  sealed: boolean;
  mobs: Mob[];
  drops: Drop[];
  fixtures: Fixture[];
  /** 1 where a fixture stands, so the pathfinding need not search the list. Rebuilt by `block`. */
  blocked: number[];
  hero: Hero;
  player: Player;
  pendingBoons: number;
  /** A screen that stops the world: a talent to choose, the sanctum, or death. */
  menu: Menu | null;
  log: LogEntry[];
  tally: Tally;
  floaters: Floater[];
  /** Milliseconds played. */
  time: number;
}

const idx = (x: number, y: number) => y * MAP_W + x;
const xOf = (i: number) => i % MAP_W;
const yOf = (i: number) => Math.floor(i / MAP_W);
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
const cheb = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));

/** The eight neighbours, the four straight ones first so paths prefer them. */
const DIRS: readonly (readonly [number, number])[] = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** What stands at the back of a room in each region. */
const PROPS: Record<string, readonly string[]> = {
  cathedral: ['column', 'column_broken', 'grave_sword', 'statue_angel'],
  catacombs: ['gravestone', 'skull_pike', 'statue_wraith', 'column_broken'],
  caves: ['dead_tree', 'column_broken', 'skull_pike'],
  hell: ['statue_devil', 'statue_bust', 'skull_pike', 'statue_evil'],
};

// ---------- Starting, and building a level ----------

export function newCrawl(seed: string): CrawlState {
  const state: CrawlState = {
    version: CRAWL_VERSION,
    seed,
    depth: 1,
    rng: hashSeed(`${seed}|blows`),
    nextId: 1,
    logSeq: 0,
    tiles: [],
    explored: [],
    visible: [],
    dist: [],
    stairs: -1,
    sealed: false,
    mobs: [],
    drops: [],
    fixtures: [],
    blocked: [],
    hero: { x: 0, y: 0, fx: 0, fy: 0, t: 1, cd: 0, path: [], target: null, goal: null, face: 1, swing: 0, hurt: 0 },
    player: {
      level: 1,
      xp: 0,
      hp: BASE_STATS.maxHp,
      base: { ...BASE_STATS },
      equipment: { weapon: null, armour: null, trinket: null },
      bag: [],
      gold: 0,
      potions: START_POTIONS,
      shards: 0,
      wrath: 0,
    },
    pendingBoons: 0,
    menu: null,
    log: [],
    tally: { kills: 0, gold: 0, damage: 0, turns: 0 },
    floaters: [],
    time: 0,
  };
  buildLevel(state);
  say(state, 'The cathedral doors close behind you. Your torch finds the nave. Nothing answers.', 'info');
  return state;
}

interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Lays out the current depth. The same seed and depth always give the same level. */
export function buildLevel(s: CrawlState): void {
  const rng = createRng(hashSeed(`${s.seed}|level|${s.depth}`));
  const tiles: number[] = new Array(MAP_W * MAP_H).fill(WALL);
  const rooms: Room[] = [];
  const want = 7 + Math.min(4, Math.floor(s.depth / 3));
  for (let attempt = 0; attempt < 200 && rooms.length < want; attempt++) {
    const w = rng.int(5, 9);
    const h = rng.int(5, 8);
    const x = rng.int(2, MAP_W - w - 2);
    const y = rng.int(2, MAP_H - h - 2);
    if (rooms.some((r) => x < r.x + r.w + 2 && r.x < x + w + 2 && y < r.y + r.h + 2 && r.y < y + h + 2)) continue;
    rooms.push({ x, y, w, h });
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) tiles[idx(xx, yy)] = FLOOR;
  }
  const centre = (r: Room) => [r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2)] as const;
  const carve = (a: Room, b: Room) => {
    const [ax, ay] = centre(a);
    const [bx, by] = centre(b);
    const bendFirst = rng.chance(0.5);
    const hx = (y: number) => {
      for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) tiles[idx(x, y)] = FLOOR;
    };
    const vy = (x: number) => {
      for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) tiles[idx(x, y)] = FLOOR;
    };
    if (bendFirst) {
      hx(ay);
      vy(bx);
    } else {
      vy(ax);
      hx(by);
    }
  };
  // Each room is joined to the nearest one already joined, so corridors stay short; two more make loops.
  const joined: Room[] = [rooms[0] as Room];
  for (const room of rooms.slice(1)) {
    const [cx, cy] = centre(room);
    const nearest = joined.reduce((best, r) => {
      const [bx, by] = centre(best);
      const [rx, ry] = centre(r);
      return Math.abs(rx - cx) + Math.abs(ry - cy) < Math.abs(bx - cx) + Math.abs(by - cy) ? r : best;
    });
    carve(room, nearest);
    joined.push(room);
  }
  for (let extra = 0; extra < 2 && rooms.length > 3; extra++) carve(rng.pick(rooms), rng.pick(rooms));

  s.tiles = tiles;
  s.explored = new Array(MAP_W * MAP_H).fill(0);
  s.visible = new Array(MAP_W * MAP_H).fill(0);
  s.mobs = [];
  s.drops = [];
  s.fixtures = [];
  s.blocked = new Array(MAP_W * MAP_H).fill(0);
  s.floaters = [];

  const start = rooms[0] as Room;
  const [hx, hy] = centre(start);
  s.hero = { ...s.hero, x: hx, y: hy, fx: hx, fy: hy, t: 1, path: [], target: null, goal: null, cd: 0, swing: 0, hurt: 0 };

  // The stairs are in the room furthest, on foot, from where the hero comes in.
  const walk = flood(s, idx(hx, hy), 9999, false);
  const last = rooms.slice(1).reduce((best, r) => ((walk[idx(...centre(r))] ?? 0) > (walk[idx(...centre(best))] ?? 0) ? r : best), rooms[1] as Room);
  s.stairs = idx(...centre(last));
  s.sealed = isBossFloor(s.depth);

  const region = regionOf(s.depth);
  const props = PROPS[region.id] ?? [];
  const taken = new Set<number>([idx(hx, hy), s.stairs]);
  const freeIn = (room: Room): [number, number] | null => {
    for (let attempt = 0; attempt < 30; attempt++) {
      const x = rng.int(room.x, room.x + room.w - 1);
      const y = rng.int(room.y, room.y + room.h - 1);
      if (!taken.has(idx(x, y))) {
        taken.add(idx(x, y));
        return [x, y];
      }
    }
    return null;
  };

  // Nothing may be set down where it would wall part of the level off: a corridor to somewhere
  // else can run through any tile of a room. Each piece is tried, and taken back if it cuts anything off.
  const floorCount = tiles.reduce((sum, tile) => sum + tile, 0);
  const setDown = (fixture: Fixture): boolean => {
    if (taken.has(idx(fixture.x, fixture.y))) return false;
    s.fixtures.push(fixture);
    s.blocked[idx(fixture.x, fixture.y)] = 1;
    const reached = flood(s, idx(hx, hy), 9999, false).reduce((sum, d) => sum + (d >= 0 ? 1 : 0), 0);
    if (reached === floorCount - s.fixtures.length) {
      taken.add(idx(fixture.x, fixture.y));
      return true;
    }
    s.fixtures.pop();
    s.blocked[idx(fixture.x, fixture.y)] = 0;
    return false;
  };

  // Furniture goes one step in from a room's corners.
  for (const room of rooms) {
    if (room.w < 7 || room.h < 6) continue;
    const corners: [number, number][] = [
      [room.x + 1, room.y + 1], [room.x + room.w - 2, room.y + 1],
      [room.x + 1, room.y + room.h - 2], [room.x + room.w - 2, room.y + room.h - 2],
    ];
    const sprite = rng.pick(props);
    for (const [x, y] of corners) {
      if (rng.chance(0.75)) setDown({ kind: 'prop', x, y, sprite, used: false });
    }
  }

  // A tomb or two to break open, and sometimes an altar that still answers.
  const others = rooms.filter((r) => r !== start);
  const lootRooms = [...others].sort(() => rng.next() - 0.5);
  const chests = rng.int(1, 2) + (s.depth % 3 === 0 ? 1 : 0);
  for (const room of lootRooms.slice(0, chests)) {
    // Against the back wall, in whichever corner is free.
    const chest = (x: number): Fixture => ({ kind: 'chest', x, y: room.y, sprite: 'sarcophagus', used: false });
    if (!setDown(chest(room.x))) setDown(chest(room.x + room.w - 1));
  }
  const shrineRoom = lootRooms[chests];
  if (shrineRoom && rng.chance(0.7)) {
    const sprite = s.depth >= 5 ? 'fountain_blood' : 'altar';
    const shrine = (x: number): Fixture => ({ kind: 'shrine', x, y: shrineRoom.y, sprite, used: false });
    if (!setDown(shrine(shrineRoom.x + shrineRoom.w - 1))) setDown(shrine(shrineRoom.x));
  }

  // Monsters: a few to a room, more in the bigger ones, none where the hero walks in.
  const place = (room: Room, kind: EnemyKind, at?: readonly [number, number]) => {
    const spot = at ?? freeIn(room);
    if (!spot) return;
    s.mobs.push(spawn(s, rng, kind, spot[0], spot[1]));
  };
  for (const room of others) {
    const size = Math.min(4, 1 + Math.floor((room.w * room.h) / 22));
    const count = rng.int(1, size) + (s.depth >= 8 ? 1 : 0);
    for (let n = 0; n < count; n++) place(room, 'normal');
  }
  if (s.depth >= 2) {
    const champions = s.depth >= 6 ? 2 : 1;
    for (const room of [...others].sort(() => rng.next() - 0.5).slice(0, champions)) place(room, 'elite');
  }
  if (s.sealed) {
    const [lx, ly] = centre(last);
    place(last, 'boss', [lx, ly]);
  }

  refresh(s);
}

function spawn(s: CrawlState, rng: Rng, kind: EnemyKind, x: number, y: number, override?: { name: string; icon: string }): Mob {
  const enemy = makeEnemy(rng, s.depth, kind, override);
  const maxHp = Math.max(4, Math.round(enemy.maxHp * TUNING.mobHp));
  return {
    id: s.nextId++,
    name: enemy.name,
    icon: enemy.icon,
    kind,
    level: enemy.level,
    hp: maxHp,
    maxHp,
    atk: Math.max(1, Math.round(enemy.atk * TUNING.mobAtk)),
    def: enemy.def,
    spd: enemy.spd,
    heavy: enemy.tells.length > 0,
    x,
    y,
    fx: x,
    fy: y,
    t: 1,
    awake: false,
    cd: 400,
    windup: 0,
    hurt: 0,
  };
}

// ---------- Looking and finding the way ----------

function fixtureAt(s: CrawlState, x: number, y: number): Fixture | undefined {
  return s.blocked[idx(x, y)] ? s.fixtures.find((f) => f.x === x && f.y === y) : undefined;
}

function block(s: CrawlState): void {
  s.blocked = new Array(MAP_W * MAP_H).fill(0);
  for (const f of s.fixtures) s.blocked[idx(f.x, f.y)] = 1;
}

export function mobAt(s: CrawlState, x: number, y: number): Mob | undefined {
  return s.mobs.find((m) => m.x === x && m.y === y);
}

/** Floor with nothing standing on it. Monsters and the hero do not count: they move. */
function open(s: CrawlState, x: number, y: number): boolean {
  return inside(x, y) && s.tiles[idx(x, y)] === FLOOR && !s.blocked[idx(x, y)];
}

/** A diagonal step is allowed only if neither corner it cuts is solid. */
function canStep(s: CrawlState, x: number, y: number, dx: number, dy: number): boolean {
  if (!open(s, x + dx, y + dy)) return false;
  return dx === 0 || dy === 0 || (open(s, x + dx, y) && open(s, x, y + dy));
}

/**
 * Steps from `from` to every tile within `limit`, -1 elsewhere. With `known`, only tiles the
 * hero has seen are walked, so a tap cannot find a way through rooms not yet discovered.
 */
function flood(s: CrawlState, from: number, limit: number, known: boolean): number[] {
  const dist: number[] = new Array(MAP_W * MAP_H).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head] as number;
    const d = dist[here] as number;
    if (d >= limit) continue;
    const x = xOf(here);
    const y = yOf(here);
    for (const [dx, dy] of DIRS) {
      const next = idx(x + dx, y + dy);
      if (!inside(x + dx, y + dy) || dist[next] !== -1) continue;
      if (known && !s.explored[next]) continue;
      if (!canStep(s, x, y, dx, dy)) continue;
      dist[next] = d + 1;
      queue.push(next);
    }
  }
  return dist;
}

/** The tiles to walk from the hero to `goal`, or to beside it if it cannot be stood on. */
function pathTo(s: CrawlState, goal: number): number[] {
  const hero = s.hero;
  const from = idx(hero.x, hero.y);
  if (goal === from) return [];
  // Flood out from the goal, then walk downhill from the hero.
  const gx = xOf(goal);
  const gy = yOf(goal);
  const solid = !open(s, gx, gy);
  let dist: number[];
  if (solid) {
    // Stand next to it: seed the flood from every open tile beside it.
    dist = new Array(MAP_W * MAP_H).fill(-1);
    const seeds: number[] = [];
    for (const [dx, dy] of DIRS) if (open(s, gx + dx, gy + dy) && s.explored[idx(gx + dx, gy + dy)]) seeds.push(idx(gx + dx, gy + dy));
    if (seeds.length === 0) return [];
    const queue = [...seeds];
    for (const seed of seeds) dist[seed] = 0;
    for (let head = 0; head < queue.length; head++) {
      const here = queue[head] as number;
      const x = xOf(here);
      const y = yOf(here);
      for (const [dx, dy] of DIRS) {
        const next = idx(x + dx, y + dy);
        if (!inside(x + dx, y + dy) || dist[next] !== -1 || !s.explored[next] || !canStep(s, x, y, dx, dy)) continue;
        dist[next] = (dist[here] as number) + 1;
        queue.push(next);
      }
    }
  } else {
    if (!s.explored[goal]) return [];
    dist = flood(s, goal, 9999, true);
  }
  if ((dist[from] ?? -1) < 0) return [];
  const path: number[] = [];
  let here = from;
  while ((dist[here] as number) > 0) {
    const x = xOf(here);
    const y = yOf(here);
    let best = -1;
    for (const [dx, dy] of DIRS) {
      const next = idx(x + dx, y + dy);
      if (!inside(x + dx, y + dy) || (dist[next] ?? -1) < 0 || !canStep(s, x, y, dx, dy)) continue;
      if (best === -1 || (dist[next] as number) < (dist[best] as number)) best = next;
    }
    if (best === -1 || (dist[best] as number) >= (dist[here] as number)) break;
    path.push(best);
    here = best;
  }
  return path;
}

/** What the torch shows from where the hero stands. Walls stop it; the wall itself is seen. */
function look(s: CrawlState): void {
  const { x: hx, y: hy } = s.hero;
  s.visible.fill(0);
  const see = (i: number) => {
    s.visible[i] = 1;
    s.explored[i] = 1;
  };
  see(idx(hx, hy));
  const cast = (tx: number, ty: number) => {
    let x = hx;
    let y = hy;
    const dx = Math.abs(tx - x);
    const dy = Math.abs(ty - y);
    const sx = x < tx ? 1 : -1;
    const sy = y < ty ? 1 : -1;
    let err = dx - dy;
    while (x !== tx || y !== ty) {
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x += sx;
      }
      if (e2 < dx) {
        err += dx;
        y += sy;
      }
      if (!inside(x, y) || (x - hx) ** 2 + (y - hy) ** 2 > (SIGHT + 0.5) ** 2) return;
      see(idx(x, y));
      if (s.tiles[idx(x, y)] === WALL) return;
    }
  };
  for (let d = -SIGHT; d <= SIGHT; d++) {
    cast(hx + d, hy - SIGHT);
    cast(hx + d, hy + SIGHT);
    cast(hx - SIGHT, hy + d);
    cast(hx + SIGHT, hy + d);
  }
  // A ray can slip past the inside of a corner. Any wall touching a lit floor tile is lit too.
  for (let y = hy - SIGHT; y <= hy + SIGHT; y++) {
    for (let x = hx - SIGHT; x <= hx + SIGHT; x++) {
      if (!inside(x, y) || s.tiles[idx(x, y)] !== WALL || s.visible[idx(x, y)]) continue;
      for (const [dx, dy] of DIRS) {
        const n = idx(x + dx, y + dy);
        if (inside(x + dx, y + dy) && s.tiles[n] === FLOOR && s.visible[n]) {
          see(idx(x, y));
          break;
        }
      }
    }
  }
}

/** Recomputes what depends on where the hero stands. Call after loading a saved game. */
export function refresh(s: CrawlState): void {
  look(s);
  s.dist = flood(s, idx(s.hero.x, s.hero.y), 18, false);
  for (const mob of s.mobs) if (!mob.awake && s.visible[idx(mob.x, mob.y)]) wake(s, mob);
}

function wake(s: CrawlState, mob: Mob): void {
  mob.awake = true;
  if (mob.kind === 'boss') say(s, `${mob.name} has been waiting for you.`, 'bad', 'door');
  else if (mob.kind === 'elite') say(s, `${article(mob.name)} ${mob.name} turns to face you.`, 'bad', 'door');
}

// ---------- What the player does ----------

/** A tap on a tile: fight what stands there, use what is there, or walk to it. */
export function tapTile(s: CrawlState, x: number, y: number): void {
  if (s.menu || !inside(x, y)) return;
  const hero = s.hero;
  const here = idx(x, y);
  const mob = s.visible[here] ? mobAt(s, x, y) : undefined;
  if (mob) {
    hero.target = mob.id;
    hero.goal = null;
    hero.path = [];
    return;
  }
  hero.target = null;
  const fixture = fixtureAt(s, x, y);
  if (fixture && s.explored[here] && fixture.kind !== 'prop' && !fixture.used) {
    hero.goal = s.fixtures.indexOf(fixture);
    hero.path = pathTo(s, here);
    if (cheb(hero.x, hero.y, x, y) <= 1) use(s, fixture);
    return;
  }
  hero.goal = null;
  if (!s.explored[here]) return;
  hero.path = pathTo(s, here);
}

/** One step with the keyboard. */
export function nudge(s: CrawlState, dx: number, dy: number): void {
  if (s.menu) return;
  const hero = s.hero;
  if (hero.t < 1) return;
  const mob = mobAt(s, hero.x + dx, hero.y + dy);
  if (mob) {
    hero.target = mob.id;
    return;
  }
  hero.target = null;
  hero.goal = null;
  hero.path = canStep(s, hero.x, hero.y, dx, dy) ? [idx(hero.x + dx, hero.y + dy)] : [];
}

export function drinkPotion(s: CrawlState): boolean {
  const player = s.player;
  const { maxHp } = playerStats(player);
  if (s.menu?.type === 'dead' || player.potions <= 0 || player.hp >= maxHp) return false;
  const before = player.hp;
  player.potions--;
  player.hp = Math.min(maxHp, player.hp + Math.round(maxHp * POTION_HEAL));
  float(s, s.hero.x, s.hero.y, `+${player.hp - before}`, 'heal');
  say(s, `You drink. +${player.hp - before} life. The taste is copper.`, 'good', 'potion');
  return true;
}

/** Spends a full orb of wrath on the monster being fought, or the nearest one in reach. */
export function smite(s: CrawlState): boolean {
  if (s.menu || s.player.wrath < WRATH.max) return false;
  const hero = s.hero;
  const inReach = s.mobs.filter((m) => cheb(m.x, m.y, hero.x, hero.y) <= 1);
  const mob = inReach.find((m) => m.id === hero.target) ?? inReach[0];
  if (!mob) return false;
  const rng = createRng(s.rng);
  const stats = playerStats(s.player);
  s.player.wrath = 0;
  const { damage } = strike(rng, stats.atk * WRATH.smite, 0, 100, mob.def);
  hero.swing = 220;
  hero.face = mob.x < hero.x ? -1 : 1;
  hurtMob(s, mob, damage, true, rng);
  say(s, `You smite the ${bare(mob.name)} for ${damage}.`, 'hit', 'smite');
  s.rng = rng.state;
  return true;
}

export function onStairs(s: CrawlState): boolean {
  return !s.sealed && s.hero.t >= 1 && idx(s.hero.x, s.hero.y) === s.stairs;
}

/** Down the stairs. The stair passes a sanctum before it reaches the next depth. */
export function descend(s: CrawlState): boolean {
  if (s.menu || !onStairs(s)) return false;
  s.depth++;
  say(s, `You take the stair down toward depth ${s.depth}.`, 'info');
  say(s, SANCTUM_LINES[Math.min(SANCTUM_LINES.length - 1, Math.floor((s.depth - 2) / 2))] as string, 'info', 'door');
  buildLevel(s);
  s.menu = { type: 'sanctum', rested: false };
  return true;
}

/** Opens the talent choice the hero is owed. The world waits while it is open. */
export function openTalents(s: CrawlState): boolean {
  if (s.menu || s.pendingBoons <= 0) return false;
  const rng = createRng(s.rng);
  const pool = BOONS.map((b) => b.id);
  const choices: string[] = [];
  while (choices.length < 3) choices.push(...pool.splice(rng.int(0, pool.length - 1), 1));
  s.rng = rng.state;
  s.menu = { type: 'boon', choices };
  return true;
}

/** The hero and their gear, dressed as a state of the door-by-door game so its screens and rules can be used. */
export function shell(s: CrawlState): GameState {
  const base = newGame(s.seed);
  return {
    ...base,
    rng: s.rng,
    nextId: s.nextId,
    logSeq: s.logSeq,
    floor: s.depth,
    room: 0,
    sanctumPending: false,
    pendingBoons: s.pendingBoons,
    player: s.player,
    phase: s.menu ?? { type: 'doors', doors: [] },
    log: [],
    tally: s.tally,
  };
}

/**
 * Anything done on a menu or in the pack (choose a talent, rest, work the anvil, equip, salvage)
 * is carried out by the door-by-door game's rules, and the result copied back.
 */
export function menuAction(s: CrawlState, action: Action): boolean {
  const before = shell(s);
  const after = reduce(before, action);
  if (after === before) return false;
  s.player = after.player;
  s.pendingBoons = after.pendingBoons;
  s.rng = after.rng;
  s.nextId = after.nextId;
  s.logSeq = after.logSeq;
  s.tally = after.tally;
  // Only lines about what was done; the other game's talk of doors does not belong here.
  s.log.push(...after.log.filter((entry) => entry.tone !== 'eerie'));
  if (s.menu) {
    const phase = after.phase;
    s.menu = phase.type === 'boon' || phase.type === 'sanctum' || phase.type === 'dead' ? phase : null;
  }
  trimLog(s);
  return true;
}

// ---------- Time ----------

/** Moves the world on by `dt` milliseconds. Nothing happens while a menu is open. */
export function step(s: CrawlState, dt: number): void {
  if (s.menu) return;
  s.time += dt;
  const rng = createRng(s.rng);
  for (const floater of s.floaters) floater.age += dt;
  s.floaters = s.floaters.filter((f) => f.age < 900);

  stepHero(s, dt, rng);
  if (!s.menu) for (const mob of [...s.mobs]) stepMob(s, mob, dt, rng);
  s.rng = rng.state;
}

function stepHero(s: CrawlState, dt: number, rng: Rng): void {
  const hero = s.hero;
  const stats = playerStats(s.player);
  hero.cd = Math.max(0, hero.cd - dt);
  hero.swing = Math.max(0, hero.swing - dt);
  hero.hurt = Math.max(0, hero.hurt - dt);

  if (hero.t < 1) {
    hero.t = Math.min(1, hero.t + dt / clamp(17000 / stats.spd, 105, 230));
    if (hero.t < 1) return;
    arrive(s);
  }

  const target = hero.target === null ? undefined : s.mobs.find((m) => m.id === hero.target);
  if (hero.target !== null && !target) hero.target = null;

  if (target) {
    if (cheb(target.x, target.y, hero.x, hero.y) <= 1) {
      hero.path = [];
      hero.face = target.x < hero.x ? -1 : target.x > hero.x ? 1 : hero.face;
      if (hero.cd > 0) return;
      hero.cd = 60000 / stats.spd;
      hero.swing = 160;
      s.tally.turns++;
      const { damage, isCrit } = strike(rng, stats.atk, stats.crit, stats.critDmg, target.def);
      s.player.wrath = Math.min(WRATH.max, s.player.wrath + WRATH.perHit);
      if (stats.leech > 0 && s.player.hp < stats.maxHp) {
        s.player.hp += Math.min(stats.maxHp - s.player.hp, Math.max(1, Math.round((damage * stats.leech) / 100)));
      }
      if (isCrit) say(s, `Critical hit! ${damage} damage.`, 'hit', 'crit');
      else quiet(s, 'hit');
      hurtMob(s, target, damage, isCrit, rng);
      return;
    }
    // Not in reach yet: walk to it, wherever it has got to.
    hero.path = pathTo(s, idx(target.x, target.y));
    if (hero.path.length === 0) hero.target = null;
  }

  const next = hero.path[0];
  if (next === undefined) return;
  const nx = xOf(next);
  const ny = yOf(next);
  const blocker = mobAt(s, nx, ny);
  if (blocker) {
    // Something is standing in the way. Fight it.
    hero.target = blocker.id;
    hero.path = [];
    return;
  }
  if (!canStep(s, hero.x, hero.y, nx - hero.x, ny - hero.y)) {
    hero.path = [];
    return;
  }
  hero.path.shift();
  hero.fx = hero.x;
  hero.fy = hero.y;
  if (nx !== hero.x) hero.face = nx < hero.x ? -1 : 1;
  hero.x = nx;
  hero.y = ny;
  hero.t = 0;
}

/** The hero has finished a step: see what the torch shows now, and pick up what is underfoot. */
function arrive(s: CrawlState): void {
  const hero = s.hero;
  refresh(s);
  const player = s.player;
  for (const drop of s.drops.filter((d) => d.x === hero.x && d.y === hero.y)) {
    if (drop.potion) {
      player.potions++;
      say(s, 'A potion, still stoppered. You take it.', 'loot');
    } else if (drop.item) {
      const item = drop.item;
      if (!player.equipment[item.slot]) {
        player.equipment[item.slot] = item;
        say(s, `You take up the ${itemName(item)}.`, 'loot');
      } else if (player.bag.length < BAG_SIZE) {
        player.bag.push(item);
        say(s, `Into your pack: ${itemName(item)}.`, 'loot');
      } else {
        say(s, 'Your pack is full. Salvage something to carry more.', 'bad');
        continue;
      }
    }
    s.drops.splice(s.drops.indexOf(drop), 1);
  }
  if (hero.goal !== null) {
    const fixture = s.fixtures[hero.goal];
    if (fixture && cheb(hero.x, hero.y, fixture.x, fixture.y) <= 1) use(s, fixture);
  }
}

function use(s: CrawlState, fixture: Fixture): void {
  s.hero.goal = null;
  s.hero.path = [];
  if (fixture.used) return;
  fixture.used = true;
  const rng = createRng(s.rng);
  if (fixture.kind === 'shrine') {
    const { maxHp } = playerStats(s.player);
    const healed = Math.min(maxHp - s.player.hp, Math.round(maxHp * SHRINE_REST_HEAL));
    s.player.hp += healed;
    float(s, s.hero.x, s.hero.y, `+${healed}`, 'heal');
    say(s, healed > 0 ? `You kneel. Something old answers. +${healed} life.` : 'You kneel. You are already whole.', 'good', 'talent');
  } else if (fixture.kind === 'chest') {
    if (rng.chance(0.12)) {
      // It was never a tomb.
      s.fixtures.splice(s.fixtures.indexOf(fixture), 1);
      block(s);
      const mob = spawn(s, rng, 'normal', fixture.x, fixture.y, AMBUSH);
      mob.awake = true;
      s.mobs.push(mob);
      say(s, 'The lid opens its eyes.', 'bad', 'door');
    } else {
      const gold = Math.round((rng.int(8, 14) + 4 * s.depth) * 0.7);
      gainGold(s, gold);
      say(s, `You break the seal. ${gold} gold, and something laid to rest with it.`, 'loot', 'door');
      dropItem(s, fixture.x, fixture.y, makeItem(rng, s.nextId++, s.depth, 0.6), rng);
      if (rng.chance(0.35)) dropAt(s, fixture.x, fixture.y, { potion: true });
    }
  }
  s.rng = rng.state;
}

function stepMob(s: CrawlState, mob: Mob, dt: number, rng: Rng): void {
  const hero = s.hero;
  mob.cd = Math.max(0, mob.cd - dt);
  mob.hurt = Math.max(0, mob.hurt - dt);
  if (!mob.awake) return;

  if (mob.t < 1) {
    mob.t = Math.min(1, mob.t + dt / clamp(27000 / mob.spd, 170, 520));
    if (mob.t < 1) return;
  }

  const reach = cheb(mob.x, mob.y, hero.x, hero.y) <= 1;

  if (mob.windup > 0) {
    mob.windup -= dt;
    if (mob.windup > 0) return;
    mob.windup = 0;
    mob.cd = (TUNING.mobSwing * 90) / mob.spd;
    if (reach) hurtHero(s, mob, strike(rng, mob.atk * TELLS.heavy, 0, 100, playerStats(s.player).def).damage, true);
    else {
      float(s, mob.x, mob.y, 'miss', 'miss');
      say(s, `The ${bare(mob.name)} brings it down on empty stone.`, 'good', 'block');
    }
    return;
  }

  if (reach) {
    if (mob.cd > 0) return;
    if (mob.heavy && rng.chance(TUNING.windupChance * (mob.kind === 'boss' ? 1.5 : 1))) {
      mob.windup = TUNING.windupMs;
      const lines = TELL_LINES.heavy;
      say(s, (lines[mob.icon] ?? lines.default).replace('{name}', bare(mob.name)), 'bad', 'tell');
      return;
    }
    mob.cd = (TUNING.mobSwing * 90) / mob.spd;
    hurtHero(s, mob, strike(rng, mob.atk, 5, 150, playerStats(s.player).def).damage, false);
    return;
  }

  // Close the distance: step to whichever free neighbour is nearest the hero.
  const here = s.dist[idx(mob.x, mob.y)] ?? -1;
  if (here < 0) return;
  let best: readonly [number, number] | null = null;
  let bestDist = here;
  for (const [dx, dy] of DIRS) {
    const x = mob.x + dx;
    const y = mob.y + dy;
    const d = s.dist[idx(x, y)] ?? -1;
    if (d < 0 || d >= bestDist || !canStep(s, mob.x, mob.y, dx, dy)) continue;
    if (mobAt(s, x, y) || (x === hero.x && y === hero.y)) continue;
    best = [x, y];
    bestDist = d;
  }
  if (!best) return;
  mob.fx = mob.x;
  mob.fy = mob.y;
  mob.x = best[0];
  mob.y = best[1];
  mob.t = 0;
}

// ---------- Blows ----------

function strike(rng: Rng, atk: number, crit: number, critDmg: number, def: number): { damage: number; isCrit: boolean } {
  let raw = atk * rng.range(0.85, 1.15);
  const isCrit = rng.chance(crit / 100);
  if (isCrit) raw *= critDmg / 100;
  return { damage: Math.max(1, Math.round((raw * 50) / (50 + Math.max(0, def)))), isCrit };
}

function hurtMob(s: CrawlState, mob: Mob, damage: number, big: boolean, rng: Rng): void {
  mob.hp = Math.max(0, mob.hp - damage);
  mob.hurt = 140;
  mob.awake = true;
  s.tally.damage += damage;
  float(s, mob.x, mob.y, String(damage), big ? 'crit' : 'hit');
  if (mob.hp === 0) kill(s, mob, rng);
}

function hurtHero(s: CrawlState, mob: Mob, damage: number, heavy: boolean): void {
  const player = s.player;
  player.hp = Math.max(0, player.hp - damage);
  player.wrath = Math.min(WRATH.max, player.wrath + WRATH.perWound);
  s.hero.hurt = 160;
  float(s, s.hero.x, s.hero.y, String(damage), 'hurt');
  if (heavy) say(s, `The ${bare(mob.name)} brings it down on you for ${damage}.`, 'hurt');
  else quiet(s, 'hurt');
  if (player.hp === 0) {
    say(s, `You fall on depth ${s.depth}. Your torch burns a while longer. Then it does not.`, 'bad', 'death');
    s.menu = { type: 'dead', killedBy: mob.name };
  }
}

function kill(s: CrawlState, mob: Mob, rng: Rng): void {
  const scale = KIND_SCALE[mob.kind];
  const player = s.player;
  s.mobs.splice(s.mobs.indexOf(mob), 1);
  if (s.hero.target === mob.id) s.hero.target = null;
  s.tally.kills++;

  const xp = Math.max(1, Math.round((8 + 4 * mob.level) * scale.xp * TUNING.xp));
  const gold = Math.max(1, Math.round((rng.int(3, 6) + 2 * mob.level) * scale.gold * TUNING.gold));
  gainGold(s, gold);
  const shards = mob.kind === 'normal' ? (rng.chance(TUNING.shardChance) ? 1 : 0) : scale.shards;
  player.shards += shards;
  say(s, `The ${bare(mob.name)} dies. +${xp} XP, +${gold} gold${shards ? `, +${shards} ${shards === 1 ? 'shard' : 'shards'}` : ''}.`, 'good');

  player.xp += xp;
  while (player.xp >= xpToNext(player.level)) {
    player.xp -= xpToNext(player.level);
    player.level++;
    s.pendingBoons++;
    const { maxHp } = playerStats(player);
    player.hp = Math.min(maxHp, player.hp + Math.round(maxHp * LEVEL_UP_HEAL));
    say(s, `Level ${player.level}. You may learn a talent.`, 'good', 'talent');
  }

  if (mob.kind === 'boss') {
    dropItem(s, mob.x, mob.y, makeItem(rng, s.nextId++, s.depth, 1.2), rng);
    dropItem(s, mob.x, mob.y, makeItem(rng, s.nextId++, s.depth, 1.2), rng);
    s.sealed = false;
    say(s, 'Somewhere close, stone grinds on stone. The way down is open.', 'info', 'door');
  } else if (mob.kind === 'elite') dropItem(s, mob.x, mob.y, makeItem(rng, s.nextId++, s.depth, 0.8), rng);
  else if (rng.chance(TUNING.dropChance)) dropItem(s, mob.x, mob.y, makeItem(rng, s.nextId++, s.depth, 0), rng);
  else if (rng.chance(TUNING.potionChance)) dropAt(s, mob.x, mob.y, { potion: true });
}

function dropItem(s: CrawlState, x: number, y: number, item: Item, _rng: Rng): void {
  if (item.rarity === 'legendary' || item.rarity === 'epic') say(s, `A pillar of light. ${item.name}.`, 'loot', 'drop');
  dropAt(s, x, y, { item });
}

/** Puts something on the floor at, or as near as possible to, a tile. One thing to a tile. */
function dropAt(s: CrawlState, x: number, y: number, what: { item?: Item; potion?: boolean }): void {
  const near = flood(s, open(s, x, y) ? idx(x, y) : nearestOpen(s, x, y), 4, false);
  let best = -1;
  near.forEach((d, i) => {
    if (d < 0 || i === s.stairs || s.drops.some((drop) => idx(drop.x, drop.y) === i)) return;
    if (best === -1 || d < (near[best] as number)) best = i;
  });
  if (best === -1) return;
  s.drops.push({ id: s.nextId++, x: xOf(best), y: yOf(best), ...what });
}

function nearestOpen(s: CrawlState, x: number, y: number): number {
  for (const [dx, dy] of DIRS) if (open(s, x + dx, y + dy)) return idx(x + dx, y + dy);
  return idx(s.hero.x, s.hero.y);
}

// ---------- Helpers ----------

function gainGold(s: CrawlState, amount: number): void {
  s.player.gold += amount;
  s.tally.gold += amount;
}

function float(s: CrawlState, x: number, y: number, text: string, tone: Floater['tone']): void {
  s.floaters.push({ x, y, text, tone, age: 0 });
}

function say(s: CrawlState, text: string, tone: LogTone, cue?: Cue): void {
  s.log.push({ id: s.logSeq++, text: text.trimStart(), tone, ...(cue ? { cue } : {}) });
  trimLog(s);
}

/** A blow too ordinary to write down, but which should still be heard. */
function quiet(s: CrawlState, tone: 'hit' | 'hurt'): void {
  s.log.push({ id: s.logSeq++, text: '', tone });
  trimLog(s);
}

function trimLog(s: CrawlState): void {
  if (s.log.length > 60) s.log.splice(0, s.log.length - 60);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function bare(name: string): string {
  return name.replace(/^The /, '');
}

function article(name: string): string {
  if (name.startsWith('The ')) return '';
  return /^[AEIOU]/.test(name) ? 'An' : 'A';
}

/** For drawing: whether a tile is floor. */
export function isFloor(s: CrawlState, x: number, y: number): boolean {
  return inside(x, y) && s.tiles[idx(x, y)] === FLOOR;
}

export function tileIndex(x: number, y: number): number {
  return idx(x, y);
}

/** The archetypes a depth can send, for the bestiary of a region. Kept for tests. */
export function bestiary(depth: number): string[] {
  return ARCHETYPES.filter((a) => a.minFloor <= depth).slice(-5).map((a) => a.name);
}
