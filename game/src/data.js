"use strict";
/*
 * Emberfall Tactics — the static rulebook.
 *
 * Board geometry, the terrain legend, every unit archetype and the
 * three campaign chapters live here as plain data. Nothing in this
 * file touches the DOM, and the game loads no outside assets.
 */

// ---- board geometry (pixels) -------------------------------------------
const CELL = 70;              // one grid square
const GRID_W = 12;            // columns
const GRID_H = 9;             // rows
const ORIGIN_X = 18;          // board's left edge
const ORIGIN_Y = 66;          // board's top edge
const SIDE_X = 874;           // command panel's left edge
const SIDE_W = 388;           // command panel's width

// ---- terrain -------------------------------------------------------------
// Each legend character maps to a ground type:
//   cost  — movement points spent entering the tile (Infinity blocks it)
//   def   — damage soaked by whoever stands there
//   avoid — extra miss chance for attacks aimed at that tile
function groundType(name, cost, def, avoid, blurb) {
  return { name, cost, def, avoid, blurb };
}

const GROUND = {
  ".": groundType("Meadow", 1, 0, 0,
    "Open grassland; no cover, no tricks."),
  r: groundType("Old road", 1, 0, 0,
    "Packed earth underfoot, but nothing to hide behind."),
  F: groundType("Thornwood", 2, 2, 15,
    "Thick cover: +2 DEF and +15 avoid. Costs 2 movement to enter."),
  H: groundType("High hill", 2, 1, 10,
    "The high ground: +1 DEF, +10 avoid, and ranged units gain +1 ATK and +1 range. Costs 2."),
  T: groundType("Watch fort", 1, 3, 10,
    "Stone walls: +3 DEF, +10 avoid, and 4 HP restored every turn."),
  B: groundType("Stone bridge", 1, 0, 0,
    "Dry footing across deep water."),
  "~": groundType("Deep water", Infinity, 0, 0,
    "Far too deep to wade. Impassable."),
  L: groundType("Ember lava", 2, 0, 0,
    "Molten hazard: ending a move here costs 3 HP. Costs 2 to enter."),
  "#": groundType("Crag rock", Infinity, 0, 0,
    "A sheer crag. Impassable, and it blocks every path."),
  V: groundType("Village hut", Infinity, 0, 0,
    "Somebody's home. Impassable."),
  s: groundType("Ash sand", 1, 0, 5,
    "Loose drifting ash: +5 avoid."),
};

// ---- unit archetypes -----------------------------------------------------
// range is a [nearest, farthest] pair measured in Manhattan tiles.
// Every archetype also carries one signature power on a cooldown.
function power(id, name, cd, blurb) {
  return { id, name, cd, blurb };
}
function archetype(spec) {
  return Object.assign({ magic: false }, spec);
}

