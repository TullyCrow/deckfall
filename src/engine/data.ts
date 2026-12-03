import type { Attr, Boon, EnemyKind, Rarity, RoomKind, Slot, StatKey, Stats, Tell } from './types';

export const SAVE_VERSION = 6;

/**
 * The dungeon a brand-new player enters. Chosen because its first door is a plain fight
 * against a weak monster that winds up for nothing and drops a weapon. A test checks this stays true.
 */
export const FIRST_RUN_SEED = 'first-28';
/** Below this share of max life the interface warns the player. */
export const LOW_HP = 0.35;
export const ROOMS_PER_FLOOR = 3;
export const BOSS_EVERY = 5;
export const BAG_SIZE = 10;
export const LOG_CAP = 80;

export const POTION_HEAL = 0.4;
export const START_POTIONS = 2;
export const LEVEL_UP_HEAL = 0.25;
export const SHRINE_REST_HEAL = 0.5;
export const SHRINE_SACRIFICE_COST = 0.2;
export const MIMIC_CHANCE = 0.15;
export const HIDDEN_DOOR_CHANCE = 0.25;

export const BASE_STATS: Stats = {
  maxHp: 60,
  atk: 8,
  def: 2,
  spd: 100,
  crit: 5,
  critDmg: 150,
  leech: 0,
};

export const STAT_CAPS: Partial<Record<StatKey, number>> = { crit: 75, leech: 40 };

/**
 * Wrath: the hero's second resource. It builds as blows are traded and is spent,
 * all at once, on a Smite. This is the one thing in a fight the player must time.
 */
export const WRATH = {
  max: 100,
  /** Gained each time the hero lands a blow. */
  perHit: 9,
  /** Gained each time the hero is struck. */
  perWound: 6,
  /** A Smite hits for this many times a normal blow. */
  smite: 2.5,
} as const;

/**
 * Tells: instead of striking, an enemy sometimes winds up for something worse, and says so.
 * Left alone it costs the player dearly; answered with the right ability it costs the enemy.
 * Unanswered, a tell is worth a little more than the two plain blows it replaces.
 */
export const TELLS = {
  /** Chance that an enemy able to wind up does so on a given action. */
  chance: { normal: 0.24, elite: 0.32, boss: 0.38 } as Record<EnemyKind, number>,
  /** Where its gauge restarts after winding up, so the blow follows sooner than a full turn. */
  windup: 30,
  /** A heavy blow hits for this many times a plain one. */
  heavy: 2.3,
  /** A spell hits for this many times a plain blow, ignores defence, and heals the caster by what it deals. */
  spell: 1.5,
} as const;

/** The hero's two answers. Each is free to use but must then be earned back with blows landed. */
export const ABILITIES = {
  guard: {
    /** Blows to land before Guard can be raised again. */
    cooldown: 4,
    /** Share of a plain blow, or a spell, that still gets through a raised guard. */
    plain: 0.5,
    /** Share of a heavy blow that gets through. Guard is made for these. */
    heavy: 0.15,
    /** A heavy blow turned on a guard leaves the enemy this far behind in its gauge. */
    stagger: -50,
    wrath: 20,
  },
  bash: {
    cooldown: 4,
    /** A bash with nothing to interrupt hits for this share of a plain blow. */
    plain: 0.5,
    /** A bash that breaks a spell hits for this many times a plain blow. */
    interrupt: 1.3,
    wrath: 20,
  },
} as const;

/** The dungeon changes as you go down. Each region has its own stone and its own name. */
export const REGIONS = [
  { id: 'cathedral', name: 'Cathedral', from: 1 },
  { id: 'catacombs', name: 'Catacombs', from: 5 },
  { id: 'caves', name: 'Caves', from: 10 },
  { id: 'hell', name: 'Hell', from: 15 },
] as const;

export function regionOf(floor: number): (typeof REGIONS)[number] {
  return [...REGIONS].reverse().find((region) => floor >= region.from) ?? REGIONS[0];
}

export interface Archetype {
  name: string;
  /** Sprite file name in public/sprites, without extension. */
  icon: string;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  minFloor: number;
  /** What it can wind up for. Vermin have nothing. */
  tells: readonly Tell[];
}

