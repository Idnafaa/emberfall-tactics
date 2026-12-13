"use strict";
/*
 * Emberfall Tactics — the painter.
 *
 * Everything on screen is drawn from canvas shapes: terrain tiles,
 * unit figures with class gear, range overlays, the command panel,
 * the speed ribbon, and the title / help / result sheets. There are
 * no image assets anywhere in the game.
 */

const Painter = (() => {
  // Palette shared by every panel and label.
  const PARCHMENT = "#f3e9d2";
  const FADED = "#c9b896";
  const PANEL_FILL = "rgba(38,29,20,0.94)";
  const PANEL_RIM = "rgba(255,190,110,0.35)";
  const EMBER_GOLD = "#f0b95a";
  const ALLY_BLUE = "#57a7e8";
  const FOE_RED = "#e85d4f";
  const MEND_GREEN = "#6fce62";

  // ---- small drawing helpers ---------------------------------------------
  function roundedPath(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function ink(g, str, x, y, size, colour, align, weight, family) {
    g.font = (weight || "") + " " + size + "px " + (family || "Georgia, serif");
    g.fillStyle = colour || PARCHMENT;
    g.textAlign = align || "left";
    g.textBaseline = "alphabetic";
    g.fillText(str, x, y);
  }

  // Word-wrap a paragraph; returns the y of its last line.
  function inkWrapped(g, str, x, y, maxWidth, size, colour, lineHeight) {
    g.font = size + "px Georgia, serif";
    const step = lineHeight || size + 4;
    let line = "";
    let cursorY = y;
    for (const word of String(str).split(" ")) {
      const trial = line ? line + " " + word : word;
      if (line && g.measureText(trial).width > maxWidth) {
        ink(g, line, x, cursorY, size, colour);
        cursorY += step;
        line = word;
      } else {
        line = trial;
      }
    }
    if (line) ink(g, line, x, cursorY, size, colour);
    return cursorY;
  }

  // Stable pseudo-random per tile, so decoration never shimmers.
  function tileNoise(x, y, salt) {
    let n = (x * 374761393 + y * 668265263 + (salt || 0) * 2246822519) >>> 0;
    n = (n ^ (n >> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >> 16)) >>> 0) / 4294967295;
  }

  const cellLeft = (x) => ORIGIN_X + x * CELL;
  const cellTop = (y) => ORIGIN_Y + y * CELL;
  const midX = (x) => cellLeft(x) + CELL / 2;
  const midY = (y) => cellTop(y) + CELL / 2;

  // ---- backdrop ------------------------------------------------------------
  function backdrop(g, now) {
    const wash = g.createLinearGradient(0, 0, 0, 720);
    wash.addColorStop(0, "#241a12");
    wash.addColorStop(0.55, "#1b130d");
    wash.addColorStop(1, "#120d09");
    g.fillStyle = wash;
    g.fillRect(0, 0, 1280, 720);
    // Ember motes drifting up through the dark.
    for (let i = 0; i < 42; i++) {
      const mx = (tileNoise(i, 7, 3) * 1280 + now * 0.008 * (1 + tileNoise(i, 1))) % 1280;
      const my = 720 - ((tileNoise(i, 9, 5) * 720 + now * 0.02 * (0.5 + tileNoise(i, 2))) % 720);
      const green = 150 + Math.floor(tileNoise(i, 3) * 70);
      const alpha = 0.10 + tileNoise(i, 4) * 0.22;
      g.fillStyle = "rgba(255," + green + ",70," + alpha + ")";
      g.beginPath();
      g.arc(mx, my, 1.4 + tileNoise(i, 6) * 1.8, 0, Math.PI * 2);
      g.fill();
    }
  }

  // ---- terrain tiles ---------------------------------------------------------
  function paintGround(g, S, x, y, now) {
    const kind = S.map.rows[y][x];
    const pal = S.map.palette;
    const px = cellLeft(x);
    const py = cellTop(y);
    const checker = (x + y) % 2 === 0;

    let base = checker ? pal.ground : pal.groundAlt;
    if (kind === "~") base = "#2e6b8a";
    else if (kind === "L") base = "#5a2418";
    else if (kind === "s") base = checker ? "#a08a64" : "#97815e";
    else if (kind === "r" || kind === "B") base = checker ? "#9a8461" : "#8f7a58";
    else if (kind === "T") base = "#8d8578";
    g.fillStyle = base;
    g.fillRect(px, py, CELL, CELL);

    // Speckled texture + a lit top edge, same on every tile.
    g.fillStyle = "rgba(0,0,0,0.10)";
    for (let i = 0; i < 5; i++) {
      g.fillRect(px + 6 + tileNoise(x, y, i) * 56,
                 py + 6 + tileNoise(x, y, i + 9) * 56, 3, 2);
    }
    g.fillStyle = "rgba(255,255,255,0.05)";
    g.fillRect(px, py, CELL, 2);

    switch (kind) {
      case "F": { // thornwood pines
        for (let i = 0; i < 3; i++) {
          const tx = px + 16 + i * 19 + tileNoise(x, y, i + 20) * 6;
          const ty = py + 52 - (i % 2) * 14;
          g.fillStyle = "#4a3520";
          g.fillRect(tx - 2, ty - 12, 4, 14);
          g.fillStyle = i % 2 ? "#2f5d33" : "#386b3a";
          g.beginPath();
          g.moveTo(tx, ty - 44);
          g.lineTo(tx - 14, ty - 10);
          g.lineTo(tx + 14, ty - 10);
          g.closePath();
          g.fill();
          g.fillStyle = "rgba(255,255,255,0.13)";
          g.beginPath();
          g.moveTo(tx, ty - 44);
          g.lineTo(tx - 7, ty - 24);
          g.lineTo(tx + 2, ty - 24);
          g.closePath();
          g.fill();
        }
        break;
      }
      case "H": { // high hill with a snow cap
        g.fillStyle = "#8a7a5c";
        g.beginPath();
        g.moveTo(px + 6, py + 58);
        g.lineTo(px + 35, py + 14);
        g.lineTo(px + 64, py + 58);
        g.closePath();
        g.fill();
        g.fillStyle = "#a08c68";
        g.beginPath();
        g.moveTo(px + 35, py + 14);
        g.lineTo(px + 64, py + 58);
        g.lineTo(px + 35, py + 58);
        g.closePath();
        g.fill();
        g.fillStyle = "#e8e0cc";
        g.beginPath();
        g.moveTo(px + 35, py + 14);
        g.lineTo(px + 27, py + 27);
        g.lineTo(px + 43, py + 27);
        g.closePath();
        g.fill();
        ink(g, "▲", px + 56, py + 20, 13, "rgba(255,240,200,0.85)", "center", "bold");
        break;
      }
      case "~": { // animated river waves
        g.strokeStyle = "rgba(190,230,250,0.55)";
        g.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const wy = py + 16 + i * 18;
          const sway = Math.sin(now / 700 + x * 1.3 + i * 2) * 4;
          g.beginPath();
          g.moveTo(px + 8 + sway, wy);
          g.quadraticCurveTo(px + 22 + sway, wy - 5, px + 36 + sway, wy);
          g.quadraticCurveTo(px + 50 + sway, wy + 5, px + 62 + sway, wy);
          g.stroke();
        }
        break;
      }
      case "B": { // plank bridge
        g.fillStyle = "#7d6a4c";
        g.fillRect(px, py + 8, CELL, CELL - 16);
        g.strokeStyle = "rgba(60,45,28,0.7)";
        g.lineWidth = 2;
        for (let i = 1; i < 5; i++) {
          g.beginPath();
          g.moveTo(px + i * 14, py + 8);
          g.lineTo(px + i * 14, py + CELL - 8);
          g.stroke();
        }
        g.fillStyle = "#5d4c34";
        g.fillRect(px, py + 4, CELL, 6);
        g.fillRect(px, py + CELL - 10, CELL, 6);
        break;
      }
      case "L": { // glowing lava pool
        const glow = 0.6 + Math.sin(now / 480 + x * 2.1 + y) * 0.18;
        g.fillStyle = "rgba(196,64,26," + glow + ")";
        g.beginPath();
        g.moveTo(px + 4, py + 22);
        g.lineTo(px + 26, py + 8);
        g.lineTo(px + 52, py + 14);
        g.lineTo(px + 66, py + 34);
        g.lineTo(px + 54, py + 58);
        g.lineTo(px + 24, py + 64);
        g.lineTo(px + 6, py + 50);
        g.closePath();
        g.fill();
        g.strokeStyle = "rgba(255,150,50,0.95)";
        g.lineWidth = 3;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(px + 10, py + 40);
        g.lineTo(px + 28, py + 30);
        g.lineTo(px + 44, py + 42);
        g.lineTo(px + 60, py + 32);
        g.moveTo(px + 28, py + 30);
        g.lineTo(px + 34, py + 54);
        g.stroke();
        g.strokeStyle = "rgba(255,205,90,0.9)";
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(px + 16, py + 22);
        g.lineTo(px + 34, py + 18);
        g.lineTo(px + 50, py + 24);
        g.stroke();
        g.fillStyle = "#2e140c";
        g.beginPath();
        g.ellipse(px + 18, py + 54, 10, 6, 0.5, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.ellipse(px + 52, py + 16, 8, 5, -0.4, 0, Math.PI * 2);
        g.fill();
        break;
      }
      case "#": { // crag rock
        g.fillStyle = "#6e675e";
        g.beginPath();
        g.moveTo(px + 10, py + 60);
        g.lineTo(px + 18, py + 24);
        g.lineTo(px + 36, py + 10);
        g.lineTo(px + 56, py + 28);
        g.lineTo(px + 62, py + 60);
        g.closePath();
        g.fill();
        g.fillStyle = "#857d72";
        g.beginPath();
        g.moveTo(px + 36, py + 10);
        g.lineTo(px + 56, py + 28);
        g.lineTo(px + 40, py + 60);
        g.lineTo(px + 28, py + 60);
        g.closePath();
        g.fill();
        break;
      }
      case "V": { // village hut
        g.fillStyle = "#c9b18a";
        g.fillRect(px + 13, py + 30, 44, 30);
        g.fillStyle = "#8c4a30";
        g.beginPath();
        g.moveTo(px + 8, py + 32);
        g.lineTo(px + 35, py + 12);
        g.lineTo(px + 62, py + 32);
        g.closePath();
        g.fill();
        g.fillStyle = "#5d4028";
        g.fillRect(px + 30, py + 42, 11, 18);
        g.fillStyle = "#ffd98a";
        g.fillRect(px + 17, py + 38, 8, 8);
        g.fillRect(px + 46, py + 38, 8, 8);
        break;
      }
      case "T": { // watch fort with banner
        g.fillStyle = "#7d7668";
        g.fillRect(px + 12, py + 18, 46, 44);
        g.fillStyle = "#948c7c";
        for (let i = 0; i < 4; i++) g.fillRect(px + 12 + i * 12, py + 10, 8, 10);
        g.fillStyle = "#4e463c";
        g.fillRect(px + 30, py + 40, 11, 22);
        g.fillStyle = "#c8452e";
        g.beginPath();
        g.moveTo(px + 35, py + 10);
        g.lineTo(px + 35, py - 2);
        g.lineTo(px + 50, py + 4);
        g.lineTo(px + 35, py + 8);
        g.closePath();
        g.fill();
        g.strokeStyle = "#3a342c";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(px + 35, py + 12);
        g.lineTo(px + 35, py - 2);
        g.stroke();
        break;
      }
      case "r": { // worn road marks
        g.fillStyle = "rgba(90,72,48,0.55)";
        g.fillRect(px + 4, py + 30, 12, 4);
        g.fillRect(px + 30, py + 38, 14, 4);
        g.fillRect(px + 52, py + 28, 10, 4);
        break;
      }
      default:
        break;
    }

    g.strokeStyle = "rgba(30,22,14,0.35)";
    g.lineWidth = 1;
    g.strokeRect(px + 0.5, py + 0.5, CELL - 1, CELL - 1);
  }

  // ---- range overlays ---------------------------------------------------------
  function paintOverlays(g, S, now) {
    const pulse = 0.55 + Math.sin(now / 260) * 0.18;
    const tileBox = (x, y, inset) => {
      roundedPath(g, cellLeft(x) + inset, cellTop(y) + inset,
                  CELL - inset * 2, CELL - inset * 2, 9);
    };
    const ring = (x, y, colour, width) => {
      g.strokeStyle = colour;
      g.lineWidth = width || 3;
      tileBox(x, y, 4);
      g.stroke();
    };

    if (S.moveTiles) {
      for (const node of S.moveTiles.values()) {
        g.fillStyle = "rgba(87,167,232," + (0.30 + pulse * 0.18) + ")";
        tileBox(node.x, node.y, 3);
        g.fill();
        g.strokeStyle = "rgba(170,215,255,0.75)";
        g.lineWidth = 2;
        tileBox(node.x, node.y, 3);
        g.stroke();
      }
    }
    if (S.threatTiles) {
      for (const key of S.threatTiles) {
        const parts = key.split(",");
        const x = Number(parts[0]);
        const y = Number(parts[1]);
        g.fillStyle = "rgba(232,70,50,0.26)";
        g.fillRect(cellLeft(x) + 2, cellTop(y) + 2, CELL - 4, CELL - 4);
        g.strokeStyle = "rgba(255,110,90,0.45)";
        g.lineWidth = 1.6;
        g.strokeRect(cellLeft(x) + 3.5, cellTop(y) + 3.5, CELL - 7, CELL - 7);
      }
    }
    for (const t of S.attackTiles || []) {
      g.fillStyle = "rgba(232,93,79," + (0.34 + pulse * 0.2) + ")";
      tileBox(t.x, t.y, 3);
      g.fill();
      ring(t.x, t.y, "rgba(255,170,150,0.95)");
      ink(g, "⚔", midX(t.x) + 22, cellTop(t.y) + 20, 17, "#ffd9d0", "center", "bold");
    }
    for (const t of S.healTiles || []) {
      g.fillStyle = "rgba(111,206,98," + (0.30 + pulse * 0.18) + ")";
      tileBox(t.x, t.y, 3);
      g.fill();
      ring(t.x, t.y, "rgba(190,255,180,0.95)");
      ink(g, "✚", midX(t.x) + 22, cellTop(t.y) + 20, 16, "#e2ffd9", "center", "bold");
    }
    for (const t of S.abilityTiles || []) {
      g.fillStyle = "rgba(240,185,90," + (0.32 + pulse * 0.2) + ")";
      tileBox(t.x, t.y, 3);
      g.fill();
      ring(t.x, t.y, "rgba(255,220,150,0.95)");
    }

    // Dotted path preview toward the hovered destination.
    if (S.pathPreview && S.pathPreview.length > 1) {
      g.strokeStyle = "rgba(255,240,200,0.95)";
      g.lineWidth = 4;
      g.lineCap = "round";
      g.setLineDash([2, 9]);
      g.beginPath();
      S.pathPreview.forEach((step, i) => {
        if (i === 0) g.moveTo(midX(step.x), midY(step.y));
        else g.lineTo(midX(step.x), midY(step.y));
      });
      g.stroke();
      g.setLineDash([]);
      const last = S.pathPreview[S.pathPreview.length - 1];
      g.fillStyle = "#fff3d0";
      g.beginPath();
      g.arc(midX(last.x), midY(last.y), 6, 0, Math.PI * 2);
      g.fill();
    }

    if (S.selected && S.selected.alive) {
      g.strokeStyle = "rgba(255,220,120," + (0.75 + pulse * 0.25) + ")";
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(S.selected.px, S.selected.py + 24, 26, 10, 0, 0, Math.PI * 2);
      g.stroke();
    }
    if (S.hover && S.phase === "player") {
      ring(S.hover.x, S.hover.y, "rgba(255,255,255,0.85)", 2);
    }
    if (S.cursor) { // keyboard cursor: four gold corner brackets
      const cx = cellLeft(S.cursor.x);
      const cy = cellTop(S.cursor.y);
      const arm = 14;
      g.strokeStyle = EMBER_GOLD;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(cx + 3, cy + 3 + arm); g.lineTo(cx + 3, cy + 3); g.lineTo(cx + 3 + arm, cy + 3);
      g.moveTo(cx + CELL - 3 - arm, cy + 3); g.lineTo(cx + CELL - 3, cy + 3); g.lineTo(cx + CELL - 3, cy + 3 + arm);
      g.moveTo(cx + CELL - 3, cy + CELL - 3 - arm); g.lineTo(cx + CELL - 3, cy + CELL - 3); g.lineTo(cx + CELL - 3 - arm, cy + CELL - 3);
      g.moveTo(cx + 3 + arm, cy + CELL - 3); g.lineTo(cx + 3, cy + CELL - 3); g.lineTo(cx + 3, cy + CELL - 3 - arm);
      g.stroke();
    }
  }

  // ---- unit figures -------------------------------------------------------------
  // One combatant drawn from shapes: mount, robe or legs, torso, head
  // gear and the class weapon. Enemies face left, heroes face right.
  function paintFigure(g, u, cx, cy, scale, now, opts) {
    const arch = ARCHETYPES[u.cls];
    const s = scale || 1;
    const bob = opts && opts.still ? 0 : Math.sin(now / 420 + (u.bobSeed || 0)) * 1.6 * s;
    g.save();
    g.translate(cx, cy + bob);
    g.scale((u.side === "enemy" ? -1 : 1) * s, s);
    if (u.flashUntil && now < u.flashUntil) g.globalAlpha = 0.55;
    if (u.acted && u.side === "player" && !(opts && opts.card)) {
      g.globalAlpha = Math.min(g.globalAlpha, 0.55);
    }

    if (u.cls === "cavalier") { // the horse comes first, rider on top
      g.fillStyle = "#6b4a2e";
      g.beginPath(); g.ellipse(0, 12, 24, 11, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(22, 2, 9, 6, -0.6, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#54381f";
      g.fillRect(-18, 16, 5, 13);
      g.fillRect(12, 16, 5, 13);
      g.beginPath();
      g.moveTo(-24, 6);
      g.quadraticCurveTo(-32, 16, -27, 26);
      g.lineTo(-20, 14);
      g.closePath();
      g.fill();
      g.fillStyle = arch.color;
      g.fillRect(-9, -2, 17, 9);
    }

    const hipY = u.cls === "cavalier" ? -4 : 14;
    const robed = u.cls === "cleric" || u.cls === "mage" || u.cls === "hexer";
    if (robed) {
      g.fillStyle = arch.color;
      g.beginPath();
      g.moveTo(-11, 26);
      g.lineTo(-7, hipY - 8);
      g.lineTo(8, hipY - 8);
      g.lineTo(12, 26);
      g.closePath();
      g.fill();
    } else if (u.cls !== "cavalier") {
      g.fillStyle = "#3c342a";
      g.fillRect(-9, hipY, 7, 14);
      g.fillRect(3, hipY, 7, 14);
      g.fillStyle = "#2a231c";
      g.fillRect(-10, hipY + 13, 9, 4);
      g.fillRect(2, hipY + 13, 9, 4);
    }

    // Torso, sash, and a shield for the heavy classes.
    g.fillStyle = arch.color;
    roundedPath(g, -11, hipY - 16, 23, 19, 6);
    g.fill();
    g.fillStyle = arch.trim;
    g.fillRect(-11, hipY - 4, 23, 4);
    if (u.cls === "knight" || u.cls === "warlord" || u.cls === "brute") {
      g.fillStyle = "rgba(255,255,255,0.28)";
      roundedPath(g, -9, hipY - 15, 8, 16, 4);
      g.fill();
      g.fillStyle = arch.trim;
      g.beginPath();
      g.moveTo(-16, hipY - 14);
      g.lineTo(-6, hipY - 14);
      g.lineTo(-6, hipY + 2);
      g.quadraticCurveTo(-11, hipY + 8, -16, hipY + 2);
      g.closePath();
      g.fill();
      g.fillStyle = arch.color;
      g.beginPath();
      g.arc(-11, hipY - 6, 3.4, 0, Math.PI * 2);
      g.fill();
    }

    // Head and class headgear.
    const headY = hipY - 26;
    g.fillStyle = "#eec39a";
    g.beginPath(); g.arc(0, headY, 9, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#2c2118";
    g.beginPath(); g.arc(3.4, headY - 1, 1.5, 0, Math.PI * 2); g.fill();
    switch (u.cls) {
      case "knight":
      case "warlord": {
        g.fillStyle = u.cls === "warlord" ? "#5a3a30" : "#b9c6d4";
        g.beginPath(); g.arc(0, headY - 2, 10, Math.PI, 0); g.fill();
        g.fillRect(-10, headY - 3, 20, 3);
        g.fillStyle = u.cls === "warlord" ? "#e85d2e" : "#4f83cc";
        g.beginPath();
        g.moveTo(-2, headY - 12);
        g.quadraticCurveTo(6, headY - 20, 12, headY - 12);
        g.quadraticCurveTo(4, headY - 9, -2, headY - 12);
        g.fill();
        break;
      }
      case "mage":
      case "hexer": {
        g.fillStyle = arch.color;
        g.beginPath();
        g.moveTo(-12, headY - 4);
        g.lineTo(2, headY - 26);
        g.lineTo(11, headY - 4);
        g.closePath();
        g.fill();
        g.fillRect(-13, headY - 6, 26, 4);
        g.fillStyle = "#ffd98a";
        g.beginPath(); g.arc(2, headY - 26, 3, 0, Math.PI * 2); g.fill();
        break;
      }
      case "cleric": {
        g.fillStyle = "#f5efdd";
        g.beginPath(); g.arc(0, headY - 2, 10.5, Math.PI * 0.95, Math.PI * 2.05); g.fill();
        g.fillRect(-11, headY - 4, 4, 16);
        g.fillRect(7, headY - 4, 4, 16);
        g.fillStyle = EMBER_GOLD;
        g.fillRect(-1.5, headY - 14, 3, 8);
        g.fillRect(-4, headY - 11.5, 8, 3);
        break;
      }
      case "archer":
      case "skirmisher":
      case "crossbow": {
        g.fillStyle = arch.color;
        g.beginPath(); g.arc(0, headY - 2, 10, Math.PI * 0.9, Math.PI * 2.1); g.fill();
        g.beginPath();
        g.moveTo(-10, headY - 2);
        g.lineTo(-14, headY + 12);
        g.lineTo(-6, headY + 8);
        g.closePath();
        g.fill();
        break;
      }
      case "brute": {
        g.fillStyle = "#3a2a20";
        g.fillRect(-9, headY - 11, 18, 6);
        g.fillStyle = "#e8cdb8";
        g.fillRect(-6, headY + 4, 12, 5);
        break;
      }
      default: {
        g.fillStyle = "#6b4a2e";
        g.beginPath(); g.arc(0, headY - 3, 9.5, Math.PI, 0); g.fill();
        break;
      }
    }

    // Weapon in the front hand.
    const handX = 13;
    const handY = hipY - 6;
    g.strokeStyle = "#eec39a";
    g.lineWidth = 4;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(8, hipY - 10);
    g.lineTo(handX, handY);
    g.stroke();
    switch (u.cls) {
      case "knight":
      case "warlord":
      case "skirmisher": {
        g.strokeStyle = "#dfe7ee";
        g.lineWidth = 3.4;
        g.beginPath();
        g.moveTo(handX, handY);
        g.lineTo(handX + 13, handY - 15);
        g.stroke();
        g.strokeStyle = EMBER_GOLD;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(handX - 3, handY - 3);
        g.lineTo(handX + 4, handY + 3);
        g.stroke();
        break;
      }
      case "cavalier": {
        g.strokeStyle = "#c9a86a";
        g.lineWidth = 3.4;
        g.beginPath();
        g.moveTo(handX - 8, handY + 8);
        g.lineTo(handX + 22, handY - 12);
        g.stroke();
        g.fillStyle = "#dfe7ee";
        g.beginPath();
        g.moveTo(handX + 22, handY - 12);
        g.lineTo(handX + 15, handY - 13);
        g.lineTo(handX + 18, handY - 6);
        g.closePath();
        g.fill();
        g.fillStyle = "#c8452e";
        g.beginPath();
        g.moveTo(handX + 10, handY - 6);
        g.lineTo(handX + 2, handY - 2);
        g.lineTo(handX + 9, handY + 1);
        g.closePath();
        g.fill();
        break;
      }
      case "archer": {
        g.strokeStyle = "#7d5a33";
        g.lineWidth = 3;
        g.beginPath();
        g.arc(handX + 4, handY - 4, 15, -1.15, 1.15);
        g.stroke();
        g.strokeStyle = "rgba(245,240,225,0.9)";
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(handX + 4 + Math.cos(-1.15) * 15, handY - 4 + Math.sin(-1.15) * 15);
        g.lineTo(handX + 4 + Math.cos(1.15) * 15, handY - 4 + Math.sin(1.15) * 15);
        g.stroke();
        break;
      }
      case "crossbow": {
        g.strokeStyle = "#7d5a33";
        g.lineWidth = 3.4;
        g.beginPath();
        g.moveTo(handX - 2, handY + 4);
        g.lineTo(handX + 16, handY - 6);
        g.stroke();
        g.beginPath();
        g.moveTo(handX + 12, handY - 14);
        g.lineTo(handX + 18, handY + 2);
        g.stroke();
        break;
      }
      case "mage":
      case "hexer": {
        g.strokeStyle = "#6b4a2e";
        g.lineWidth = 3.2;
        g.beginPath();
        g.moveTo(handX, handY + 12);
        g.lineTo(handX + 5, handY - 24);
        g.stroke();
        const glow = 0.7 + Math.sin(now / 300 + (u.bobSeed || 0)) * 0.3;
        g.fillStyle = u.cls === "mage"
          ? "rgba(255,150,60," + glow + ")"
          : "rgba(200,130,255," + glow + ")";
        g.beginPath(); g.arc(handX + 5, handY - 27, 5.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#fff3d0";
        g.beginPath(); g.arc(handX + 5, handY - 27, 2.2, 0, Math.PI * 2); g.fill();
        break;
      }
      case "cleric": {
        g.strokeStyle = "#8a6d2f";
        g.lineWidth = 3.2;
        g.beginPath();
        g.moveTo(handX, handY + 8);
        g.lineTo(handX + 4, handY - 16);
        g.stroke();
        g.fillStyle = EMBER_GOLD;
        g.fillRect(handX + 2.4, handY - 24, 3.4, 11);
        g.fillRect(handX - 1.4, handY - 20.5, 11, 3.4);
        break;
      }
      case "brute": {
        g.strokeStyle = "#6b4a2e";
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(handX, handY + 6);
        g.lineTo(handX + 10, handY - 16);
        g.stroke();
        g.fillStyle = "#857d72";
        roundedPath(g, handX + 4, handY - 26, 15, 13, 3);
        g.fill();
        break;
      }
      default:
        break;
    }
    g.restore();
  }

  // A living unit on the board: team ring, figure, name plate, HP bar.
  function paintCombatant(g, u, now) {
    if (!u.alive) return;
    const cx = u.px;
    const cy = u.py;
    g.fillStyle = "rgba(0,0,0,0.30)";
    g.beginPath(); g.ellipse(cx, cy + 26, 24, 8, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = u.side === "player"
      ? "rgba(120,190,255,0.95)" : "rgba(255,120,100,0.95)";
    g.lineWidth = 3;
    g.beginPath(); g.ellipse(cx, cy + 26, 24, 8, 0, 0, Math.PI * 2); g.stroke();

    const scale = ARCHETYPES[u.cls].boss ? 1.22 : 1.05;
    paintFigure(g, u, cx, cy, scale, now);

    const plate = (ARCHETYPES[u.cls].boss ? "★ " : "") + u.name;
    g.font = "bold 11.5px Georgia, serif";
    const plateW = Math.max(54, g.measureText(plate).width + 12);
    const plateX = cx - plateW / 2;
    const plateY = Math.max(ORIGIN_Y + 15, cy - 52 * scale);
    g.fillStyle = "rgba(20,14,10,0.72)";
    roundedPath(g, plateX - 3, plateY - 13, plateW + 6, 24, 5);
    g.fill();
    ink(g, plate, cx, plateY - 2, 11.5,
        u.side === "player" ? "#cfe6ff" : "#ffd2c8", "center", "bold");
    g.fillStyle = "#3a2c20";
    g.fillRect(plateX, plateY + 2, plateW, 6);
    const hpFrac = Math.max(0, u.hp / u.maxHp);
    g.fillStyle = hpFrac > 0.5 ? "#6fce62" : hpFrac > 0.25 ? "#f0b95a" : "#e85d4f";
    g.fillRect(plateX, plateY + 2, plateW * hpFrac, 6);
    ink(g, String(u.hp), cx + plateW / 2 + 12, plateY + 8, 11, PARCHMENT, "center", "bold");
    if (u.level > 1) {
      ink(g, "Lv" + u.level, plateX - 2, plateY + 8, 10, EMBER_GOLD, "right", "bold");
    }
    if (u.acted && u.side === "player") {
      ink(g, "✓", cx + 24, cy + 22, 16, "#bfe8b8", "center", "bold");
    }
  }

  // ---- widgets ------------------------------------------------------------------
  // Draws a button and, unless disabled, registers its hit box on S.buttons.
  function uiButton(g, S, id, x, y, w, h, label, opts) {
    const o = opts || {};
    const hovered = S.mouse && S.mouse.x >= x && S.mouse.x <= x + w &&
                    S.mouse.y >= y && S.mouse.y <= y + h;
    g.fillStyle = o.disabled ? "rgba(70,58,44,0.85)"
      : o.primary ? (hovered ? "#c97e2e" : "#a8661f")
      : (hovered ? "rgba(96,74,50,0.95)" : "rgba(62,48,34,0.95)");
    roundedPath(g, x, y, w, h, 8);
    g.fill();
    g.strokeStyle = o.primary ? EMBER_GOLD : PANEL_RIM;
    g.lineWidth = o.primary ? 2 : 1.4;
    roundedPath(g, x, y, w, h, 8);
    g.stroke();
    ink(g, label, x + w / 2, y + h / 2 + 6, o.size || 16,
        o.disabled ? "#9a8a72" : "#fff3d8", "center", "bold");
    if (!o.disabled) S.buttons.push({ id, x, y, w, h });
    return hovered;
  }

  function miniBar(g, x, y, w, label, value, max, colour) {
    ink(g, label, x, y + 4, 12.5, FADED, "left", "bold");
    g.fillStyle = "rgba(0,0,0,0.45)";
    roundedPath(g, x + 38, y - 6, w, 10, 4);
    g.fill();
    g.fillStyle = colour;
    roundedPath(g, x + 38, y - 6, Math.max(4, w * Math.min(1, value / max)), 10, 4);
    g.fill();
    ink(g, String(value), x + 44 + w, y + 4, 13, PARCHMENT, "left", "bold");
  }

  // ---- header + speed ribbon ------------------------------------------------------
  function headerBar(g, S) {
    g.fillStyle = PANEL_FILL;
    roundedPath(g, 14, 10, 1252, 48, 10);
    g.fill();
    g.strokeStyle = PANEL_RIM;
    g.lineWidth = 1.4;
    roundedPath(g, 14, 10, 1252, 48, 10);
    g.stroke();
    ink(g, "🔥 EMBERFALL TACTICS", 30, 41, 21, EMBER_GOLD, "left", "bold");
    ink(g, S.map.name, 330, 41, 18, PARCHMENT, "left", "bold");
    ink(g, "🎯 " + S.map.objective, 610, 41, 15.5, FADED);
    const phaseWord = S.screen !== "battle" ? ""
      : S.phase === "player" ? "▶ YOUR TURN"
      : S.phase === "enemy" ? "▶ ENEMY TURN" : "…";
    ink(g, "Turn " + S.turn + "   " + phaseWord, 1152, 41, 17,
        S.phase === "player" ? "#a8dcff" : "#ffb0a0", "right", "bold");
  }

  // Every living unit ordered by speed; spent units dim, the acting
  // unit wears a gold ring.
  function speedRibbon(g, S, x, y, w) {
    ink(g, "TURN ORDER  ·  by speed", x, y + 4, 12.5, FADED, "left", "bold");
    const order = S.units
      .filter((u) => u.alive)
      .slice()
      .sort((a, b) => b.spd - a.spd || a.id - b.id);
    const chip = Math.min(38, (w - 4) / Math.max(1, order.length));
    order.forEach((u, i) => {
      const cx = x + 4 + i * chip + chip / 2;
      const cy = y + 30;
      g.globalAlpha = u.acted ? 0.38 : 1;
      g.fillStyle = u.side === "player" ? "rgba(52,88,130,0.9)" : "rgba(120,52,44,0.9)";
      g.beginPath(); g.arc(cx, cy, chip / 2 - 2, 0, Math.PI * 2); g.fill();
      g.strokeStyle = S.acting === u ? EMBER_GOLD : "rgba(255,255,255,0.35)";
      g.lineWidth = S.acting === u ? 3.4 : 1.4;
      g.beginPath(); g.arc(cx, cy, chip / 2 - 2, 0, Math.PI * 2); g.stroke();
      ink(g, ARCHETYPES[u.cls].glyph, cx, cy + 6, 16, "#fff", "center", "bold");
      g.globalAlpha = 1;
      if (u.acted) {
        ink(g, "✓", cx + chip / 2 - 6, cy - chip / 2 + 8, 11, "#bfe8b8", "center", "bold");
      }
    });
    return y + 52;
  }

  // ---- unit card + duel forecast -----------------------------------------------------
  function unitCard(g, u, x, y, w, now) {
    const arch = ARCHETYPES[u.cls];
    g.fillStyle = "rgba(0,0,0,0.28)";
    roundedPath(g, x, y, w, 152, 10);
    g.fill();
    g.strokeStyle = u.side === "player"
      ? "rgba(120,190,255,0.5)" : "rgba(255,120,100,0.5)";
    g.lineWidth = 1.4;
    roundedPath(g, x, y, w, 152, 10);
    g.stroke();

    // Portrait window with the figure at card scale.
    g.save();
    roundedPath(g, x + 8, y + 8, 86, 96, 8);
    g.clip();
    const portraitWash = g.createLinearGradient(x, y, x, y + 112);
    portraitWash.addColorStop(0, u.side === "player" ? "#33506e" : "#5e322c");
    portraitWash.addColorStop(1, "#241a12");
    g.fillStyle = portraitWash;
    g.fillRect(x + 8, y + 8, 86, 96);
    paintFigure(g, u, x + 51, y + 58, 1.3, now, { card: true });
    g.restore();

    ink(g, u.name, x + 106, y + 30, 20, PARCHMENT, "left", "bold");
    ink(g, arch.label + " · Lv " + u.level + " · " + arch.weapon,
        x + 106, y + 50, 13.5, FADED);
    ink(g, "HP " + u.hp + " / " + u.maxHp, x + 106, y + 72, 15,
        u.hp / u.maxHp > 0.3 ? "#bfe8b8" : "#ffb0a0", "left", "bold");
    g.fillStyle = "rgba(0,0,0,0.5)";
    roundedPath(g, x + 106, y + 78, w - 122, 9, 4);
    g.fill();
    g.fillStyle = u.hp / u.maxHp > 0.5 ? MEND_GREEN
      : u.hp / u.maxHp > 0.25 ? EMBER_GOLD : FOE_RED;
    roundedPath(g, x + 106, y + 78, Math.max(5, (w - 122) * u.hp / u.maxHp), 9, 4);
    g.fill();

    if (u.side === "player") {
      ink(g, "XP " + u.xp + " / 100", x + 106, y + 104, 12, FADED);
      g.fillStyle = "rgba(0,0,0,0.5)";
      roundedPath(g, x + 168, y + 96, w - 184, 6, 3);
      g.fill();
      g.fillStyle = EMBER_GOLD;
      roundedPath(g, x + 168, y + 96, Math.max(3, (w - 184) * u.xp / 100), 6, 3);
      g.fill();
    }

    const statsY = y + 120;
    miniBar(g, x + 12, statsY, 42, "ATK", u.atk, 18, "#e88a5a");
    miniBar(g, x + 130, statsY, 42, "DEF", u.def, 12, "#7ab3e8");
    miniBar(g, x + 248, statsY, 42, "MOV", u.mov, 7, "#8fd07a");
    const rangeWord = u.range[0] === u.range[1]
      ? String(u.range[0]) : u.range[0] + "–" + u.range[1];
    ink(g, "Range " + rangeWord + " · SPD " + u.spd +
           (arch.magic ? " · magic ignores ½ DEF" : "") +
           (arch.healer ? " · heals " + arch.heal : ""),
        x + 12, y + 144, 13, FADED);
    return y + 160;
  }

  function duelForecast(g, S, x, y, w) {
    const f = S.forecast;
    g.fillStyle = "rgba(90,32,24,0.92)";
    roundedPath(g, x, y, w, 84, 10);
    g.fill();
    g.strokeStyle = "rgba(255,150,120,0.65)";
    g.lineWidth = 1.6;
    roundedPath(g, x, y, w, 84, 10);
    g.stroke();
    ink(g, "⚔ " + f.attacker.name + "  →  " + f.defender.name,
        x + 14, y + 26, 16.5, "#ffe2d8", "left", "bold");
    ink(g, "Damage " + f.dmg + "    Hit " + f.hit + "%    Crit " + f.crit + "%" +
           (f.lethal ? "    ☠ LETHAL" : ""),
        x + 14, y + 48, 15.5, PARCHMENT, "left", "bold");
    ink(g, f.counter
          ? "Counter: " + f.counterDmg + " dmg at " + f.counterHit + "% if they survive"
          : "No counterattack — out of their range",
        x + 14, y + 70, 13.5, FADED);
    ink(g, "click = strike", x + w - 14, y + 74, 12, FADED, "right");
    return y + 92;
  }

  // ---- command panel -------------------------------------------------------------------
  function sidePanel(g, S, now) {
    const x = SIDE_X;
    const w = SIDE_W;
    g.fillStyle = PANEL_FILL;
    roundedPath(g, x, ORIGIN_Y, w, 630, 12);
    g.fill();
    g.strokeStyle = PANEL_RIM;
    g.lineWidth = 1.4;
    roundedPath(g, x, ORIGIN_Y, w, 630, 12);
    g.stroke();

    let y = speedRibbon(g, S, x + 16, ORIGIN_Y + 14, w - 32) + 6;

    const focus = S.forecast ? S.forecast.defender
      : (S.selected || S.hoverUnit || S.acting);
    if (focus) {
      y = unitCard(g, focus, x + 14, y, w - 28, now) + 4;
    } else {
      g.fillStyle = "rgba(0,0,0,0.28)";
      roundedPath(g, x + 14, y, w - 28, 152, 10);
      g.fill();
      inkWrapped(g, S.map.intro, x + 28, y + 34, w - 56, 15.5, PARCHMENT, 21);
      ink(g, "Click a blue-ringed hero to command them.",
          x + 28, y + 128, 14, EMBER_GOLD, "left", "bold");
      y += 160;
    }

    if (S.forecast) {
      y = duelForecast(g, S, x + 14, y, w - 28);
    } else if (S.abilityMode && S.selected) {
      const power = ARCHETYPES[S.selected.cls].ability;
      g.fillStyle = "rgba(96,68,26,0.92)";
      roundedPath(g, x + 14, y, w - 28, 70, 10);
      g.fill();
      g.strokeStyle = EMBER_GOLD;
      roundedPath(g, x + 14, y, w - 28, 70, 10);
      g.stroke();
      ink(g, "✦ " + power.name, x + 28, y + 25, 16, "#ffe9bd", "left", "bold");
      inkWrapped(g, power.blurb + "  Click a gold tile · Esc cancels.",
                 x + 28, y + 45, w - 56, 13, FADED, 16);
      y += 78;
    }

    // Action buttons.
    const half = (w - 28 - 10) / 2;
    const canAct = S.phase === "player" && S.selected &&
                   !S.selected.acted && !S.animating;
    const power = S.selected ? ARCHETYPES[S.selected.cls].ability : null;
    const powerReady = canAct && S.selected.cd <= 0 && S.selected.moved;
    uiButton(g, S, "ability", x + 14, y, half, 37,
      power ? "✦ " + power.name + (S.selected.cd > 0 ? " (" + S.selected.cd + ")" : "")
            : "✦ Ability",
      { disabled: !powerReady, size: 14.5 });
    uiButton(g, S, "wait", x + 24 + half, y, half, 37, "⏳ Wait",
      { disabled: !canAct || !S.selected.moved, size: 15 });
    y += 44;
    uiButton(g, S, "undo", x + 14, y, half, 33, "↩ Undo move",
      { disabled: !(canAct && S.selected.moved && !S.selected.acted), size: 14 });
    uiButton(g, S, "threat", x + 24 + half, y, half, 33,
      S.showThreat ? "👁 Threat: on" : "👁 Threat: off", { size: 14 });
    y += 40;
    uiButton(g, S, "endturn", x + 14, y, w - 28, 43,
      S.phase === "player" ? "▶  END TURN  (E)" : "Enemy is moving…",
      { primary: S.phase === "player",
        disabled: S.phase !== "player" || S.animating, size: 18 });
    y += 52;

    // Terrain readout for the hovered tile, or the controls hint.
    const hoveredGround = S.hover ? GROUND[S.map.rows[S.hover.y][S.hover.x]] : null;
    if (hoveredGround) {
      ink(g, "▦ " + hoveredGround.name, x + 16, y + 6, 14.5, EMBER_GOLD, "left", "bold");
      y = inkWrapped(g, hoveredGround.blurb, x + 16, y + 26, w - 32, 13, FADED, 16) + 8;
    } else {
      ink(g, "Mouse: select · move · attack    Tab: next hero    H: help",
          x + 16, y + 8, 12.5, FADED);
      y += 22;
    }

    // Battle log, pinned to the panel's foot.
    const logY = ORIGIN_Y + 630 - 100;
    g.fillStyle = "rgba(0,0,0,0.32)";
    roundedPath(g, x + 14, logY, w - 28, 92, 9);
    g.fill();
    ink(g, "BATTLE LOG", x + 26, logY + 20, 11.5, FADED, "left", "bold");
    S.log.slice(-4).forEach((line, i) => {
      ink(g, "· " + line, x + 26, logY + 40 + i * 16, 13,
          i === 3 ? PARCHMENT : FADED);
    });
  }

  // ---- effects + banner ------------------------------------------------------------------
  function fxLayer(g, S, now) {
    for (const p of S.projectiles) {
      g.strokeStyle = p.color;
      g.lineWidth = 3;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
      g.lineTo(p.x, p.y);
      g.stroke();
      g.fillStyle = "#fff3d0";
      g.beginPath(); g.arc(p.x, p.y, 3.4, 0, Math.PI * 2); g.fill();
    }
    for (const p of S.particles) {
      g.globalAlpha = Math.max(0, 1 - (now - p.born) / p.life);
      g.fillStyle = p.color;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    for (const f of S.floaters) {
      const t = (now - f.born) / f.life;
      g.globalAlpha = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
      ink(g, f.text, f.x, f.y - t * 46, f.size || 22, f.color, "center", "bold");
    }
    g.globalAlpha = 1;
  }

  function bannerLayer(g, S, now) {
    if (!S.banner || now > S.banner.until) return;
    const t = (now - S.banner.started) / (S.banner.until - S.banner.started);
    const alpha = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
    g.globalAlpha = Math.max(0, Math.min(1, alpha));
    g.fillStyle = "rgba(16,11,8,0.78)";
    g.fillRect(ORIGIN_X, 300, GRID_W * CELL, 104);
    g.fillStyle = S.banner.color || EMBER_GOLD;
    g.fillRect(ORIGIN_X, 300, GRID_W * CELL, 3);
    g.fillRect(ORIGIN_X, 401, GRID_W * CELL, 3);
    ink(g, S.banner.text, ORIGIN_X + GRID_W * CELL / 2, 356, 44,
        S.banner.color || EMBER_GOLD, "center", "bold");
    if (S.banner.sub) {
      ink(g, S.banner.sub, ORIGIN_X + GRID_W * CELL / 2, 388, 17, PARCHMENT, "center");
    }
    g.globalAlpha = 1;
  }

  // ---- the battlefield ----------------------------------------------------------------------
  function battlefield(g, S, now) {
    g.save();
    if (S.shakeUntil && now < S.shakeUntil) {
      const magnitude = (S.shakeUntil - now) / 320 * 7;
      g.translate((Math.random() - 0.5) * magnitude,
                  (Math.random() - 0.5) * magnitude);
    }
    g.fillStyle = "#2e2115";
    roundedPath(g, ORIGIN_X - 8, ORIGIN_Y - 8,
                GRID_W * CELL + 16, GRID_H * CELL + 16, 14);
    g.fill();
    g.strokeStyle = PANEL_RIM;
    g.lineWidth = 2;
    roundedPath(g, ORIGIN_X - 8, ORIGIN_Y - 8,
                GRID_W * CELL + 16, GRID_H * CELL + 16, 14);
    g.stroke();
    for (let y = 0; y < GRID_H; y++) {
      for (let x = 0; x < GRID_W; x++) paintGround(g, S, x, y, now);
    }
    paintOverlays(g, S, now);
    const byDepth = S.units
      .filter((u) => u.alive)
      .slice()
      .sort((a, b) => a.py - b.py);
    for (const u of byDepth) paintCombatant(g, u, now);
    fxLayer(g, S, now);
    g.restore();
    bannerLayer(g, S, now);
  }

  // ---- title sheet ----------------------------------------------------------------------------
  function titleSheet(g, S, now) {
    const sky = g.createLinearGradient(0, 0, 0, 720);
    sky.addColorStop(0, "#3a2a4a");
    sky.addColorStop(0.45, "#8c4a3a");
    sky.addColorStop(0.72, "#e08a4e");
    sky.addColorStop(1, "#2b1d13");
    g.fillStyle = sky;
    g.fillRect(0, 0, 1280, 720);
    g.fillStyle = "rgba(255,190,110,0.35)";
    g.beginPath(); g.arc(640, 430, 140, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffd98a";
    g.beginPath(); g.arc(640, 430, 92, 0, Math.PI * 2); g.fill();

    // Mountain ridge and the keep silhouette.
    g.fillStyle = "#46304a";
    g.beginPath();
    g.moveTo(0, 520); g.lineTo(180, 360); g.lineTo(330, 500);
    g.lineTo(520, 380); g.lineTo(720, 520); g.lineTo(920, 370);
    g.lineTo(1100, 500); g.lineTo(1280, 400);
    g.lineTo(1280, 720); g.lineTo(0, 720);
    g.closePath();
    g.fill();
    g.fillStyle = "#2b1d2e";
    g.fillRect(1052, 300, 54, 190);
    g.fillRect(1042, 282, 74, 26);
    g.fillRect(1120, 350, 40, 140);
    g.fillRect(1112, 334, 56, 22);
    g.fillStyle = "#c8452e";
    g.beginPath();
    g.moveTo(1079, 282); g.lineTo(1079, 248);
    g.lineTo(1114, 260); g.lineTo(1079, 272);
    g.closePath();
    g.fill();
    g.fillStyle = "#ffd98a";
    g.fillRect(1070, 330, 10, 14);
    g.fillRect(1134, 386, 9, 12);
    g.fillStyle = "#1d130d";
    g.fillRect(0, 560, 1280, 160);
    for (let i = 0; i < 26; i++) { // pine silhouettes along the shore
      const tx = 24 + i * 50 + tileNoise(i, 4) * 22;
      const th = 46 + tileNoise(i, 8) * 40;
      g.fillStyle = "#160f0a";
      g.beginPath();
      g.moveTo(tx, 575 - th);
      g.lineTo(tx - 15, 578);
      g.lineTo(tx + 15, 578);
      g.closePath();
      g.fill();
    }

    ink(g, "EMBERFALL", 640, 138, 86, "#ffe9bd", "center", "bold");
    ink(g, "T A C T I C S", 640, 192, 40, EMBER_GOLD, "center", "bold");
    ink(g, "Five heroes. Three maps. One ember war to end.",
        640, 232, 19, "#f3e9d2", "center", "italic");

    // The party, lined up on the shore.
    ["knight", "cavalier", "archer", "mage", "cleric"].forEach((cls, i) => {
      paintFigure(g, { cls, side: "player", bobSeed: i * 1.7, acted: false },
                  440 + i * 100, 512, 1.55, now);
    });

    // Campaign map nodes: done, open and locked chapters.
    CHAPTERS.forEach((chapter, i) => {
      const nx = 440 + i * 200;
      const ny = 622;
      const open = i <= S.unlocked;
      const done = i < S.unlocked;
      if (i < 2) {
        g.strokeStyle = "rgba(255,220,160,0.5)";
        g.lineWidth = 3;
        g.setLineDash([4, 7]);
        g.beginPath();
        g.moveTo(nx + 30, ny);
        g.lineTo(nx + 170, ny);
        g.stroke();
        g.setLineDash([]);
      }
      g.fillStyle = done ? "#4e7a3a" : open ? "#a8661f" : "rgba(70,58,44,0.9)";
      g.beginPath(); g.arc(nx, ny, 27, 0, Math.PI * 2); g.fill();
      g.strokeStyle = EMBER_GOLD;
      g.lineWidth = 2.4;
      g.beginPath(); g.arc(nx, ny, 27, 0, Math.PI * 2); g.stroke();
      ink(g, done ? "✓" : open ? String(i + 1) : "🔒",
          nx, ny + 8, 21, "#fff3d8", "center", "bold");
      ink(g, chapter.short, nx, ny + 50, 15,
          open ? PARCHMENT : FADED, "center", "bold");
      if (open) {
        S.buttons.push({ id: "map" + i, x: nx - 62, y: ny - 34, w: 124, h: 92 });
      }
    });

    uiButton(g, S, "start", 490, 268, 300, 56,
             "▶  BEGIN THE CAMPAIGN", { primary: true, size: 19 });
    uiButton(g, S, "help", 545, 338, 190, 42, "📜 How to play", { size: 16 });
    ink(g, "Mouse + keyboard · sound on (M) · a complete offline game",
        640, 706, 13.5, FADED, "center");
  }

  // ---- help + result sheets ----------------------------------------------------------------------
  function helpSheet(g, S) {
    g.fillStyle = "rgba(10,7,5,0.72)";
    g.fillRect(0, 0, 1280, 720);
    g.fillStyle = PANEL_FILL;
    roundedPath(g, 290, 66, 700, 588, 16);
    g.fill();
    g.strokeStyle = EMBER_GOLD;
    g.lineWidth = 2;
    roundedPath(g, 290, 66, 700, 588, 16);
    g.stroke();
    ink(g, "📜 How to play", 640, 116, 30, EMBER_GOLD, "center", "bold");
    const lessons = [
      ["Command your five heroes each turn, then press END TURN.", ""],
      ["1 · Click a hero — blue tiles are where they can move.",
       "Forest and hills cost 2 and grant cover; lava burns."],
      ["2 · Click a blue tile to move (the dotted line is the path).",
       "Then red tiles are enemies in weapon range."],
      ["3 · Hover a red enemy to see the damage forecast,",
       "click to strike. Survivors in range counterattack."],
      ["4 · Every hero has an ability (✦) on a cooldown:",
       "Cleave, Gallop, Piercing shot, Ember nova, Radiance."],
      ["Sister Alba heals instead of attacking — click a hurt ally.",
       "Hills extend ranged weapons; magic ignores half of DEF."],
      ["👁 Threat shows every tile the enemy can reach and hit.",
       "Tab cycles heroes · E ends turn · Esc cancels · M mutes."],
      ["Win all three maps to end the ember war. Heroes gain",
       "XP, level up, and carry their strength between maps."],
    ];
    let y = 158;
    for (const lesson of lessons) {
      ink(g, lesson[0], 340, y, 16.5, PARCHMENT, "left", "bold");
      y += 24;
      if (lesson[1]) {
        ink(g, lesson[1], 340, y, 15, FADED);
        y += 30;
      } else {
        y += 8;
      }
    }
    uiButton(g, S, "closehelp", 545, 592, 190, 44,
             "Back to battle", { primary: true, size: 16 });
  }

  function resultSheet(g, S) {
    g.fillStyle = "rgba(10,7,5,0.66)";
    g.fillRect(0, 0, 1280, 720);
    const won = S.screen === "victory";
    g.fillStyle = PANEL_FILL;
    roundedPath(g, 390, 150, 500, 420, 18);
    g.fill();
    g.strokeStyle = won ? EMBER_GOLD : FOE_RED;
    g.lineWidth = 2.4;
    roundedPath(g, 390, 150, 500, 420, 18);
    g.stroke();
    ink(g, won ? "🏆 VICTORY" : "💀 DEFEAT", 640, 226, 46,
        won ? EMBER_GOLD : "#ffb0a0", "center", "bold");
    const verdict = won
      ? (S.mapIndex >= CHAPTERS.length - 1
          ? "The Ash Warlord falls. The ember war is over!"
          : S.map.short + " is yours. The road onward is open.")
      : "Your heroes have fallen on " + S.map.short + ". Regroup and try again.";
    inkWrapped(g, verdict, 450, 262, 380, 16.5, PARCHMENT, 22);
    const standing = S.units.filter((u) => u.side === "player" && u.alive).length;
    ink(g, "Turns taken: " + S.turn + "      Heroes standing: " + standing + " / 5",
        640, 336, 16, FADED, "center");
    ink(g, "Enemies defeated: " + S.kills + "      Damage dealt: " + S.damageDealt,
        640, 364, 16, FADED, "center");
    if (won && S.mapIndex < CHAPTERS.length - 1) {
      uiButton(g, S, "nextmap", 500, 396, 280, 52,
               "▶  Next map: " + CHAPTERS[S.mapIndex + 1].short,
               { primary: true, size: 17 });
    } else if (won) {
      uiButton(g, S, "restartcampaign", 500, 396, 280, 52,
               "↻  Play the campaign again", { primary: true, size: 16 });
    } else {
      uiButton(g, S, "retry", 500, 396, 280, 52,
               "↻  Retry this map", { primary: true, size: 17 });
    }
    uiButton(g, S, "title", 540, 462, 200, 44, "Campaign map", { size: 15 });
  }

  // ---- one whole frame ------------------------------------------------------------------------------
  function frame(g, S, now) {
    S.buttons = [];
    backdrop(g, now);
    if (S.screen === "title") {
      titleSheet(g, S, now);
    } else {
      headerBar(g, S);
      battlefield(g, S, now);
      sidePanel(g, S, now);
      uiButton(g, S, "mute", 1164, 16, 42, 36, S.muted ? "🔇" : "🔊", { size: 15 });
      uiButton(g, S, "help", 1212, 16, 42, 36, "?", { size: 17 });
      if (S.screen === "victory" || S.screen === "defeat") resultSheet(g, S);
    }
    if (S.showHelp) helpSheet(g, S);
  }

  return { frame, figure: paintFigure, cellLeft, cellTop, midX, midY };
})();