const ARCHETYPES = {
  knight: archetype({
    glyph: "K", label: "Knight", weapon: "Oathblade",
    hp: 30, atk: 11, def: 6, spd: 5, mov: 4, range: [1, 1],
    color: "#4f83cc", trim: "#d9e6f5",
    ability: power("cleave", "Cleave", 3,
      "One sweeping cut: every adjacent enemy takes 70% damage."),
    blurb: "The armoured anchor of the line — shrugs off blows, cleaves crowds.",
  }),
  cavalier: archetype({
    glyph: "C", label: "Cavalier", weapon: "Lance",
    hp: 26, atk: 10, def: 4, spd: 8, mov: 6, range: [1, 1],
    color: "#c98a2d", trim: "#f7e3bd",
    ability: power("gallop", "Gallop", 3,
      "Act, then move again. A charge of 3+ tiles adds +3 damage."),
    blurb: "The fastest blade afield: charges hard, then gallops clear.",
  }),
  archer: archetype({
    glyph: "A", label: "Archer", weapon: "Yew bow",
    hp: 20, atk: 10, def: 2, spd: 7, mov: 4, range: [2, 3],
    color: "#4e9a51", trim: "#dff0d8",
    ability: power("pierce", "Piercing shot", 3,
      "Range 2–4, and the arrow ignores terrain defence and avoid."),
    blurb: "Kills from three tiles out, helpless up close — keep her screened.",
  }),
  mage: archetype({
    glyph: "M", label: "Ember mage", weapon: "Ember staff", magic: true,
    hp: 19, atk: 12, def: 1, spd: 6, mov: 4, range: [1, 2],
    color: "#b5502e", trim: "#ffd9b8",
    ability: power("nova", "Ember nova", 3,
      "Detonate a tile within 2: enemies beside it take 8 magic damage."),
    blurb: "Fire slips past half of any armour. Fragile — guard him well.",
  }),
  cleric: archetype({
    glyph: "✚", label: "Cleric", weapon: "Dawn mace", healer: true, heal: 11,
    hp: 21, atk: 7, def: 3, spd: 6, mov: 4, range: [1, 1],
    color: "#e3dcc8", trim: "#8a6d2f",
    ability: power("radiance", "Radiance", 4,
      "Dawn light mends every ally within 2 tiles for 8 HP."),
    blurb: "Restores 11 HP at range 1–2. The enemy knows exactly her worth.",
  }),
  brute: archetype({
    glyph: "B", label: "Brute", weapon: "Maul",
    hp: 30, atk: 12, def: 3, spd: 4, mov: 4, range: [1, 1],
    color: "#7a4a3a", trim: "#e8cdb8",
    ability: power("cleave", "Cleave", 3,
      "One sweeping cut: every adjacent enemy takes 70% damage."),
    blurb: "Slow, enormous, and hits like a falling gate.",
  }),
  skirmisher: archetype({
    glyph: "S", label: "Skirmisher", weapon: "Twin knives",
    hp: 21, atk: 9, def: 2, spd: 9, mov: 6, range: [1, 1],
    color: "#5d5470", trim: "#d8d2e8",
    ability: power("gallop", "Slip away", 3,
      "Act, then move again before the counter lands."),
    blurb: "Darts in, cuts deep, and is gone before anyone answers.",
  }),
  hexer: archetype({
    glyph: "H", label: "Hexer", weapon: "Hex rod", magic: true,
    hp: 18, atk: 11, def: 1, spd: 6, mov: 4, range: [1, 2],
    color: "#6b3a7d", trim: "#e2c8f2",
    ability: power("nova", "Hex burst", 3,
      "Detonate a tile within 2 for 8 magic damage around it."),
    blurb: "Curses that melt armour away. Kill her before she settles in.",
  }),
  crossbow: archetype({
    glyph: "X", label: "Crossbowman", weapon: "Crossbow",
    hp: 21, atk: 10, def: 2, spd: 5, mov: 4, range: [2, 3],
    color: "#8a5a33", trim: "#f0dcbc",
    ability: power("pierce", "Piercing bolt", 3,
      "Range 2–4, and the bolt ignores terrain defence and avoid."),
    blurb: "Slow to reload, deadly from a hilltop.",
  }),
  warlord: archetype({
    glyph: "W", label: "Ash Warlord", weapon: "Cinder axe", boss: true,
    hp: 42, atk: 14, def: 5, spd: 6, mov: 4, range: [1, 1],
    color: "#8c2f26", trim: "#ffc9a8",
    ability: power("cleave", "Cinder cleave", 2,
      "One sweeping cut: every adjacent enemy takes 70% damage."),
    blurb: "The ember tyrant himself. Bring him down and the war ends.",
  }),
};

// ---- the party -----------------------------------------------------------
// Five heroes march through all three chapters; start tiles are per map.
const PARTY = [
  { name: "Ser Branna", cls: "knight", x: 1, y: 4 },
  { name: "Tomas", cls: "cavalier", x: 1, y: 6 },
  { name: "Wren", cls: "archer", x: 0, y: 3 },
  { name: "Cinder", cls: "mage", x: 0, y: 5 },
  { name: "Sister Alba", cls: "cleric", x: 0, y: 4 },
];

// ---- campaign chapters ---------------------------------------------------
// rows: 9 strings of 12 legend characters each.
// heroes: start tile per party member, in PARTY order.
// enemies / reinforcements: class, display name and spawn tile.
function foe(cls, name, x, y) {
  return { cls, name, x, y };
}
function wave(turn, units) {
  return { turn, units };
}

