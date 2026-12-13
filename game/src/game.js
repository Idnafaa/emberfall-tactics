"use strict";
/*
 * Emberfall Tactics — state, alur giliran, pertarungan, AI musuh, input.
 *
 * Kampanye taktik tiga bab yang utuh: pimpin lima hero di grid 12×9,
 * baca ramalan duel sebelum menyerang, hemat kemampuan ber-cooldown,
 * dan jatuhkan Ash Warlord. Pembagian tugas antarberkas:
 *   data.js   — buku aturan statis (medan, arketipe, bab)
 *   audio.js  — musik dan efek yang disintesis
 *   render.js — semua gambar canvas (Painter)
 *   game.js   — berkas ini: aturan main dan interaksi
 */

const board = document.getElementById("game");
const g2 = board.getContext("2d");

// Kemajuan hero yang terbawa antar bab; nilai awalnya serba nol.
function freshProgress() {
  return PARTY.map(() => ({
    level: 1, xp: 0, bonusHp: 0, bonusAtk: 0, bonusDef: 0,
  }));
}

/*
 * Seluruh state permainan yang bisa berubah, dalam satu objek yang
 * dibaca Painter tiap frame. Layar yang mungkin: title, battle,
 * victory, defeat. Fase di dalam battle: player atau enemy.
 */
const S = {
  screen: "title",
  showHelp: false,
  mapIndex: 0,
  map: CHAPTERS[0],
  unlocked: 0, // bab terjauh yang terbuka di lembar judul
  units: [],
  turn: 1,
  phase: "player",
  selected: null, // hero yang sedang diperintah
  acting: null, // musuh yang sedang beraksi (cincin emas di pita)
  hover: null, // ubin di bawah kursor mouse
  hoverUnit: null,
  cursor: { x: 1, y: 4 }, // kursor keyboard
  moveTiles: null, // Map "x,y" -> node jangkauan gerak
  attackTiles: [],
  healTiles: [],
  abilityTiles: [],
  abilityMode: null, // "pierce" | "nova" saat memilih sasaran
  pathPreview: null,
  forecast: null, // ramalan duel yang sedang ditampilkan
  threatTiles: null, // Set "x,y" zona bahaya, bila overlay menyala
  showThreat: false,
  log: [],
  floaters: [], // teks melayang (damage, heal, level up)
  particles: [],
  projectiles: [],
  buttons: [], // diisi ulang Painter tiap frame
  banner: null,
  mouse: { x: -99, y: -99 },
  muted: false,
  animating: false, // true selama animasi berjalan; input dikunci
  speed: 1, // pengali kecepatan animasi (playtest menaikkannya)
  shakeUntil: 0,
  kills: 0,
  damageDealt: 0,
  nextId: 1,
  heroProgress: freshProgress(),
  progressAtMapStart: null, // salinan untuk tombol retry
};

/* ---------- singkatan grid ---------- */

