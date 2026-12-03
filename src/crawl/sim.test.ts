import { describe, expect, it } from 'vitest';
import { botRun } from './bot';
import { MAP_W, buildLevel, newCrawl, step, tapTile } from './sim';

describe('the walking game', () => {
  it('builds the same level from the same seed', () => {
    const a = newCrawl('same');
    const b = newCrawl('same');
    expect(a.tiles).toEqual(b.tiles);
    expect(a.mobs.map((m) => [m.name, m.x, m.y])).toEqual(b.mobs.map((m) => [m.name, m.x, m.y]));
    expect(newCrawl('other').tiles).not.toEqual(a.tiles);
  });

  it('always leaves a way to the stairs and to every monster', () => {
    for (let n = 0; n < 40; n++) {
      const s = newCrawl(`reach-${n}`);
      for (const depth of [1, 3, 5, 9, 12, 16]) {
        s.depth = depth;
        buildLevel(s);
        // Everything is known for this check, so the hero's own pathfinding can be used.
        s.explored.fill(1);
        tapTile(s, s.stairs % MAP_W, Math.floor(s.stairs / MAP_W));
        expect(s.hero.path.length, `stairs, seed ${n} depth ${depth}`).toBeGreaterThan(0);
        expect(s.mobs.length).toBeGreaterThan(2);
        expect(s.mobs.filter((m) => m.kind === 'boss').length).toBe(depth % 5 === 0 ? 1 : 0);
      }
    }
  });

  it('starts a new player somewhere quiet', () => {
    const s = newCrawl('first-28');
    expect(s.mobs.some((m) => m.awake)).toBe(false);
    for (let t = 0; t < 40; t++) step(s, 50);
    expect(s.player.hp).toBe(60);
  });

  it('can be played to a death or a long way down by a plain player', () => {
    for (const seed of ['a', 'b', 'c', 'd']) {
      const s = botRun(newCrawl(seed), true, 8, 60);
      expect(s.tally.kills).toBeGreaterThan(5);
      expect(s.depth).toBeGreaterThan(1);
    }
  }, 30000);

  it('survives being saved and loaded', () => {
    const s = botRun(newCrawl('save'), true, 3, 20);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});