/** Multipliers applied to the floor's baseline monster. Ordered by first appearance. */
export const ARCHETYPES: readonly Archetype[] = [
  { name: 'Carrion Rat', icon: 'rat', hp: 0.7, atk: 0.8, def: 0, spd: 1.3, minFloor: 1, tells: [] },
  { name: 'Grave Bat', icon: 'bat', hp: 0.6, atk: 0.7, def: 0, spd: 1.6, minFloor: 1, tells: [] },
  { name: 'Skeleton', icon: 'skeleton', hp: 1, atk: 1, def: 1, spd: 1, minFloor: 1, tells: ['heavy'] },
  { name: 'Blood Ooze', icon: 'ooze', hp: 1.5, atk: 0.7, def: 0.5, spd: 0.7, minFloor: 1, tells: ['heavy'] },
  { name: 'Ember Imp', icon: 'imp', hp: 0.9, atk: 1.1, def: 0.5, spd: 1.15, minFloor: 2, tells: ['spell'] },
  { name: 'Ghoul', icon: 'ghoul', hp: 1.2, atk: 1.15, def: 0.8, spd: 0.9, minFloor: 3, tells: ['heavy'] },
  { name: 'Gargoyle', icon: 'gargoyle', hp: 1.9, atk: 1, def: 2.5, spd: 0.6, minFloor: 4, tells: ['heavy'] },
  { name: 'Wraith', icon: 'wraith', hp: 0.8, atk: 1.4, def: 0.3, spd: 1.25, minFloor: 5, tells: ['spell'] },
  { name: 'Hell Hound', icon: 'hound', hp: 1.4, atk: 1.3, def: 1.2, spd: 0.95, minFloor: 6, tells: ['heavy'] },
  { name: 'Death Knight', icon: 'death_knight', hp: 1.6, atk: 1.35, def: 1.8, spd: 0.85, minFloor: 8, tells: ['heavy', 'spell'] },
  { name: 'Lich', icon: 'lich', hp: 1.1, atk: 1.7, def: 1, spd: 1.1, minFloor: 10, tells: ['spell'] },
];

export const ELITE_PREFIXES = ['Frenzied', 'Ironhide', 'Plagued', 'Ancient'] as const;
export const BOSS_NAMES = ['The Flayer', 'The Mother of Webs', 'The Hollow King', 'The Ashen Lord'] as const;

/** One per entry in BOSS_NAMES. */
export const BOSS_ICONS = ['flayer', 'broodmother', 'hollow_king', 'ashen_lord'] as const;
export const AMBUSH = { name: 'Mimic', icon: 'mimic' } as const;

/** How each wind-up is announced. `{name}` is the enemy. Chosen by the enemy's sprite where one is listed. */
export const TELL_LINES: Record<Tell, { default: string } & Record<string, string>> = {
  heavy: {
    default: 'The {name} draws back for a crushing blow.',
    ooze: 'The {name} gathers itself into a wave.',
    gargoyle: 'The {name} raises both stone fists.',
    hound: 'The {name} crouches to spring.',
    mimic: 'The {name} opens far too wide.',
  },
  spell: {
    default: 'The {name} begins to speak in a voice that is not its own.',
    imp: 'The {name} draws breath, and the air round it starts to burn.',
    wraith: 'The {name} reaches for the warmth in you.',
  },
};

export const KIND_SCALE = {
  normal: { hp: 1, atk: 1, xp: 1, gold: 1, shards: 1 },
  elite: { hp: 1.8, atk: 1.2, xp: 2, gold: 2, shards: 2 },
  boss: { hp: 2.6, atk: 1.15, xp: 4, gold: 5, shards: 5 },
} as const;

/** Talents: one is chosen at every level, and at a shrine for a price in blood. */
export const BOONS: readonly Boon[] = [
  { id: 'vitality', icon: 'heart-beats', name: 'Vitality', desc: '+18 life', mods: { maxHp: 18 } },
  { id: 'might', icon: 'muscle-up', name: 'Might', desc: '+3 attack', mods: { atk: 3 } },
  { id: 'iron-skin', icon: 'layered-armor', name: 'Iron Skin', desc: '+3 defence', mods: { def: 3 } },
  { id: 'haste', icon: 'sprint', name: 'Haste', desc: '+8 speed', mods: { spd: 8 } },
  { id: 'precision', icon: 'targeting', name: 'Precision', desc: '+5% critical chance', mods: { crit: 5 } },
  { id: 'savagery', icon: 'bloody-sword', name: 'Savagery', desc: '+25% critical damage', mods: { critDmg: 25 } },
  { id: 'bloodthirst', icon: 'heart-drop', name: 'Bloodthirst', desc: '+3% life steal', mods: { leech: 3 } },
];