const cellKey = (x, y) => x + "," + y;
const insideGrid = (x, y) => x >= 0 && y >= 0 && x < GRID_W && y < GRID_H;
const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
const groundChar = (x, y) => S.map.rows[y][x];
const groundAt = (x, y) => GROUND[groundChar(x, y)];
const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Unit hidup yang menempati ubin itu, atau null.
function occupant(x, y) {
  return S.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

// Semua unit hidup dari satu pihak, urutan spawn.
function aliveOn(side) {
  return S.units.filter((u) => u.alive && u.side === side);
}

/* ---------- umpan balik: log, spanduk, teks melayang, percik ---------- */

function note(line) {
  S.log.push(line);
  if (S.log.length > 40) S.log.shift();
}

function showBanner(text, sub, colour, ms) {
  const now = performance.now();
  S.banner = {
    text,
    sub: sub || "",
    color: colour || "#f0b95a",
    started: now,
    until: now + (ms || 1500),
  };
}

function popText(x, y, text, colour, size) {
  S.floaters.push({
    x, y, text,
    color: colour,
    size: size || 22,
    born: performance.now(),
    life: 1150,
  });
}

function sparks(x, y, colour, count, speed) {
  const total = count || 14;
  const pace = speed || 130;
  for (let i = 0; i < total; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = (0.4 + Math.random()) * pace;
    S.particles.push({
      x, y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity - 50,
      r: 2 + Math.random() * 3,
      color: colour,
      born: performance.now(),
      life: 480 + Math.random() * 380,
    });
  }
}

/* ---------- menyiapkan bab ---------- */

// Satu unit dari spesifikasinya; statistik dasar datang dari arketipe.
function spawnUnit(spec, side, mapIndex) {
  const arch = ARCHETYPES[spec.cls];
  const u = {
    id: S.nextId++,
    name: spec.name,
    cls: spec.cls,
    side,
    x: spec.x,
    y: spec.y,
    px: Painter.midX(spec.x),
    py: Painter.midY(spec.y),
    maxHp: arch.hp,
    hp: arch.hp,
    atk: arch.atk,
    def: arch.def,
    spd: arch.spd,
    mov: arch.mov,
    range: arch.range.slice(),
    level: 1,
    xp: 0,
    acted: false,
    moved: false,
    movedTiles: 0,
    extraMove: 0,
    cd: 0,
    alive: true,
    flashUntil: 0,
    bobSeed: Math.random() * 6.28,
    preMove: null,
  };
  if (side === "enemy" && mapIndex > 0) { // bab lanjutan memukul lebih keras
    u.maxHp += mapIndex * 3;
    u.hp = u.maxHp;
    if (mapIndex === 2) u.atk += 1;
  }
  return u;
}

// Kosongkan sisa pertempuran sebelumnya sebelum bab baru dimulai.
function resetBattleState() {
  S.units = [];
  S.nextId = 1;
  S.turn = 1;
  S.phase = "player";
  S.kills = 0;
  S.damageDealt = 0;
  S.log = [];
  S.floaters = [];
  S.particles = [];
  S.projectiles = [];
  S.selected = null;
  S.acting = null;
  S.forecast = null;
  S.abilityMode = null;
  S.threatTiles = null;
}

function loadChapter(mapIndex, freshCampaign) {
  if (freshCampaign) S.heroProgress = freshProgress();
  S.mapIndex = mapIndex;
  S.map = CHAPTERS[mapIndex];
  // Potret kemajuan saat bab dimulai, untuk mengembalikan keadaan retry.
  S.progressAtMapStart = JSON.parse(JSON.stringify(S.heroProgress));
  resetBattleState();

  PARTY.forEach((member, i) => {
    const [startX, startY] = S.map.heroes[i];
    const u = spawnUnit(
      { cls: member.cls, name: member.name, x: startX, y: startY },
      "player", mapIndex);
    const growth = S.heroProgress[i];
    u.level = growth.level;
    u.xp = growth.xp;
    u.maxHp += growth.bonusHp;
    u.hp = u.maxHp;
    u.atk += growth.bonusAtk;
    u.def += growth.bonusDef;
    u.heroIndex = i;
    S.units.push(u);
  });
  for (const spec of S.map.enemies) {
    S.units.push(spawnUnit(spec, "enemy", mapIndex));
  }

  S.screen = "battle";
  note(S.map.name + " — " + S.map.objective + ".");
  note("Click a hero, move on blue, strike on red.");
  showBanner(S.map.name.toUpperCase(), S.map.objective, "#f0b95a", 1900);
  AudioKit.cue("horn");
  pickUnit(aliveOn("player")[0]);
  syncDanger();
}

// Ingat pertumbuhan rombongan supaya bab berikutnya mewarisinya.
function stashPartyGrowth() {
  for (const u of S.units) {
    if (u.side !== "player" || u.heroIndex === undefined) continue;
    const base = ARCHETYPES[u.cls];
    S.heroProgress[u.heroIndex] = {
      level: u.level,
      xp: u.xp,
      bonusHp: u.maxHp - base.hp,
      bonusAtk: u.atk - base.atk,
      bonusDef: u.def - base.def,
    };
  }
}

/* ---------- gerak dan pita senjata ---------- */

const STEP_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/*
 * Dijkstra di atas biaya medan. Musuh menghalangi jalan; sekutu boleh
 * dilewati tetapi tidak boleh dijadikan tempat berhenti. Hasilnya Map
 * berkunci "x,y" berisi {x, y, cost, path} untuk tiap ubin tujuan.
 */
function floodReach(u, budget) {
  const origin = { x: u.x, y: u.y, cost: 0, path: [{ x: u.x, y: u.y }] };
  const best = new Map([[cellKey(u.x, u.y), origin]]);
  const frontier = [origin];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const current = frontier.shift();
    for (const [dx, dy] of STEP_DIRS) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      if (!insideGrid(nx, ny)) continue;
      const entryCost = groundAt(nx, ny).cost;
      if (!isFinite(entryCost)) continue;
      const blocker = occupant(nx, ny);
      if (blocker && blocker.side !== u.side) continue;
      const total = current.cost + entryCost;
      if (total > budget) continue;
      const key = cellKey(nx, ny);
      const known = best.get(key);
      if (!known || known.cost > total) {
        const node = {
          x: nx, y: ny, cost: total,
          path: current.path.concat([{ x: nx, y: ny }]),
        };
        best.set(key, node);
        frontier.push(node);
      }
    }
  }
  // Ubin yang ditempati unit lain bukan tujuan yang sah.
  for (const [key, node] of Array.from(best)) {
    const who = occupant(node.x, node.y);
    if (who && who !== u) best.delete(key);
  }
  return best;
}

// Pita jangkauan senjata dari sebuah ubin; bukit memanjangkan senjata
// jarak jauh sebanyak satu ubin.
function reachBand(u, fromX, fromY) {
  const atX = fromX === undefined ? u.x : fromX;
  const atY = fromY === undefined ? u.y : fromY;
  const lo = u.range[0];
  let hi = u.range[1];
  if (hi > 1 && groundChar(atX, atY) === "H") hi += 1;
  return [lo, hi];
}

// Unit hidup dari pihak tertentu yang berada di dalam pita senjata.
function unitsInBand(u, fromX, fromY, wantSide) {
  const [lo, hi] = reachBand(u, fromX, fromY);
  return S.units.filter((t) => {
    if (!t.alive || t.side !== wantSide) return false;
    const d = manhattan(fromX, fromY, t.x, t.y);
    return d >= lo && d <= hi;
  });
}

// Sekutu terluka yang bisa disembuhkan dari ubin itu (jangkauan 1–2).
function mendTargets(u, fromX, fromY) {
  if (!ARCHETYPES[u.cls].healer) return [];
  return S.units.filter((t) => {
    if (!t.alive || t.side !== u.side || t === u || t.hp >= t.maxHp) {
      return false;
    }
    const d = manhattan(fromX, fromY, t.x, t.y);
    return d >= 1 && d <= 2;
  });
}

// Tiap ubin yang bisa dicapai musuh lalu dipukulnya — overlay 👁.
function dangerZone() {
  const danger = new Set();
  for (const foe of aliveOn("enemy")) {
    const reach = floodReach(foe, foe.mov);
    const farthest = foe.range[1];
    for (const node of reach.values()) {
      const maxR = farthest > 1 && groundChar(node.x, node.y) === "H"
        ? farthest + 1 : farthest;
      for (let dx = -maxR; dx <= maxR; dx++) {
        const span = maxR - Math.abs(dx);
        for (let dy = -span; dy <= span; dy++) {
          const tx = node.x + dx;
          const ty = node.y + dy;
          if (insideGrid(tx, ty)) danger.add(cellKey(tx, ty));
        }
      }
    }
  }
  return danger;
}

function syncDanger() {
  S.threatTiles = S.showThreat ? dangerZone() : null;
}

/* ---------- matematika pertarungan ---------- */

/*
 * Satu pukulan dihitung: kekuatan penyerang (bonus bukit untuk senjata
 * jarak jauh, bonus terjangan cavalier), dikurangi zirah (sihir hanya
 * menembus separuhnya) dan perlindungan medan. Piercing melewati
 * perlindungan maupun avoid medan.
 */
