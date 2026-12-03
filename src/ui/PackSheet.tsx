import {
  ATTRS,
  ATTR_DESC,
  ATTR_LABEL,
  BAG_SIZE,
  SHARDS_BY_RARITY,
  SLOTS,
  attributes,
  itemScore,
  playerStats,
  type Action,
  type Player,
} from '../engine';
import { ItemCard, SLOT_LABEL, Sheet } from './parts';

interface PackSheetProps {
  open: boolean;
  onClose: () => void;
  player: Player;
  /** Gear cannot be changed while something is trying to kill you. */
  inFight: boolean;
  dead: boolean;
  dispatch: (action: Action) => void;
}

/** The character sheet and the pack: stats, attributes, what is worn and what is carried. */
export function PackSheet({ open, onClose, player, inFight, dead, dispatch }: PackSheetProps) {
  const stats = playerStats(player);
  const attrs = attributes(player);
  return (
    <Sheet open={open} title="Character and pack" onClose={onClose}>
        <ul className="sheet-stats">
          <li>
            <span>Attack</span> <b>{stats.atk}</b>
          </li>
          <li>
            <span>Defence</span> <b>{stats.def}</b>
          </li>
          <li>
            <span>Speed</span> <b>{stats.spd}</b>
          </li>
          <li>
            <span>Critical</span> <b>{stats.crit}%</b>
          </li>
          <li>
            <span>Crit damage</span> <b>{stats.critDmg}%</b>
          </li>
          <li>
            <span>Life steal</span> <b>{stats.leech}%</b>
          </li>
        </ul>
        <h3>Attributes</h3>
        <ul className="sheet-stats sheet-attrs">
          {ATTRS.map((attr) => (
            <li key={attr}>
              <span>{ATTR_LABEL[attr]}</span> <b>{attrs[attr] < 0 ? `−${-attrs[attr]}` : `+${attrs[attr]}`}</b>
              <small>{ATTR_DESC[attr]}</small>
            </li>
          ))}
        </ul>
        <p className="note">Added to the die when you attempt something behind a carved door.</p>
        <h3>Worn</h3>
        <div className="stack">
          {SLOTS.map((slot) => {
            const item = player.equipment[slot];
            return item ? (
              <ItemCard key={slot} item={item} />
            ) : (
              <div key={slot} className="item item-empty">
                {SLOT_LABEL[slot]}: empty
              </div>
            );
          })}
        </div>
        <h3>
          Pack ({player.bag.length}/{BAG_SIZE})
        </h3>
        {player.bag.length === 0 && <p className="note">Empty. Loot you take goes here until you equip or salvage it.</p>}
        {inFight && player.bag.length > 0 && <p className="note warn">You cannot change gear mid-fight.</p>}
        <div className="stack">
          {player.bag.map((item) => {
            const better = itemScore(item) > itemScore(player.equipment[item.slot]);
            return (
              <ItemCard key={item.id} item={item} worn={player.equipment[item.slot]}>
                <button
                  className={`btn ${better ? 'btn-primary' : ''}`}
                  disabled={inFight || dead}
                  onClick={() => dispatch({ type: 'equip', itemId: item.id })}
                >
                  Equip
                </button>
                <button
                  className="btn btn-quiet"
                  disabled={inFight || dead}
                  onClick={() => dispatch({ type: 'sell', itemId: item.id })}
                >
                  Salvage · {item.value}g + {SHARDS_BY_RARITY[item.rarity]}
                </button>
              </ItemCard>
            );
          })}
        </div>
          </Sheet>
  );
}
