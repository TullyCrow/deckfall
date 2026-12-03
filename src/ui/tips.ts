import { LOW_HP, WRATH, itemScore, playerStats, type GameState } from '../engine';
import { MAP_W, onStairs, type CrawlState } from '../crawl/sim';

/** Something on screen a hint can point at. The interface rings it while the hint is up. */
export type CoachTarget = 'doors' | 'life' | 'potion' | 'smite' | 'guard' | 'bash' | 'pack' | 'loot' | 'progress' | 'talent' | 'stairs';

export interface Tip {
  /** Three or four words: the whole lesson, for someone who reads nothing else. */
  title: string;
  text: string;
  target?: CoachTarget;
}

/**
 * One-time hints. Each is shown the first time its situation comes up, then never again.
 * Kept to two short sentences: they are read mid-game, on a phone.
 */
export const TIPS = {
  doors: { title: 'Pick a door', text: 'Each one says what waits behind it. Clear three rooms to reach the stairs down.', target: 'doors' },
  hidden: { title: 'Unmarked doors', text: 'No hint at all: it could be treasure, or a fight.', target: 'doors' },
  hurt: { title: 'You are hurt', text: 'Drink a potion from the belt below, or look for a chapel door.', target: 'potion' },
  guardian: { title: 'A lord waits here', text: 'Every fifth depth has one, and you cannot flee it. Heal first if you can.', target: 'life' },
  combat: { title: 'The fight runs itself', text: 'Blows are traded on their own. Your job is the red orb: if it runs low, drink.', target: 'life' },
  windup: { title: 'Guard now', text: 'A heavy blow is coming. Guard turns most of it aside. The fight waits for you this once.', target: 'guard' },
  spell: { title: 'Bash now', text: 'It is casting. Bash breaks the spell. The fight waits for you this once.', target: 'bash' },
  event: { title: 'A choice, not a fight', text: 'A check rolls a d20 and adds one of your attributes. The odds are shown on each option.' },
  smite: { title: 'Wrath is full', text: 'Tap Smite to spend it all on one great blow.', target: 'smite' },
  potion: { title: 'Drink now', text: 'Your life is low. A potion heals you at once, at the cost of your next blow.', target: 'potion' },
  loot: { title: 'Take the loot', text: 'Green numbers mean it beats what you wear. Equip it, or take it to your pack for later.', target: 'loot' },
  boon: { title: 'Choose a talent', text: 'You learn one each time you level up. It lasts the whole run.' },
  shrine: { title: 'One wish', text: 'A shrine answers once: healing, or a talent paid for in blood.' },
  merchant: { title: 'Short of gold?', text: 'Salvage spare gear from your pack. Potions are usually the safest buy.', target: 'pack' },
  sanctum: { title: 'Safe ground', text: 'Rest once, improve your gear at the anvil, then go down. Salvaged gear gives the shards it needs.', target: 'pack' },
  dead: { title: 'Death is final', text: 'But the dungeon is not. Try the same one again and take another path.' },
} as const satisfies Record<string, Tip>;

export type TipId = keyof typeof TIPS;

/** The hint that fits the current moment, skipping any the player has already seen. */
export function tipFor(game: GameState, seen: readonly string[]): TipId | null {
  const { phase, player } = game;
  const low = player.hp < playerStats(player).maxHp * LOW_HP;
  const candidates: TipId[] = [];

  switch (phase.type) {
    case 'doors':
      if (phase.doors[0]?.kind === 'boss') candidates.push('guardian');
      candidates.push('doors');
      if (low && player.potions > 0) candidates.push('hurt');
      if (phase.doors.some((door) => door.hidden)) candidates.push('hidden');
      break;
    case 'combat':
      if (phase.enemy.tell === 'heavy') candidates.push('windup');
      if (phase.enemy.tell === 'spell') candidates.push('spell');
      if (low && player.potions > 0) candidates.push('potion');
      if (player.wrath >= WRATH.max) candidates.push('smite');
      candidates.push('combat');
      break;
    case 'event':
      if (!phase.outcome) candidates.push('event');
      break;
    case 'loot':
    case 'boon':
    case 'shrine':
    case 'merchant':
    case 'sanctum':
    case 'dead':
      candidates.push(phase.type);
      break;
  }
  return candidates.find((id) => !seen.includes(id)) ?? null;
}