function strikeMath(attacker, defender, opts) {
  const o = opts || {};
  const arch = ARCHETYPES[attacker.cls];
  let power = attacker.atk;
  if (attacker.range[1] > 1 && groundChar(attacker.x, attacker.y) === "H") {
    power += 1;
  }
  if (attacker.cls === "cavalier" && attacker.movedTiles >= 3 && !o.counter) {
    power += 3;
  }
  const armour = defender.def * (arch.magic ? 0.5 : 1);
  const cover = o.pierce ? 0 : groundAt(defender.x, defender.y).def;
  const dmg = Math.max(1, Math.round(power - armour - cover));
  const avoid = o.pierce ? 0 : groundAt(defender.x, defender.y).avoid;
  const hit = clampNum(92 + (attacker.spd - defender.spd) * 2 - avoid, 45, 100);
  const crit = clampNum(8 + Math.max(0, attacker.spd - defender.spd) * 2, 0, 35);
  return { dmg, hit, crit };
}

// Ramalan duel lengkap, termasuk serangan balasan bila masih terjangkau.
function buildForecast(attacker, defender, opts) {
  const strike = strikeMath(attacker, defender, opts);
  const canCounter = defender.alive &&
    unitsInBand(defender, defender.x, defender.y, attacker.side)
      .includes(attacker);
  const counterStrike = canCounter
    ? strikeMath(defender, attacker, { counter: true }) : null;
  return {
    attacker,
    defender,
    dmg: strike.dmg,
    hit: strike.hit,
    crit: strike.crit,
    lethal: strike.dmg >= defender.hp,
    counter: canCounter,
    counterDmg: counterStrike ? counterStrike.dmg : 0,
    counterHit: counterStrike ? counterStrike.hit : 0,
    pierce: !!(opts && opts.pierce),
  };
}

// XP hanya untuk hero yang masih hidup; tiap 100 XP naik satu level.
function awardXp(u, amount) {
  if (u.side !== "player" || !u.alive) return;
  u.xp += amount;
  while (u.xp >= 100) {
    u.xp -= 100;
    u.level += 1;
    u.maxHp += 3;
    u.hp = Math.min(u.maxHp, u.hp + 8);
    u.atk += 1;
    if (u.level % 2 === 0) u.def += 1;
    else u.spd += 1;
    popText(u.px, u.py - 58, "LEVEL UP! Lv" + u.level, "#f0b95a", 24);
    sparks(u.px, u.py - 10, "#f0b95a", 22, 150);
    AudioKit.cue("levelup");
    note(u.name + " reaches level " + u.level + "!");
  }
}

/* ---------- primitif animasi ---------- */

// Tween berbasis requestAnimationFrame; durasi dibagi kecepatan main.
function tween(ms, onFrame) {
  return new Promise((resolve) => {
    const started = performance.now();
    const duration = ms / S.speed;
    const stepFrame = (now) => {
      const t = clampNum((now - started) / duration, 0, 1);
      onFrame(t);
      if (t < 1) requestAnimationFrame(stepFrame);
      else resolve();
    };
    requestAnimationFrame(stepFrame);
  });
}

const pause = (ms) => tween(ms, () => {});
const easeInOut = (t) =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

// Berjalan menyusuri jalur ubin demi ubin dengan lompatan kecil.
async function walkPath(u, path) {
  AudioKit.cue("move");
  for (let i = 1; i < path.length; i++) {
    const fromX = u.px;
    const fromY = u.py;
    const toX = Painter.midX(path[i].x);
    const toY = Painter.midY(path[i].y);
    await tween(120, (t) => {
      const e = easeInOut(t);
      u.px = fromX + (toX - fromX) * e;
      u.py = fromY + (toY - fromY) * e - Math.sin(t * Math.PI) * 5;
    });
    u.x = path[i].x;
    u.y = path[i].y;
  }
  u.px = Painter.midX(u.x);
  u.py = Painter.midY(u.y);
}

// Animasi serangan: proyektil melengkung untuk jarak jauh, terjangan
// singkat untuk jarak dekat.
async function strikeAnim(attacker, defender) {
  const arch = ARCHETYPES[attacker.cls];
  const ranged = manhattan(attacker.x, attacker.y, defender.x, defender.y) > 1;
  if (ranged) {
    AudioKit.cue(arch.magic ? "magic" : "bow");
    const shot = {
      x: attacker.px + 14, y: attacker.py - 22, vx: 0, vy: 0,
      color: arch.magic ? "#ff9a4e" : "#f3e9d2",
    };
    S.projectiles.push(shot);
    const sx = shot.x;
    const sy = shot.y;
    const tx = defender.px;
    const ty = defender.py - 14;
    await tween(300, (t) => {
      shot.x = sx + (tx - sx) * t;
      shot.y = sy + (ty - sy) * t -
        Math.sin(t * Math.PI) * (arch.magic ? 6 : 34);
      shot.vx = (tx - sx) * 3.3;
      shot.vy = (ty - sy) * 3.3;
    });
    S.projectiles = S.projectiles.filter((q) => q !== shot);
  } else {
    AudioKit.cue("sword");
    const homeX = attacker.px;
    const homeY = attacker.py;
    const lungeX = (defender.px - homeX) * 0.34;
    const lungeY = (defender.py - homeY) * 0.34;
    await tween(170, (t) => {
      const e = Math.sin(t * Math.PI);
      attacker.px = homeX + lungeX * e;
      attacker.py = homeY + lungeY * e;
    });
    attacker.px = homeX;
    attacker.py = homeY;
  }
}

/* ---------- menyelesaikan luka dan penyembuhan ---------- */