export interface RarityDef {
  id: Rarity;
  label: string;
  weight: number;
  /** Multiplier on every stat the item rolls. */
  mult: number;
  /** Extra stat lines on top of the slot's own. */
  affixes: number;
}

export const RARITIES: readonly RarityDef[] = [
  { id: 'common', label: 'Normal', weight: 60, mult: 1, affixes: 0 },
  { id: 'uncommon', label: 'Magic', weight: 25, mult: 1.15, affixes: 1 },
  { id: 'rare', label: 'Rare', weight: 10, mult: 1.3, affixes: 2 },
  { id: 'epic', label: 'Legendary', weight: 4, mult: 1.5, affixes: 3 },
  { id: 'legendary', label: 'Mythic', weight: 1, mult: 1.8, affixes: 4 },
];

export const ITEM_BASES: Record<Slot, readonly string[]> = {
  weapon: ['Dagger', 'Falchion', 'Hand Axe', 'Mace', 'Long Sword', 'Broad Axe', 'Demon Blade'],
  armour: ['Robe', 'Leather Armour', 'Ring Mail', 'Scale Mail', 'Chain Mail', 'Plate Mail'],
  trinket: ['Copper Ring', 'Bone Amulet', 'Gold Ring', 'Amethyst Amulet', 'Diamond Ring'],
};

/** Sprite file names, one per entry in ITEM_BASES. See public/sprites/CREDITS.md. */
export const ITEM_ICONS: Record<Slot, readonly string[]> = {
  weapon: ['dagger', 'falchion', 'hand_axe', 'mace', 'long_sword', 'broad_axe', 'demon_blade'],
  armour: ['robe', 'leather_armour', 'ring_mail', 'scale_mail', 'chain_mail', 'plate'],
  trinket: ['copper_ring', 'bone_amulet', 'gold_ring', 'amethyst_amulet', 'diamond_ring'],
};

export const AFFIX_PREFIX: Record<StatKey, string> = {
  maxHp: 'Stalwart',
  atk: 'Cruel',
  def: 'Sturdy',
  spd: 'Swift',
  crit: 'Deadly',
  critDmg: 'Savage',
  leech: 'Vampiric',
};

export const STAT_LABEL: Record<StatKey, string> = {
  maxHp: 'life',
  atk: 'attack',
  def: 'defence',
  spd: 'speed',
  crit: '% critical chance',
  critDmg: '% critical damage',
  leech: '% life steal',
};

/** Weights for the doors offered mid-floor. Elites and the peddler only appear from floor 2. */
export const DOOR_WEIGHTS: readonly (readonly [RoomKind, number])[] = [
  ['fight', 50],
  ['elite', 14],
  ['treasure', 9],
  ['shrine', 13],
  ['merchant', 12],
  ['event', 17],
];

export const DOOR_TEXT: Record<RoomKind, { icon: string; title: string; hint: string }> = {
  fight: { icon: 'claw-slashes', title: 'Scratched door', hint: 'Something moves behind it. A fight.' },
  elite: { icon: 'dread-skull', title: 'Barred door', hint: 'Barred from this side, and for good reason. A champion. Better loot.' },
  treasure: { icon: 'locked-chest', title: 'Gilded door', hint: 'Gold glints under the frame. Treasure, most likely.' },
  shrine: { icon: 'holy-symbol', title: 'Chapel door', hint: 'Candlelight. A shrine: be healed, or bargain in blood.' },
  merchant: { icon: 'two-coins', title: 'Lamplit door', hint: 'Someone is humming. A peddler, alive, with wares.' },
  event: { icon: 'wooden-door', title: 'Carved door', hint: 'Old carvings, worn smooth by hands. Something to decide, not to fight.' },
  boss: { icon: 'crowned-skull', title: 'The great gate', hint: 'The lord of this depth waits behind it. There is no way round.' },
  stairs: { icon: 'stairs', title: 'Stairs down', hint: 'The way down. The dark below is warmer than it should be.' },
};

export const HIDDEN_DOOR = { icon: 'secret-door', title: 'Unmarked door', hint: 'No light, no sound. Anything could be behind it.' };