const CHAPTERS = [
  {
    id: "ford",
    name: "Map 1 · Ember Ford",
    short: "Ember Ford",
    objective: "Defeat every raider",
    intro: "Raiders hold the far bank of the ford. Take the bridge, claim the hills, and break them.",
    palette: { sky: "#f2c98a", ground: "#7d9b52", groundAlt: "#74934b", edge: "#5c7a3c" },
    rows: [ // river down the middle, two bridges, fort on the road
      "..F....~..F.", // north bank
      ".F...H.~.F..", // hill west, woods east
      "....H..~..V.", // village hut by the water
      "..F....B....", // upper bridge
      "....rr.rrrT.", // the old road meets the fort
      "..F....B....", // lower bridge
      "....H..~....", // southern hill
      ".F...H.~.F..", // mirrored approach
      "..F....~..F.", // south bank
    ],
    heroes: [[1, 4], [1, 6], [0, 3], [0, 5], [0, 4]],
    enemies: [
      foe("brute", "Ghor", 9, 4),
      foe("skirmisher", "Pell", 8, 2),
      foe("crossbow", "Marta", 10, 1),
      foe("hexer", "Vex", 10, 7),
      foe("brute", "Udo", 9, 6),
    ],
    reinforcements: [],
  },
  {
    id: "thornwood",
    name: "Map 2 · Thornwood Ambush",
    short: "Thornwood",
    objective: "Defeat every ambusher",
    intro: "The thornwood swallows the road whole. Cover is everywhere — for both sides. Mind the trees on turn 3.",
    palette: { sky: "#b8d0a0", ground: "#5f7f45", groundAlt: "#57763f", edge: "#425e30" },
    rows: [ // dense thornwood, one road snaking through
      "FFF..F..FFF.", // tree wall, north
      "F...FF...F..", // ambush pockets
      "..F....F..#.", // crag guards the east
      ".FF..rr...F.", // road bends in
      "....rrrr.FF.", // the road's middle stretch
      ".FF..rr...F.", // road bends out
      "..F....F..#.", // second crag
      "F...FF...F..", // more pockets
      "FFF..F..FFF.", // tree wall, south
    ],
    heroes: [[1, 4], [1, 6], [0, 3], [0, 5], [0, 4]],
    enemies: [
      foe("skirmisher", "Pell", 8, 2),
      foe("skirmisher", "Rook", 8, 6),
      foe("crossbow", "Marta", 10, 4),
      foe("hexer", "Vex", 9, 1),
      foe("brute", "Ghor", 9, 7),
      foe("brute", "Udo", 10, 0),
    ],
    reinforcements: [
      wave(3, [
        foe("skirmisher", "Sable", 11, 0),
        foe("skirmisher", "Thorn", 11, 8),
      ]),
    ],
  },
  {
    id: "keep",
    name: "Map 3 · The Ashen Keep",
    short: "Ashen Keep",
    objective: "Defeat the Ash Warlord",
    intro: "Lava moats the keep and the Warlord waits behind his fort walls. End him, and the ember war ends with him.",
    palette: { sky: "#e8a37c", ground: "#97835f", groundAlt: "#8b7957", edge: "#5f5138" },
    rows: [ // lava moat, twin bridges, the Warlord's fort
      "ss..LL...#T.", // ash, lava, crag, fort
      ".s..LL..ss..", // ash drifts east
      "..#.LL.s....", // crag west of the moat
      "....BB...F..", // upper bridge pair
      ".F.rrrrrrT..", // causeway to the fort
      "....BB...F..", // lower bridge pair
      "..#.LL.s....", // mirrored crag
      ".s..LL..ss..", // ash drifts again
      "ss..LL...#..", // south-east crag
    ],
    heroes: [[1, 4], [1, 6], [0, 3], [0, 5], [0, 4]],
    enemies: [
      foe("warlord", "Ash Warlord", 9, 4),
      foe("brute", "Ghor", 9, 3),
      foe("brute", "Udo", 9, 5),
      foe("hexer", "Vex", 10, 2),
      foe("crossbow", "Marta", 10, 6),
      foe("skirmisher", "Rook", 8, 4),
    ],
    reinforcements: [
      wave(4, [
        foe("skirmisher", "Sable", 11, 0),
        foe("hexer", "Mire", 11, 8),
      ]),
    ],
  },
];