// Terapkan damage; tangani kematian, hitungan kill, dan XP pembunuh.
function dealDamage(target, amount, source) {
  target.hp -= amount;
  target.flashUntil = performance.now() + 260;
  sparks(target.px, target.py - 16, "#e85d4f", 13, 140);
  if (source && source.side === "player") S.damageDealt += amount;
  if (target.hp > 0 || !target.alive) return;
  target.hp = 0;
  target.alive = false;
  sparks(target.px, target.py - 12, "#f3e9d2", 26, 180);
  popText(target.px, target.py - 56, "☠ " + target.name + " falls",
          "#ffb0a0", 20);
  AudioKit.cue("death");
  note(target.name + " (" + ARCHETYPES[target.cls].label + ") is defeated.");
  if (source && source.side === "player") {
    S.kills += 1;
    awardXp(source, 30);
  }
  if (S.selected === target) dropSelection();
}

// Satu pertukaran pukulan, termasuk serangan balasan sekali bila
// pembela selamat dan penyerang masih dalam jangkauan senjatanya.
async function exchangeBlows(attacker, defender, opts) {
  const o = opts || {};
  const strike = strikeMath(attacker, defender, o);
  await strikeAnim(attacker, defender);
  if (Math.random() * 100 >= strike.hit) {
    popText(defender.px, defender.py - 58, "MISS", "#c9b896", 22);
    AudioKit.cue("miss");
    note(attacker.name + " misses " + defender.name + ".");
    awardXp(attacker, 4);
    return;
  }
  const crit = Math.random() * 100 < strike.crit;
  const dmg = crit ? Math.round(strike.dmg * 1.6) : strike.dmg;
  popText(defender.px, defender.py - 58,
          (crit ? "CRIT " : "") + "-" + dmg,
          crit ? "#ffd23e" : "#ffffff", crit ? 28 : 24);
  AudioKit.cue(crit ? "crit" : "hurt");
  if (dmg >= 12 || crit) S.shakeUntil = performance.now() + 300;
  note(attacker.name + " hits " + defender.name + " for " + dmg +
       (crit ? " (crit!)" : "") + ".");
  dealDamage(defender, dmg, attacker);
  awardXp(attacker, 12);
  await pause(280);
  const canAnswer = !o.noCounter && defender.alive &&
    unitsInBand(defender, defender.x, defender.y, attacker.side)
      .includes(attacker);
  if (canAnswer) {
    note(defender.name + " counterattacks!");
    await exchangeBlows(defender, attacker, { counter: true, noCounter: true });
  }
}

async function mendAlly(healer, target, amount) {
  AudioKit.cue("heal");
  sparks(target.px, target.py - 18, "#6fce62", 18, 90);
  const healed = Math.min(amount, target.maxHp - target.hp);
  target.hp += healed;
  popText(target.px, target.py - 58, "+" + healed + " HP", "#8fe87f", 23);
  note(healer.name + " heals " + target.name + " for " + healed + " HP.");
  awardXp(healer, 15);
  await pause(380);
}

// True bila pertempuran baru saja berakhir (lembar hasil sudah naik).
function settleBattle() {
  if (S.screen !== "battle") return true;
  const boss = S.units.find((u) => ARCHETYPES[u.cls].boss);
  const foesGone = aliveOn("enemy").length === 0 || (boss && !boss.alive);
  if (foesGone) {
    S.screen = "victory";
    S.unlocked = Math.max(S.unlocked,
                          Math.min(CHAPTERS.length - 1, S.mapIndex + 1));
    stashPartyGrowth();
    showBanner("VICTORY!", S.map.objective + " — done.", "#f0b95a", 2200);
    AudioKit.cue("victory");
    note("Victory on " + S.map.short + " in " + S.turn + " turns.");
    return true;
  }
  if (aliveOn("player").length === 0) {
    S.screen = "defeat";
    showBanner("DEFEAT", "Your heroes have fallen.", "#e85d4f", 2200);
    AudioKit.cue("defeat");
    return true;
  }
  return false;
}

/* ---------- pilihan dan perintah hero ---------- */

function dropSelection() {
  S.selected = null;
  S.moveTiles = null;
  S.attackTiles = [];
  S.healTiles = [];
  S.abilityTiles = [];
  S.abilityMode = null;
  S.forecast = null;
  S.pathPreview = null;
}

// Hitung ulang ubin gerak/serang/sembuh untuk hero terpilih.
function syncSelectionTiles() {
  const u = S.selected;
  if (!u) {
    dropSelection();
    return;
  }
  const budget = u.extraMove > 0 ? u.extraMove : u.mov;
  S.moveTiles = (!u.moved || u.extraMove > 0) ? floodReach(u, budget) : null;
  if (S.moveTiles) S.moveTiles.delete(cellKey(u.x, u.y));
  const asTiles = (units) => units.map((t) => ({ x: t.x, y: t.y, unit: t }));
  S.attackTiles = u.acted ? [] : asTiles(unitsInBand(u, u.x, u.y, "enemy"));
  S.healTiles = u.acted ? [] : asTiles(mendTargets(u, u.x, u.y));
  S.forecast = null;
  S.pathPreview = null;
}

function pickUnit(u) {
  if (!u || !u.alive) {
    dropSelection();
    return;
  }
  S.selected = u;
  S.abilityMode = null;
  S.abilityTiles = [];
  S.cursor = { x: u.x, y: u.y };
  syncSelectionTiles();
  AudioKit.cue("select");
}

// Hero berikutnya yang belum bertindak, berputar dari awal bila perlu.
function nextReadyHero(after) {
  const ready = aliveOn("player").filter((u) => !u.acted);
  if (!ready.length) return null;
  if (!after) return ready[0];
  return ready.find((u) => u.id > after.id) || ready[0];
}

// Akhiri aktivasi hero: tandai selesai, periksa akhir pertempuran,
// lalu serahkan kendali ke hero berikutnya yang masih siap.
function closeActivation(u) {
  u.acted = true;
  u.extraMove = 0;
  dropSelection();
  syncDanger();
  if (settleBattle()) return;
  const next = nextReadyHero(u);
  if (next) pickUnit(next);
  else note("All heroes have acted — press END TURN (E).");
}

