// How far a plain player gets in the walking game. Run with: npx vite-node scripts/crawl-balance.mjs
import { botRun } from '../src/crawl/bot.ts';
import { newCrawl } from '../src/crawl/sim.ts';

for (const careful of [true, false]) {
  const runs = [];
  for (let n = 0; n < 60; n++) runs.push(botRun(newCrawl(`balance-${n}`), careful));
  const sorted = (key) => runs.map(key).sort((a, b) => a - b);
  const mid = (list) => list[Math.floor(list.length / 2)];
  const depth = sorted((s) => s.depth);
  console.log(
    `${careful ? 'steps away from heavy blows' : 'stands and takes them      '}: depth median ${mid(depth)}, quartiles ${depth[15]}-${depth[45]}, ` +
      `level ${mid(sorted((s) => s.player.level))}, minutes ${mid(sorted((s) => Math.round(s.time / 60000)))}, ` +
      `minutes per depth ${(mid(sorted((s) => s.time / 60000 / s.depth))).toFixed(1)}`,
  );
}
