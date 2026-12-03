import { BAG_SIZE, BOONS, CRAFT, EVENTS, WRATH } from './data';
import { canChoose, temperCost, playerStats, reduce, sacrificeCost } from './engine';
import { itemScore } from './items';
import type { Action, GameState, RoomKind } from './types';

const BOON_PRIORITY = ['might', 'vitality', 'iron-skin', 'bloodthirst', 'haste', 'precision', 'savagery'];
const HEALTHY_ORDER: RoomKind[] = ['treasure', 'event', 'fight', 'elite', 'merchant', 'shrine'];
const HURT_ORDER: RoomKind[] = ['shrine', 'merchant', 'treasure', 'event', 'fight', 'elite'];

/**
 * A plain, sensible player. It exists so tests can play thousands of runs and
 * catch balance changes that make the game trivially easy or impossible.
 * It always returns an action the engine will accept.
 */
export function botAction(state: GameState): Action {
  const { player, phase } = state;
  const stats = playerStats(player);

  if (phase.type === 'combat') {
    if (player.potions > 0 && player.hp < stats.maxHp * 0.35) return { type: 'drinkPotion' };
    // Answer what the enemy is winding up for, when the answer is ready.
    if (phase.enemy.tell === 'heavy' && !phase.guard && phase.cd.guard === 0) return { type: 'guard' };
    if (phase.enemy.tell === 'spell' && phase.cd.bash === 0) return { type: 'bash' };
    if (player.wrath >= WRATH.max) return { type: 'smite' };
    return { type: 'advance' };
  }
  if (phase.type === 'dead') throw new Error('The run is over');

  // Keep the bag empty: wear upgrades, sell the rest.
  const bagItem = player.bag[0];
  if (bagItem) {
    const better = itemScore(bagItem) > itemScore(player.equipment[bagItem.slot]);
    return { type: better ? 'equip' : 'sell', itemId: bagItem.id };
  }

  switch (phase.type) {
    case 'doors': {
      const order = player.hp < stats.maxHp * 0.5 ? HURT_ORDER : HEALTHY_ORDER;
      let best = 0;
      let bestRank = Infinity;
      phase.doors.forEach((door, index) => {
        const rank = door.hidden ? 2.5 : order.indexOf(door.kind);
        if (rank < bestRank) {
          best = index;
          bestRank = rank;
        }
      });
      return { type: 'chooseDoor', index: best };
    }
    case 'event': {
      if (phase.outcome) return { type: 'continue' };
      // Take the first thing on offer that the hero can afford; otherwise walk away.
      const options = EVENTS.find((event) => event.id === phase.id)?.options ?? [];
      const index = options.findIndex((option) => canChoose(state, option));
      return { type: 'eventChoice', index: Math.max(0, index) };
    }
    case 'loot':
      return player.bag.length < BAG_SIZE ? { type: 'takeLoot', index: 0 } : { type: 'continue' };
    case 'boon': {
      const ranked = phase.choices.map((id) => {
        const rank = BOON_PRIORITY.indexOf(id);
        return rank === -1 ? BOONS.length : rank;
      });
      return { type: 'chooseBoon', index: ranked.indexOf(Math.min(...ranked)) };
    }
    case 'shrine':
      if (player.hp < stats.maxHp * 0.7) return { type: 'shrine', choice: 'rest' };
      if (player.hp > sacrificeCost(player)) return { type: 'shrine', choice: 'sacrifice' };
      return { type: 'continue' };
    case 'merchant': {
      if (player.potions < 3 && player.gold >= phase.potionPrice) return { type: 'buyPotion' };
      const index = phase.stock.findIndex(
        (entry) => entry.price <= player.gold && itemScore(entry.item) > itemScore(player.equipment[entry.item.slot]),
      );
      return index >= 0 ? { type: 'buy', index } : { type: 'continue' };
    }
    case 'sanctum': {
      if (!phase.rested && player.hp < stats.maxHp) return { type: 'rest' };
      if (player.potions < 3 && player.shards >= CRAFT.potion) return { type: 'craft', recipe: 'potion' };
      const weapon = player.equipment.weapon;
      if (weapon && (weapon.plus ?? 0) < CRAFT.temperMax && player.shards >= temperCost(weapon)) {
        return { type: 'craft', recipe: 'temper', slot: 'weapon' };
      }
      return { type: 'continue' };
    }
  }
}

/** Plays a whole run with the bot. `maxSteps` guards against a run that never ends. */
export function playOut(start: GameState, maxSteps = 200_000): GameState {
  let state = start;
  for (let step = 0; step < maxSteps && state.phase.type !== 'dead'; step++) {
    const next = reduce(state, botAction(state));
    if (next === state) throw new Error(`Bot chose a rejected action in phase ${state.phase.type}`);
    state = next;
  }
  return state;
}