async function heroMove(u, node) {
  S.animating = true;
  if (!u.moved) u.preMove = { x: u.x, y: u.y };
  const steps = node.path.length - 1;
  await walkPath(u, node.path);
  u.movedTiles += steps;
  if (u.extraMove > 0) u.extraMove = 0;
  else u.moved = true;
  if (groundChar(u.x, u.y) === "L") { // berhenti di lava itu membakar
    popText(u.px, u.py - 58, "🔥 -3 lava", "#ff9a4e", 20);
    note(u.name + " is scorched by lava (-3 HP).");
    dealDamage(u, 3, null);
    await pause(300);
    if (!u.alive) {
      S.animating = false;
      closeActivation(u);
      return;
    }
  }
  S.animating = false;
  syncSelectionTiles();
  const foes = S.attackTiles.length;
  const heals = S.healTiles.length;
  const tail = foes
    ? " — " + foes + " target" + (foes > 1 ? "s" : "") + " in range."
    : heals ? " — an ally needs healing." : ".";
  note(u.name + " moves to " + groundAt(u.x, u.y).name.toLowerCase() + tail);
}

async function heroAttack(u, defender, opts) {
  S.animating = true;
  S.forecast = null;
  await exchangeBlows(u, defender, opts);
  S.animating = false;
  closeActivation(u);
}

// Cleave bersama untuk hero dan musuh: semua lawan bersebelahan
// menerima 70% damage pukulan biasa.
async function cleaveAround(u, victims, sparkColour, popColour, waitMs) {
  AudioKit.cue("sword");
  sparks(u.px, u.py - 14, sparkColour, 20, 190);
  await pause(waitMs);
  for (const foe of victims) {
    const dmg = Math.max(1, Math.round(strikeMath(u, foe).dmg * 0.7));
    popText(foe.px, foe.py - 58, "-" + dmg, popColour, 23);
    dealDamage(foe, dmg, u);
  }
}

// Ledakan nova pada sebuah ubin: unit lawan di ubin itu dan tetangganya
// menerima damage sihir tetap yang dikurangi separuh DEF.
async function novaBlast(u, tile, victims, colour, icon, popColour) {
  const cx = Painter.midX(tile.x);
  const cy = Painter.midY(tile.y);
  sparks(cx, cy - 10, colour, 42, 240);
  sparks(cx, cy - 10, "#ffd23e", 24, 160);
  S.shakeUntil = performance.now() + 340;
  await pause(320);
  for (const foe of victims) {
    const dmg = Math.max(3, 8 - Math.floor(foe.def / 2));
    popText(foe.px, foe.py - 58, icon + " -" + dmg, popColour, 23);
    dealDamage(foe, dmg, u);
  }
}

async function heroPower(u, targetTile) {
  const power = ARCHETYPES[u.cls].ability;
  S.animating = true;
  S.abilityMode = null;
  S.abilityTiles = [];
  u.cd = power.cd;
  note(u.name + " uses " + power.name + "!");
  switch (power.id) {
    case "cleave": {
      const foes = aliveOn("enemy")
        .filter((t) => manhattan(u.x, u.y, t.x, t.y) === 1);
      await cleaveAround(u, foes, "#ffd23e", "#ffd23e", 260);
      awardXp(u, 14);
      await pause(340);
      S.animating = false;
      closeActivation(u);
      break;
    }
    case "gallop": {
      u.extraMove = 4;
      popText(u.px, u.py - 58, "🐎 Gallop!", "#f0b95a", 21);
      AudioKit.cue("horn");
      await pause(220);
      S.animating = false;
      syncSelectionTiles();
      break;
    }
    case "radiance": {
      const allies = aliveOn("player").filter((t) =>
        manhattan(u.x, u.y, t.x, t.y) <= 2 && t.hp < t.maxHp);
      for (const ally of allies) await mendAlly(u, ally, 8);
      if (!allies.length) {
        popText(u.px, u.py - 58, "✦ Radiance", "#ffe9bd", 20);
        await pause(300);
      }
      S.animating = false;
      closeActivation(u);
      break;
    }
    case "nova": {
      AudioKit.cue("nova");
      const foes = aliveOn("enemy").filter((t) =>
        manhattan(targetTile.x, targetTile.y, t.x, t.y) <= 1);
      await novaBlast(u, targetTile, foes, "#ff8a3e", "🔥", "#ff9a4e");
      awardXp(u, 14);
      await pause(340);
      S.animating = false;
      closeActivation(u);
      break;
    }
    case "pierce": {
      const defender = occupant(targetTile.x, targetTile.y);
      S.animating = false;
      if (defender) await heroAttack(u, defender, { pierce: true });
      break;
    }
    default:
      S.animating = false;
      break;
  }
}

// Kemampuan bersasaran memasang pemilih ubin emas; sisanya langsung jalan.
function primePower(u) {
  const power = ARCHETYPES[u.cls].ability;
  if (power.id === "pierce") {
    S.abilityMode = "pierce";
    S.abilityTiles = aliveOn("enemy")
      .filter((t) => {
        const d = manhattan(u.x, u.y, t.x, t.y);
        return d >= 2 && d <= 4;
      })
      .map((t) => ({ x: t.x, y: t.y, unit: t }));
    if (!S.abilityTiles.length) {
      note("No enemy at range 2–4 for " + power.name + ".");
      S.abilityMode = null;
      AudioKit.cue("error");
    }
  } else if (power.id === "nova") {
    S.abilityMode = "nova";
    S.abilityTiles = [];
    for (let x = 0; x < GRID_W; x++) {
      for (let y = 0; y < GRID_H; y++) {
        const d = manhattan(u.x, u.y, x, y);
        if (d >= 1 && d <= 2) S.abilityTiles.push({ x, y });
      }
    }
  } else {
    heroPower(u, null);
  }
}

/* ---------- AI musuh ---------- */

/*
 * Tiap musuh menilai semua ubin yang bisa dicapainya: damage yang
 * diharapkan dan nilai membunuh, seberapa berharga sasarannya (penyembuh
 * dan mage didahulukan), serangan balasan yang akan diterimanya,
 * perlindungan medan, dan — bila tidak ada yang terjangkau — sekadar
 * memperpendek jarak. Boss menahan posisi di giliran-giliran awal.
 */