/** What you find in the chapel. One is chosen by where you are, so repeat visits read differently. */
export const SHRINE_LINES = [
  'A shrine, its candles still burning. No one has been here to light them.',
  'The shrine is wet. It is not water.',
  'A saint whose face has been chiselled away holds out both hands.',
] as const;

export const PEDDLER_LINES = [
  'A peddler sits among the bones and does not look up. "Coin first. Then we talk."',
  'The peddler has laid the wares out on a tomb lid. "I heard you two levels up. Buy something."',
  'A peddler counts gold by candlelight. "Do not tell me what you saw below. Buy something."',
] as const;

export interface Whisper {
  text: string;
  /** First depth this can appear on. */
  minFloor: number;
  /** Only when the hero is badly hurt. */
  hurt?: boolean;
}

/**
 * Things the hero notices between rooms. They change nothing in the game;
 * they are there to make the player uneasy about the place, and then about themselves.
 * `{kills}`, `{seed}`, `{floor}` and `{next}` are filled in from the run.
 */
export const WHISPERS: readonly Whisper[] = [
  { minFloor: 2, text: 'Somewhere below, a bell tolls. Three, then a pause. Three, then a pause.' },
  { minFloor: 2, text: 'Your torch gutters, though the air is still.' },
  { minFloor: 2, text: 'The dead in the wall niches all lie facing the stair you came down.' },
  { minFloor: 2, text: 'Wax has pooled under an empty sconce. It is still warm.' },
  { minFloor: 2, text: 'Something is praying on the other side of the wall. You do not know the language.' },
  { minFloor: 3, text: 'You pass the same cracked flagstone a second time.' },
  { minFloor: 3, text: 'Footprints in the dust, your size. They lead the other way.' },
  { minFloor: 3, text: 'A fresco shows a figure descending a stair with a torch. The paint is wet.' },
  { minFloor: 4, text: 'Someone has scratched a tally into the stone. {kills} marks. It matches.' },
  { minFloor: 4, text: 'You count the doors again. There is one more than there was.' },
  { minFloor: 4, text: 'A voice counts under its breath as you walk: {floor}. {next}.' },
  { minFloor: 5, text: 'A tomb with your name cut into the lid. The date has not been filled in.' },
  { minFloor: 5, text: 'For a moment the inscriptions are in your own hand.' },
  { minFloor: 6, text: 'A whisper spells something out, letter by letter. It takes you a moment to know it: {seed}.' },
  { minFloor: 6, text: 'Your shadow reaches the far wall before you do.' },
  { minFloor: 2, hurt: true, text: 'Your heartbeat is very loud. After a while you notice it is not keeping time with your pulse.' },
  { minFloor: 2, hurt: true, text: 'Something keeps pace with you on the other side of the wall.' },
  { minFloor: 2, hurt: true, text: 'You are leaving a trail of blood. You hope nothing is following it.' },
];

// ---------- Sanctum and anvil ----------

/** Share of max life recovered by resting in a sanctum. Once per sanctum. */
export const SANCTUM_REST_HEAL = 0.15;

/** Shards gained by salvaging an item, on top of its gold. */
export const SHARDS_BY_RARITY: Record<Rarity, number> = { common: 1, uncommon: 2, rare: 4, epic: 7, legendary: 12 };

export const CRAFT = {
  /** Shards to brew one potion. */
  potion: 6,
  /** Shards to re-roll a worn item's stats, keeping its tier. */
  reforge: 4,
  /** Shards to transmute, on top of the items themselves. */
  transmute: 2,
  /** Items of one tier that transmute into one of the next. */
  transmuteCount: 3,
  /** Shards for the first tempering of an item; each further one costs this much more. */
  temper: 3,
  /** How many times one item can be tempered. */
  temperMax: 5,
  /** How much each tempering raises every stat on the item. */
  temperGain: 1.15,
} as const;

/** What you find where the stair turns. Later ones suggest the sanctum is not as untouched as it looks. */
export const SANCTUM_LINES = [
  'Where the stair turns there is a side chapel no one has defiled. A fountain still runs clear, and there is an anvil.',
  'The sanctum door closes behind you. For the first time since the cathedral, nothing is moving.',
  'A sanctum. The forge beside the anvil is already lit.',
  'The sanctum is warm. Someone has left a folded cloak on the bench. It is not yours.',
  'A sanctum. There are scratches round the inside of the door, low down, where a hand would reach from the floor.',
  'The sanctum door closes. The saint above the fountain has turned its head to watch you.',
] as const;

