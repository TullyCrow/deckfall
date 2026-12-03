import { LOW_HP, WRATH } from '../engine/data';
import { playerStats } from '../engine/engine';
import { itemScore } from '../engine/items';
import { MAP_H, MAP_W, descend, drinkPotion, menuAction, onStairs, openTalents, smite, step, tapTile, type CrawlState } from './sim';

/**
 * A plain player, for tests and for judging balance: fights what it sees, picks up what drops,
 * opens every tomb, walks the whole level, then takes the stairs. `careful` steps away from heavy blows.
 */
export function botTurn(s: CrawlState, careful = true): void {
  const hero = s.hero;
  if (s.menu?.type === 'dead') return;
  if (s.menu?.type === 'boon') return void menuAction(s, { type: 'chooseBoon', index: 0 });
  if (s.menu?.type === 'sanctum') {
    if (!s.menu.rested) menuAction(s, { type: 'rest' });
    return void menuAction(s, { type: 'continue' });
  }
  if (s.pendingBoons > 0) return void openTalents(s);
  for (const item of [...s.player.bag]) {
    if (itemScore(item) > itemScore(s.player.equipment[item.slot])) menuAction(s, { type: 'equip', itemId: item.id });
    else menuAction(s, { type: 'sell', itemId: item.id });
  }
  const stats = playerStats(s.player);
  if (s.player.hp < stats.maxHp * LOW_HP) drinkPotion(s);
  if (s.player.wrath >= WRATH.max) smite(s);
  if (hero.t < 1) return;

  const near = (x: number, y: number) => Math.max(Math.abs(x - hero.x), Math.abs(y - hero.y));
  const winding = s.mobs.find((m) => m.windup > 0 && near(m.x, m.y) <= 1);
  if (careful && winding) {
    // Step directly away from it, if there is anywhere to go.
    const x = hero.x + Math.sign(hero.x - winding.x || 1);
    const y = hero.y + Math.sign(hero.y - winding.y);
    tapTile(s, x, y);
    if (hero.path.length > 0) return;
  }
  const foes = s.mobs.filter((m) => m.awake && s.visible[m.y * MAP_W + m.x]);
  if (foes.length > 0) {
    const foe = foes.reduce((a, b) => (near(a.x, a.y) <= near(b.x, b.y) ? a : b));
    if (hero.target !== foe.id) tapTile(s, foe.x, foe.y);
    return;
  }
  if (hero.path.length > 0 || hero.target !== null) return;
  const drop = s.drops.find((d) => s.explored[d.y * MAP_W + d.x]);
  if (drop) {
    tapTile(s, drop.x, drop.y);
    if (hero.path.length > 0) return;
  }
  const fixture = s.fixtures.find((f) => f.kind !== 'prop' && !f.used && s.explored[f.y * MAP_W + f.x] && (f.kind === 'chest' || s.player.hp < stats.maxHp * 0.6));
  if (fixture) return void tapTile(s, fixture.x, fixture.y);

  // Walk to the nearest seen floor that borders somewhere unseen.
  let best = -1;
  let bestD = Infinity;
  for (let y = 1; y < MAP_H - 1; y++) {
    for (let x = 1; x < MAP_W - 1; x++) {
      const i = y * MAP_W + x;
      if (!s.explored[i] || s.tiles[i] !== 1) continue;
      if (s.explored[i + 1] && s.explored[i - 1] && s.explored[i + MAP_W] && s.explored[i - MAP_W]) continue;
      const d = Math.abs(x - hero.x) + Math.abs(y - hero.y);
      if (d > 0 && d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  if (best >= 0) {
    tapTile(s, best % MAP_W, Math.floor(best / MAP_W));
    if (hero.path.length > 0) return;
  }
  if (onStairs(s)) return void descend(s);
  if (s.explored[s.stairs]) tapTile(s, s.stairs % MAP_W, Math.floor(s.stairs / MAP_W));
}

/** Plays a whole run and reports how it went. Stops at `maxDepth` or after `maxMinutes` of game time. */
export function botRun(s: CrawlState, careful = true, maxDepth = 30, maxMinutes = 90): CrawlState {
  const limit = maxMinutes * 60000;
  while (s.menu?.type !== 'dead' && s.depth < maxDepth && s.time < limit) {
    botTurn(s, careful);
    step(s, 50);
  }
  return s;
}