function enemyPlan(u) {
  const heroes = aliveOn("player");
  if (!heroes.length) return null;
  const reach = floodReach(u, u.mov);
  const nearestHero = Math.min.apply(null,
    heroes.map((h) => manhattan(u.x, u.y, h.x, h.y)));
  const bossHolding = ARCHETYPES[u.cls].boss && S.turn < 3 && nearestHero > 5;
  let best = null;
  const consider = (node, target, score) => {
    if (!best || score > best.score) best = { node, target, score };
  };
  for (const node of reach.values()) {
    const ground = groundAt(node.x, node.y);
    const cover = ground.def * 2.6 + ground.avoid * 0.16;
    const lavaPenalty = groundChar(node.x, node.y) === "L" ? 16 : 0;
    const targets = unitsInBand(u, node.x, node.y, "player");
    if (targets.length && !bossHolding) {
      for (const t of targets) {
        // Nilai pukulannya seolah sudah berdiri di ubin tujuan.
        const homeX = u.x;
        const homeY = u.y;
        u.x = node.x;
        u.y = node.y;
        const strike = strikeMath(u, t);
        const counterRisk =
          unitsInBand(t, t.x, t.y, "enemy").includes(u)
            ? strikeMath(t, u, { counter: true }).dmg * 0.75 : 0;
        u.x = homeX;
        u.y = homeY;
        let score = strike.dmg * (strike.hit / 100) * 3 +
                    cover - lavaPenalty - counterRisk;
        if (strike.dmg >= t.hp) score += 46; // amankan bunuhnya
        if (ARCHETYPES[t.cls].healer) score += 17; // buru penyembuhnya
        if (t.cls === "mage" || t.cls === "archer") score += 11;
        score += (1 - t.hp / t.maxHp) * 15; // selesaikan yang terluka
        if (u.cd <= 0 && ARCHETYPES[u.cls].ability.id === "cleave") {
          const adjacent = heroes.filter((h) =>
            manhattan(node.x, node.y, h.x, h.y) === 1).length;
          if (adjacent >= 2) score += 20;
        }
        consider(node, t, score);
      }
    } else {
      const nearest = Math.min.apply(null,
        heroes.map((h) => manhattan(node.x, node.y, h.x, h.y)));
      let score = -nearest * 4.2 + cover - lavaPenalty - node.cost * 0.15;
      if (bossHolding) score = -manhattan(node.x, node.y, u.x, u.y) * 6 + cover;
      consider(node, null, score);
    }
  }
  return best;
}

// Ubin ledakan nova musuh: gugus hero terpadat dalam jangkauan 1–2,
// hanya bila mengenai sekurang-kurangnya dua hero.
function densestBlastTile(u) {
  let blastTile = null;
  let blastCount = 1;
  for (let x = 0; x < GRID_W; x++) {
    for (let y = 0; y < GRID_H; y++) {
      const d = manhattan(u.x, u.y, x, y);
      if (d > 2 || d < 1) continue;
      const n = aliveOn("player")
        .filter((t) => manhattan(x, y, t.x, t.y) <= 1).length;
      if (n > blastCount) {
        blastCount = n;
        blastTile = { x, y };
      }
    }
  }
  return blastTile;
}

async function enemyActivation(u) {
  S.acting = u;
  const plan = enemyPlan(u);
  if (!plan) return;
  if (plan.node.x !== u.x || plan.node.y !== u.y) {
    await walkPath(u, plan.node.path);
    u.moved = true;
    u.movedTiles = plan.node.path.length - 1;
    if (groundChar(u.x, u.y) === "L") {
      dealDamage(u, 3, null);
      await pause(260);
      if (!u.alive) return;
    }
  }
  const power = ARCHETYPES[u.cls].ability;
  const heroesBeside = () => aliveOn("player")
    .filter((t) => manhattan(u.x, u.y, t.x, t.y) === 1);
  if (u.cd <= 0 && power.id === "cleave" && heroesBeside().length >= 2) {
    u.cd = power.cd;
    note(u.name + " uses " + power.name + "!");
    await cleaveAround(u, heroesBeside(), "#ff8a6a", "#ffb0a0", 280);
    await pause(360);
  } else if (u.cd <= 0 && power.id === "nova") {
    const blastTile = densestBlastTile(u);
    if (blastTile) {
      u.cd = power.cd;
      note(u.name + " uses " + power.name + "!");
      AudioKit.cue("nova");
      sparks(Painter.midX(blastTile.x), Painter.midY(blastTile.y) - 10,
             "#c88aff", 38, 230);
      S.shakeUntil = performance.now() + 320;
      await pause(320);
      const caught = aliveOn("player")
        .filter((t) => manhattan(blastTile.x, blastTile.y, t.x, t.y) <= 1);
      for (const foe of caught) {
        const dmg = Math.max(3, 8 - Math.floor(foe.def / 2));
        popText(foe.px, foe.py - 58, "✦ -" + dmg, "#d8a8ff", 23);
        dealDamage(foe, dmg, u);
      }
      await pause(360);
    } else if (plan.target && plan.target.alive) {
      await exchangeBlows(u, plan.target);
    }
  } else if (plan.target && plan.target.alive) {
    const pierce = u.cd <= 0 && power.id === "pierce" &&
                   groundAt(plan.target.x, plan.target.y).def >= 2;
    if (pierce) {
      u.cd = power.cd;
      note(u.name + " uses " + power.name + "!");
    }
    await exchangeBlows(u, plan.target, { pierce });
  }
  u.acted = true;
  S.acting = null;
}

// Pasukan bantuan yang dijadwalkan giliran ini masuk ke medan.
async function spawnReinforcements() {
  for (const reinforcement of S.map.reinforcements) {
    if (reinforcement.turn !== S.turn) continue;
    for (const spec of reinforcement.units) {
      if (!occupant(spec.x, spec.y)) {
        const u = spawnUnit(spec, "enemy", S.mapIndex);
        S.units.push(u);
        sparks(u.px, u.py - 14, "#e85d4f", 18, 150);
      }
    }
    showBanner("REINFORCEMENTS!", "More enemies pour onto the field.",
               "#e85d4f", 1600);
    AudioKit.cue("enemyHorn");
    note("Enemy reinforcements arrive!");
    await pause(1100);
  }
}