// ---------- Encounters ----------

/**
 * A check is one roll of a twenty-sided die, plus one of the hero's three attributes, against a
 * difficulty that rises with depth. The attributes come from the stats the player is already
 * building, so gear and talents decide what kind of problem the hero is good at.
 */
export const ATTR_LABEL: Record<Attr, string> = { might: 'Might', grit: 'Grit', guile: 'Guile' };
export const ATTR_DESC: Record<Attr, string> = {
  might: 'From attack. Breaking and forcing.',
  grit: 'From life and defence. Enduring.',
  guile: 'From speed and critical chance. Quick hands.',
};

/** What an encounter option does. Amounts are scaled to the depth by the engine. */
export interface EventEffect {
  text: string;
  /** Share of max life: positive heals, negative wounds. A wound here never kills. */
  life?: number;
  /** Multiples of the depth's purse (see `eventGold`): positive is found, negative is lost. */
  gold?: number;
  shards?: number;
  potions?: number;
  /** Permanent max life. */
  maxHp?: number;
  /** Fills the wrath orb. */
  wrath?: boolean;
  /** An item is found, rolled with this much luck. */
  item?: { luck: number; slot?: Slot };
  /** Tempers the worn weapon once, for nothing. */
  temper?: boolean;
  /** Something attacks. */
  fight?: EnemyKind;
}

export interface EventOption {
  label: string;
  hint: string;
  check?: Attr;
  /** Something the hero must give up to choose this. `temper` needs a worn weapon that can still be tempered. */
  needs?: 'gold' | 'potion' | 'temper';
  /** What happens, or what happens when the check succeeds. */
  success: EventEffect;
  fail?: EventEffect;
}

export interface EventDef {
  id: string;
  title: string;
  /** Sprite shown in the room. */
  prop: string;
  text: string;
  options: readonly EventOption[];
}

