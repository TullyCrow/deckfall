import { CRAWL_VERSION, refresh, type CrawlState } from '../crawl/sim';
import { SAVE_VERSION, type GameState } from '../engine';

const SAVE_KEY = 'deckfall.save.v1';
const RECORDS_KEY = 'deckfall.records.v1';
const TIPS_KEY = 'deckfall.tips.v1';
const SPEED_KEY = 'deckfall.speed.v1';
const SOUND_KEY = 'deckfall.sound.v1';
const ARRIVAL_KEY = 'deckfall.arrival.v1';
const CRAWL_KEY = 'deckfall.crawl.v1';
const CLASSIC_KEY = 'deckfall.classic.v1';

export interface Records {
  bestDeck: number;
  runs: number;
  /** Signature of the last run counted, so a reload on the death screen is not counted twice. */
  lastRun: string;
  /** Whether that last run beat the previous best. */
  lastWasBest?: boolean;
}

// Storage can be missing or blocked (private windows, strict settings). The game still plays without it.
function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* nothing useful to do */
  }
}

/**
 * A run of the older, door-by-door game. Only picked up again if that is the game the player
 * last chose to play: saves from before the walking game existed are left where they are.
 */
export function loadGame(): GameState | null {
  if (read<boolean>(CLASSIC_KEY) !== true) return null;
  const saved = read<GameState>(SAVE_KEY);
  return saved && saved.version === SAVE_VERSION ? saved : null;
}

export function saveClassic(on: boolean): void {
  write(CLASSIC_KEY, on ? true : null);
}

/** A run of the walking game. */
export function loadCrawl(): CrawlState | null {
  const saved = read<CrawlState>(CRAWL_KEY);
  if (!saved || saved.version !== CRAWL_VERSION || !Array.isArray(saved.tiles)) return null;
  try {
    saved.floaters = [];
    refresh(saved);
    return saved;
  } catch {
    return null;
  }
}

export function saveCrawl(state: CrawlState | null): void {
  write(CRAWL_KEY, state);
}

export function saveGame(game: GameState | null): void {
  write(SAVE_KEY, game);
}

export function loadRecords(): Records {
  return read<Records>(RECORDS_KEY) ?? { bestDeck: 0, runs: 0, lastRun: '' };
}

export function saveRecords(records: Records): void {
  write(RECORDS_KEY, records);
}

/** Ids of the one-time hints this player has already been shown. */
export function loadTips(): string[] {
  const tips = read<unknown>(TIPS_KEY);
  return Array.isArray(tips) ? tips.filter((tip): tip is string => typeof tip === 'string') : [];
}

export function saveTips(tips: string[]): void {
  write(TIPS_KEY, tips);
}

export function loadSpeed(): 1 | 2 {
  return read<number>(SPEED_KEY) === 2 ? 2 : 1;
}

export function saveSpeed(speed: 1 | 2): void {
  write(SPEED_KEY, speed);
}

/** Off until the player turns it on: this is a game for a work break, and it should not announce itself. */
export function loadSound(): boolean {
  return read<boolean>(SOUND_KEY) === true;
}

export function saveSound(on: boolean): void {
  write(SOUND_KEY, on);
}

/** The last region arrival page shown, as "seed|region". */
export function loadArrival(): string {
  const value = read<unknown>(ARRIVAL_KEY);
  return typeof value === 'string' ? value : '';
}

export function saveArrival(key: string): void {
  write(ARRIVAL_KEY, key || null);
}

export function randomSeed(): string {
  return Math.random().toString(36).slice(2, 8).padEnd(6, '0');
}

export function dailySeed(): string {
  return `daily-${new Date().toISOString().slice(0, 10)}`;
}