// Giliran hero baru: reset bendera, kurangi cooldown, benteng menyembuhkan.
function beginHeroTurn() {
  for (const u of S.units) {
    u.acted = false;
    u.moved = false;
    u.movedTiles = 0;
    u.extraMove = 0;
    u.preMove = null;
    if (u.cd > 0) u.cd -= 1;
    if (u.alive && groundChar(u.x, u.y) === "T" && u.hp < u.maxHp) {
      u.hp = Math.min(u.maxHp, u.hp + 4);
      popText(u.px, u.py - 56, "+4 fort", "#8fe87f", 17);
    }
  }
  S.phase = "player";
  S.animating = false;
  showBanner("YOUR TURN", "Turn " + S.turn + " — " + S.map.objective,
             "#57a7e8", 1250);
  AudioKit.cue("horn");
  syncDanger();
  const first = nextReadyHero(null);
  if (first) pickUnit(first);
}

async function enemyPhase() {
  S.phase = "enemy";
  S.animating = true;
  dropSelection();
  showBanner("ENEMY TURN", "Hold the line!", "#e85d4f", 1300);
  AudioKit.cue("enemyHorn");
  await pause(950);
  const order = aliveOn("enemy")
    .sort((a, b) => b.spd - a.spd || a.id - b.id);
  for (const u of order) {
    if (!u.alive || S.screen !== "battle") continue;
    await enemyActivation(u);
    await pause(160);
    if (settleBattle()) {
      S.animating = false;
      return;
    }
  }
  // Bantuan masuk saat giliran hero berikutnya dimulai.
  S.turn += 1;
  await spawnReinforcements();
  beginHeroTurn();
}

function passTurn() {
  if (S.phase !== "player" || S.animating || S.screen !== "battle") return;
  AudioKit.cue("click");
  enemyPhase();
}

/* ---------- input ---------- */

// Posisi pointer dalam koordinat canvas 1280×720, berapa pun ukuran tampilnya.
function pointerPos(evt) {
  const rect = board.getBoundingClientRect();
  return {
    x: (evt.clientX - rect.left) * (1280 / rect.width),
    y: (evt.clientY - rect.top) * (720 / rect.height),
  };
}

function cellAtPointer(p) {
  const x = Math.floor((p.x - ORIGIN_X) / CELL);
  const y = Math.floor((p.y - ORIGIN_Y) / CELL);
  return insideGrid(x, y) ? { x, y } : null;
}

// Aksi tombol panel dan lembar; id-nya didaftarkan Painter saat menggambar.
function onButton(id) {
  AudioKit.wake();
  switch (id) {
    case "start":
      AudioKit.cue("horn");
      loadChapter(0, true);
      break;
    case "help":
      S.showHelp = true;
      AudioKit.cue("click");
      break;
    case "closehelp":
      S.showHelp = false;
      AudioKit.cue("click");
      break;
    case "mute":
      S.muted = AudioKit.flipMute();
      break;
    case "endturn":
      passTurn();
      break;
    case "threat":
      S.showThreat = !S.showThreat;
      syncDanger();
      AudioKit.cue("click");
      break;
    case "wait":
      if (S.selected) {
        note(S.selected.name + " waits.");
        closeActivation(S.selected);
      }
      break;
    case "undo": {
      const u = S.selected;
      if (u && u.preMove && !u.acted) {
        u.x = u.preMove.x;
        u.y = u.preMove.y;
        u.px = Painter.midX(u.x);
        u.py = Painter.midY(u.y);
        u.moved = false;
        u.movedTiles = 0;
        u.preMove = null;
        syncSelectionTiles();
        AudioKit.cue("cancel");
      }
      break;
    }
    case "ability": {
      const u = S.selected;
      if (u && u.cd <= 0 && u.moved && !u.acted) primePower(u);
      break;
    }
    case "nextmap":
      AudioKit.cue("horn");
      loadChapter(S.mapIndex + 1, false);
      break;
    case "retry":
      S.heroProgress = JSON.parse(JSON.stringify(S.progressAtMapStart));
      loadChapter(S.mapIndex, false);
      break;
    case "restartcampaign":
      S.screen = "title";
      break;
    case "title":
      S.screen = "title";
      dropSelection();
      break;
    default:
      if (id.indexOf("map") === 0) {
        const chapter = Number(id.slice(3));
        AudioKit.cue("horn");
        loadChapter(chapter, chapter === 0);
      }
      break;
  }
}

// Klik pada ubin papan: sasaran kemampuan, serang, sembuh, tunggu,
// bergerak, atau memilih hero lain — urutan pemeriksaannya penting.
async function onCellClick(cell) {
  if (S.screen !== "battle" || S.phase !== "player" || S.animating) return;
  S.cursor = { x: cell.x, y: cell.y };
  const clicked = occupant(cell.x, cell.y);
  const u = S.selected;
  const tileHere = (tiles) =>
    tiles.find((t) => t.x === cell.x && t.y === cell.y);

  if (S.abilityMode && u) {
    const hit = tileHere(S.abilityTiles);
    if (hit) {
      await heroPower(u, hit);
      return;
    }
    S.abilityMode = null;
    S.abilityTiles = [];
    AudioKit.cue("cancel");
    return;
  }
  if (u && !u.acted) {
    const foe = tileHere(S.attackTiles);
    if (foe) {
      await heroAttack(u, foe.unit);
      return;
    }
    const ally = tileHere(S.healTiles);
    if (ally) {
      S.animating = true;
      await mendAlly(u, ally.unit, ARCHETYPES[u.cls].heal);
      S.animating = false;
      closeActivation(u);
      return;
    }
    if (clicked === u && u.moved) {
      note(u.name + " waits.");
      closeActivation(u);
      return;
    }
    if (S.moveTiles && S.moveTiles.has(cellKey(cell.x, cell.y))) {
      await heroMove(u, S.moveTiles.get(cellKey(cell.x, cell.y)));
      return;
    }
  }
  if (clicked && clicked.side === "player" && !clicked.acted) {
    pickUnit(clicked);
    return;
  }
  if (clicked) {
    S.hoverUnit = clicked;
    AudioKit.cue("cursor");
    return;
  }
  AudioKit.cue("error");
}