/** The last option of every encounter is a way to walk away. */
export const EVENTS: readonly EventDef[] = [
  {
    id: 'reliquary',
    title: 'The chained reliquary',
    prop: 'altar',
    text: 'A reliquary of black iron stands on a plinth, chained shut. Something inside it shifts when you come close.',
    options: [
      {
        label: 'Break the chains',
        hint: 'Whatever was worth chaining is still in there.',
        check: 'might',
        success: { text: 'The chain parts on the third blow. Inside, wrapped in a shroud that has not rotted, is something meant for a hand.', item: { luck: 1.1 } },
        fail: { text: 'The chain holds. Whatever is inside strikes the lid from within, and the plinth comes over on you.', life: -0.16 },
      },
      {
        label: 'Pick the lock',
        hint: 'Slower, and quieter.',
        check: 'guile',
        success: { text: 'The lock gives. You take what is inside and the fittings with it.', item: { luck: 0.5 }, shards: 3 },
        fail: { text: 'The pick snaps. A needle in the lock finds your thumb.', life: -0.1 },
      },
      { label: 'Leave it chained', hint: 'Someone had a reason.', success: { text: 'You leave the reliquary to whoever chained it.' } },
    ],
  },
  {
    id: 'idol',
    title: 'The idol in the niche',
    prop: 'statue_evil',
    text: 'An idol squats in a niche with its lap heaped in coins. Dust lies on everything in the room except the coins.',
    options: [
      {
        label: 'Take the coins',
        hint: 'Lightly. It may not notice.',
        check: 'guile',
        success: { text: 'You lift the coins a few at a time. The idol goes on smiling at the place where you were standing.', gold: 2.2 },
        fail: { text: 'A coin slips and rings on the stone. The idol does not move. Something behind the wall does.', fight: 'normal' },
      },
      {
        label: 'Smash it',
        hint: 'There is something bright inside the stone.',
        check: 'might',
        success: { text: 'It breaks like any other stone. The bright thing inside was only shards, but they are good ones.', shards: 5, gold: 0.5 },
        fail: { text: 'Your blow glances off. The cold that comes up your arm does not stop at the shoulder.', life: -0.15 },
      },
      {
        label: 'Leave an offering',
        hint: 'Pay it, as everyone before you did.',
        needs: 'gold',
        success: { text: 'The coins sink into its lap as into water. You feel watched, and approved of.', gold: -1, wrath: true, life: 0.2 },
      },
      { label: 'Back out of the room', hint: 'Without turning round.', success: { text: 'You back out of the room. The idol watches you go.' } },
    ],
  },
  {
    id: 'font',
    title: 'The dark font',
    prop: 'fountain_blood',
    text: 'A font of dark water stands where the passage widens. Your reflection in it is a moment slow.',
    options: [
      {
        label: 'Drink deep',
        hint: 'It will change you, one way or the other.',
        check: 'grit',
        success: { text: 'It is cold all the way down, and then it is not. You are more than you were.', maxHp: 10 },
        fail: { text: 'You cannot keep it down. It takes a good deal of you with it.', life: -0.2 },
      },
      {
        label: 'Fill a flask',
        hint: 'Carefully, without touching it.',
        check: 'guile',
        success: { text: 'You stopper the flask. Inside the glass the water has gone red and clear.', potions: 1 },
        fail: { text: 'It eats through the flask and most of your glove.', life: -0.06 },
      },
      { label: 'Walk on', hint: 'Do not look at the reflection.', success: { text: 'You walk on. Your reflection stays a moment longer.' } },
    ],
  },
  {
    id: 'knight',
    title: 'The dying knight',
    prop: 'death_knight',
    text: 'A knight sits against the wall with both hands pressed to his side. He is still breathing. "Not long," he says. "Do not go down."',
    options: [
      {
        label: 'Give him a potion',
        hint: 'One of yours.',
        needs: 'potion',
        success: { text: 'He drinks, and stands, and presses his own blade on you. "It was wasted on me. I am going up."', potions: -1, item: { luck: 1.3, slot: 'weapon' } },
      },
      {
        label: 'Take his purse',
        hint: 'He will not need it.',
        success: { text: 'He watches you do it. He is still watching when you reach the door.', gold: 1.6 },
      },
      {
        label: 'Sit with him',
        hint: 'Until it is over.',
        success: { text: 'He talks about the levels below until he stops. You have rested, and you know a little more than you did.', life: 0.25, wrath: true },
      },
      { label: 'Walk past', hint: 'There is nothing to be done.', success: { text: 'You walk past. He does not call after you.' } },
    ],
  },
  {
    id: 'gambler',
    title: 'The dice player',
    prop: 'skeleton',
    text: 'A skeleton sits at a table with a dice cup in its hand. A second chair has been pulled out. It has been pulled out for some time.',
    options: [
      {
        label: 'Wager gold',
        hint: 'Double or nothing.',
        check: 'guile',
        needs: 'gold',
        success: { text: 'The bones come up yours. It pushes the coins across with one finger.', gold: 2 },
        fail: { text: 'The bones come up its own. It does not gloat. It has no need to.', gold: -1 },
      },
      {
        label: 'Wager blood',
        hint: 'It has no use for gold in any case.',
        check: 'grit',
        success: { text: 'You win. It pays in what it has: a flask, and a handful of bright shards from inside its ribs.', potions: 1, shards: 3 },
        fail: { text: 'You lose. It takes what was wagered, exactly, and not a drop more.', life: -0.2 },
      },
      { label: 'Leave it to its game', hint: 'The house always wins.', success: { text: 'You leave the dice player to its game. The cup rattles once behind you.' } },
    ],
  },
  {
    id: 'angel',
    title: 'The weeping angel',
    prop: 'statue_angel',
    text: 'A stone angel, weeping. The tears are real. Its hands are held out, cupped and empty, as if it had been promised something.',
    options: [
      {
        label: 'Lay your weapon in its hands',
        hint: 'And pay what it asks.',
        needs: 'temper',
        success: { text: 'The tears run down the blade and it drinks them. When you lift it again it is not quite the weapon you put down.', gold: -1, temper: true },
      },
      {
        label: 'Pray',
        hint: 'It can do no harm.',
        success: { text: 'You kneel. When you look up the angel has stopped weeping, and something in you has stopped hurting.', life: 0.3 },
      },
      {
        label: 'Pry out its eyes',
        hint: 'They are sapphires.',
        check: 'might',
        success: { text: 'They come out whole. The angel goes on weeping without them.', gold: 2.6 },
        fail: { text: 'The angel closes its hands.', life: -0.22 },
      },
      { label: 'Leave it weeping', hint: 'You promised it nothing.', success: { text: 'You leave the angel weeping.' } },
    ],
  },
];