/** Hints for the walking game. Same rules: each is shown once, the first time it matters. */
export const CRAWL_TIPS = {
  'c-windup': { title: 'Step back!', text: 'A red ring means a heavy blow is coming. Tap the floor behind you and it hits empty stone. The world waits for you this once.' },
  'c-potion': { title: 'Drink now', text: 'Your life is low. A potion heals you at once.', target: 'potion' },
  'c-smite': { title: 'Wrath is full', text: 'Tap Smite to spend it all on one great blow.', target: 'smite' },
  'c-talent': { title: 'You levelled up', text: 'Tap Learn a talent when it is safe. The world waits while you choose.', target: 'talent' },
  'c-move': { title: 'Tap to walk', text: 'Tap the floor and you walk there. Hold and drag to keep moving. Your torch shows only so far.' },
  'c-fight': { title: 'Tap a monster', text: 'You fight it until it dies. Tap the floor to back away. Watch the red orb.', target: 'life' },
  'c-pack': { title: 'Something better', text: 'Your pack holds a better piece than you are wearing. Open it and tap Equip.', target: 'pack' },
  'c-loot': { title: 'Loot', text: 'Walk over it to pick it up. A coloured beam means it is worth the walk.' },
  'c-chest': { title: 'A sealed tomb', text: 'Tap it to break it open. Whatever was buried with the dead is yours.' },
  'c-shrine': { title: 'An altar', text: 'Tap it to pray. It heals you once, so save it for when you are hurt.' },
  'c-sealed': { title: 'A lord holds this depth', text: 'The stairs stay shut until it is dead. Heal first if you can.', target: 'life' },
  'c-stairs': { title: 'The way down', text: 'Stand on the stairs to go deeper. Anything you leave behind stays behind.' },
} as const satisfies Record<string, Tip>;

export type CrawlTipId = keyof typeof CRAWL_TIPS;

export function crawlTipFor(s: CrawlState, seen: readonly string[]): CrawlTipId | null {
  const { player, hero } = s;
  const low = player.hp < playerStats(player).maxHp * LOW_HP;
  const near = (x: number, y: number) => Math.max(Math.abs(x - hero.x), Math.abs(y - hero.y));
  const lit = (x: number, y: number) => s.visible[y * MAP_W + x] === 1;
  const foes = s.mobs.filter((m) => m.awake && lit(m.x, m.y));
  const candidates: CrawlTipId[] = [];
  if (s.mobs.some((m) => m.windup > 0 && near(m.x, m.y) <= 1)) candidates.push('c-windup');
  if (low && player.potions > 0) candidates.push('c-potion');
  if (player.wrath >= WRATH.max && foes.some((m) => near(m.x, m.y) <= 1)) candidates.push('c-smite');
  if (foes.length === 0 && s.pendingBoons > 0) candidates.push('c-talent');
  if (s.tally.kills === 0 && foes.length === 0) candidates.push('c-move');
  if (foes.length > 0) candidates.push('c-fight');
  if (foes.length === 0) {
    if (player.bag.some((item) => itemScore(item) > itemScore(player.equipment[item.slot]))) candidates.push('c-pack');
    if (s.drops.some((d) => lit(d.x, d.y))) candidates.push('c-loot');
    if (s.fixtures.some((f) => f.kind === 'chest' && !f.used && lit(f.x, f.y))) candidates.push('c-chest');
    if (s.fixtures.some((f) => f.kind === 'shrine' && !f.used && lit(f.x, f.y))) candidates.push('c-shrine');
    if (s.sealed) candidates.push('c-sealed');
    if (!s.sealed && (onStairs(s) || lit(s.stairs % MAP_W, Math.floor(s.stairs / MAP_W)))) candidates.push('c-stairs');
  }
  return candidates.find((id) => !seen.includes(id)) ?? null;
}