// Gerakan mouse memperbarui hover, pratinjau jalur, dan ramalan duel.
board.addEventListener("mousemove", (evt) => {
  const p = pointerPos(evt);
  S.mouse = p;
  const cell = cellAtPointer(p);
  S.hover = cell;
  S.hoverUnit = cell ? occupant(cell.x, cell.y) : null;
  S.pathPreview = null;
  S.forecast = null;
  if (!cell || !S.selected || S.phase !== "player" || S.animating) return;
  if (S.moveTiles && S.moveTiles.has(cellKey(cell.x, cell.y))) {
    S.pathPreview = S.moveTiles.get(cellKey(cell.x, cell.y)).path;
  }
  if (!S.abilityMode) {
    const foe = S.attackTiles.find((t) => t.x === cell.x && t.y === cell.y);
    if (foe) S.forecast = buildForecast(S.selected, foe.unit);
  }
  if (S.abilityMode === "pierce") {
    const shot = S.abilityTiles.find((t) => t.x === cell.x && t.y === cell.y);
    if (shot) {
      S.forecast = buildForecast(S.selected, shot.unit, { pierce: true });
    }
  }
});

// Klik: tombol paling atas yang kena menang; selain itu ubin papan.
board.addEventListener("click", (evt) => {
  AudioKit.wake();
  const p = pointerPos(evt);
  const inside = (b) =>
    p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
  if (S.showHelp) {
    const closer = S.buttons.find((b) => b.id === "closehelp" && inside(b));
    if (closer) onButton(closer.id);
    return;
  }
  for (let i = S.buttons.length - 1; i >= 0; i--) {
    if (inside(S.buttons[i])) {
      onButton(S.buttons[i].id);
      return;
    }
  }
  const cell = cellAtPointer(p);
  if (cell) onCellClick(cell);
});

const CURSOR_STEPS = {
  arrowup: [0, -1], w: [0, -1],
  arrowdown: [0, 1], s: [0, 1],
  arrowleft: [-1, 0], a: [-1, 0],
  arrowright: [1, 0], d: [1, 0],
};

window.addEventListener("keydown", (evt) => {
  const k = evt.key.toLowerCase();
  if (k === "tab") {
    evt.preventDefault();
    if (S.screen === "battle" && S.phase === "player" && !S.animating) {
      const next = nextReadyHero(S.selected);
      if (next) pickUnit(next);
    }
    return;
  }
  if (k === "m") {
    S.muted = AudioKit.flipMute();
    return;
  }
  if (k === "h") {
    S.showHelp = !S.showHelp;
    return;
  }
  if (S.showHelp) {
    if (k === "escape") S.showHelp = false;
    return;
  }
  if (S.screen === "title") {
    if (k === "enter" || k === " ") {
      AudioKit.wake();
      loadChapter(0, true);
    }
    return;
  }
  if (S.screen !== "battle") return;
  if (CURSOR_STEPS[k]) {
    evt.preventDefault();
    S.cursor.x = clampNum(S.cursor.x + CURSOR_STEPS[k][0], 0, GRID_W - 1);
    S.cursor.y = clampNum(S.cursor.y + CURSOR_STEPS[k][1], 0, GRID_H - 1);
    S.hover = { x: S.cursor.x, y: S.cursor.y };
    S.hoverUnit = occupant(S.cursor.x, S.cursor.y);
    AudioKit.cue("cursor");
  } else if (k === "enter" || k === " ") {
    evt.preventDefault();
    AudioKit.wake();
    onCellClick({ x: S.cursor.x, y: S.cursor.y });
  } else if (k === "e") {
    passTurn();
  } else if (k === "t") {
    S.showThreat = !S.showThreat;
    syncDanger();
  } else if (k === "escape") {
    if (S.abilityMode) {
      S.abilityMode = null;
      S.abilityTiles = [];
    } else {
      dropSelection();
    }
    AudioKit.cue("cancel");
  } else if (["1", "2", "3", "4", "5"].includes(k)) {
    const hero = aliveOn("player")[Number(k) - 1];
    if (hero && !hero.acted && S.phase === "player") pickUnit(hero);
  }
});

/* ---------- loop utama ---------- */

function tick(now) {
  const dt = 1 / 60;
  S.particles = S.particles.filter((p) => now - p.born < p.life);
  for (const p of S.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 260 * dt;
  }
  S.floaters = S.floaters.filter((f) => now - f.born < f.life);
  Painter.frame(g2, S, now);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/*
 * Kait kecil untuk playtest otomatis: baca state, lompat ke bab,
 * ubah kecepatan animasi. Tidak ada yang bisa dicapai dari mouse atau
 * keyboard di sini, jadi permainan manusia tidak terpengaruh.
 */
window.EMBERFALL = {
  G: S,
  S,
  startMap: loadChapter,
  loadChapter,
  tileCenter: (x, y) => [Painter.midX(x), Painter.midY(y)],
  setSpeed: (s) => { S.speed = s; },
  summary: () => ({
    screen: S.screen,
    map: S.mapIndex,
    turn: S.turn,
    phase: S.phase,
    heroes: aliveOn("player").map((u) =>
      ({ name: u.name, hp: u.hp, x: u.x, y: u.y, acted: u.acted })),
    enemies: aliveOn("enemy").map((u) =>
      ({ name: u.name, hp: u.hp, x: u.x, y: u.y })),
    selected: S.selected ? S.selected.name : null,
    moveTiles: S.moveTiles ? S.moveTiles.size : 0,
    attackTiles: S.attackTiles.length,
  }),
};
