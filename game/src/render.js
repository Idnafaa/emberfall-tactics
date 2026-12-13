"use strict";
/*
 * Emberfall Tactics — lapisan gambar.
 *
 * Tidak ada satu pun berkas gambar di game ini: ubin medan, sosok unit
 * beserta perlengkapan kelasnya, overlay jangkauan, panel perintah,
 * pita urutan giliran, dan lembar judul/bantuan/hasil semuanya digambar
 * dari bentuk canvas. Berkas ini hanya membaca state S; ia tidak pernah
 * mengubah aturan main. Satu-satunya tulisan ke state adalah daftar
 * tombol (S.buttons) yang diisi ulang tiap frame untuk hit-testing klik.
 */

const Painter = (() => {
  // Warna yang dipakai bersama oleh semua panel dan label.
  const INK_LIGHT = "#f3e9d2"; // teks utama di atas panel gelap
  const INK_DIM = "#c9b896"; // teks pendukung yang lebih redup
  const PANEL_BG = "rgba(38,29,20,0.94)";
  const PANEL_EDGE = "rgba(255,190,110,0.35)";
  const GOLD = "#f0b95a";
  const BLUE = "#57a7e8";
  const RED = "#e85d4f";
  const GREEN = "#6fce62";

  /* ---------- primitif kecil ---------- */

  // Jalur persegi sudut membulat; pemanggil yang menentukan isi/garisnya.
  function roundedBox(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // Kotak membulat yang langsung diisi, opsional sekalian digaris tepi.
  function panel(g, x, y, w, h, r, fill, stroke, strokeWidth) {
    g.fillStyle = fill;
    roundedBox(g, x, y, w, h, r);
    g.fill();
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = strokeWidth || 1.4;
      roundedBox(g, x, y, w, h, r);
      g.stroke();
    }
  }

  // Poligon dari daftar titik [x,y,...] datar, diisi satu warna.
  function poly(g, pts, fill) {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
    g.fill();
  }

  // Cakram penuh; dipakai untuk kepala, chip, partikel, dan matahari.
  function disc(g, cx, cy, r, fill) {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }

  // Elips penuh dengan rotasi opsional (bayangan, badan kuda, batu lava).
  function blob(g, cx, cy, rx, ry, fill, rot) {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, rot || 0, 0, Math.PI * 2);
    g.fill();
  }

  // Garis lurus satu segmen dengan ujung membulat.
  function strokeSeg(g, x1, y1, x2, y2, colour, width) {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }

  // Satu baris teks. Bobot/keluarga font boleh dikosongkan.
  function text(g, str, x, y, size, colour, align, weight, family) {
    g.font = (weight || "") + " " + size + "px " + (family || "Georgia, serif");
    g.fillStyle = colour || INK_LIGHT;
    g.textAlign = align || "left";
    g.textBaseline = "alphabetic";
    g.fillText(str, x, y);
  }

  // Paragraf yang dibungkus per kata; mengembalikan y baris terakhirnya.
  function wrapped(g, str, x, y, maxWidth, size, colour, lineHeight) {
    g.font = size + "px Georgia, serif";
    const step = lineHeight || size + 4;
    let line = "";
    let cursorY = y;
    for (const word of String(str).split(" ")) {
      const trial = line === "" ? word : line + " " + word;
      if (line !== "" && g.measureText(trial).width > maxWidth) {
        text(g, line, x, cursorY, size, colour);
        cursorY += step;
        line = word;
      } else {
        line = trial;
      }
    }
    if (line !== "") text(g, line, x, cursorY, size, colour);
    return cursorY;
  }

  // Acak semu yang stabil per ubin, supaya dekorasi tidak berkedip.
  function noise(x, y, salt) {
    let n = (x * 374761393 + y * 668265263 + (salt || 0) * 2246822519) >>> 0;
    n = (n ^ (n >> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >> 16)) >>> 0) / 4294967295;
  }

  // Geometri ubin: tepi kiri/atas dan titik tengah sebuah sel grid.
  const cellLeft = (x) => ORIGIN_X + x * CELL;
  const cellTop = (y) => ORIGIN_Y + y * CELL;
  const midX = (x) => cellLeft(x) + CELL / 2;
  const midY = (y) => cellTop(y) + CELL / 2;

  /* ---------- latar ---------- */

  function backdrop(g, now) {
    const wash = g.createLinearGradient(0, 0, 0, 720);
    wash.addColorStop(0, "#241a12");
    wash.addColorStop(0.55, "#1b130d");
    wash.addColorStop(1, "#120d09");
    g.fillStyle = wash;
    g.fillRect(0, 0, 1280, 720);
    // Bara kecil yang melayang naik menembus gelap.
    for (let i = 0; i < 42; i++) {
      const mx = (noise(i, 7, 3) * 1280 + now * 0.008 * (1 + noise(i, 1))) % 1280;
      const my = 720 - ((noise(i, 9, 5) * 720 + now * 0.02 * (0.5 + noise(i, 2))) % 720);
      const green = 150 + Math.floor(noise(i, 3) * 70);
      const alpha = 0.10 + noise(i, 4) * 0.22;
      disc(g, mx, my, 1.4 + noise(i, 6) * 1.8,
           "rgba(255," + green + ",70," + alpha + ")");
    }
  }

  /* ---------- ubin medan ---------- */

  // Warna dasar tiap jenis medan sebelum ornamennya digambar.
  function groundBase(kind, checker, palette) {
    switch (kind) {
      case "~": return "#2e6b8a";
      case "L": return "#5a2418";
      case "s": return checker ? "#a08a64" : "#97815e";
      case "r":
      case "B": return checker ? "#9a8461" : "#8f7a58";
      case "T": return "#8d8578";
      default: return checker ? palette.ground : palette.groundAlt;
    }
  }

  function paintGround(g, S, x, y, now) {
    const kind = S.map.rows[y][x];
    const px = cellLeft(x);
    const py = cellTop(y);
    const checker = (x + y) % 2 === 0;

    g.fillStyle = groundBase(kind, checker, S.map.palette);
    g.fillRect(px, py, CELL, CELL);

    // Bintik tekstur dan tepi atas yang menangkap cahaya, sama di semua ubin.
    g.fillStyle = "rgba(0,0,0,0.10)";
    for (let i = 0; i < 5; i++) {
      g.fillRect(px + 6 + noise(x, y, i) * 56,
                 py + 6 + noise(x, y, i + 9) * 56, 3, 2);
    }
    g.fillStyle = "rgba(255,255,255,0.05)";
    g.fillRect(px, py, CELL, 2);

    const ornament = GROUND_ORNAMENTS[kind];
    if (ornament) ornament(g, px, py, x, y, now);

    g.strokeStyle = "rgba(30,22,14,0.35)";
    g.lineWidth = 1;
    g.strokeRect(px + 0.5, py + 0.5, CELL - 1, CELL - 1);
  }

  // Ornamen per karakter legenda; ubin polos tidak punya entri di sini.
  const GROUND_ORNAMENTS = {
    F(g, px, py, x, y) { // tiga pinus thornwood
      for (let i = 0; i < 3; i++) {
        const tx = px + 16 + i * 19 + noise(x, y, i + 20) * 6;
        const ty = py + 52 - (i % 2) * 14;
        g.fillStyle = "#4a3520";
        g.fillRect(tx - 2, ty - 12, 4, 14);
        poly(g, [tx, ty - 44, tx - 14, ty - 10, tx + 14, ty - 10],
             i % 2 ? "#2f5d33" : "#386b3a");
        poly(g, [tx, ty - 44, tx - 7, ty - 24, tx + 2, ty - 24],
             "rgba(255,255,255,0.13)");
      }
    },
    H(g, px, py) { // bukit tinggi bertopi salju
      poly(g, [px + 6, py + 58, px + 35, py + 14, px + 64, py + 58], "#8a7a5c");
      poly(g, [px + 35, py + 14, px + 64, py + 58, px + 35, py + 58], "#a08c68");
      poly(g, [px + 35, py + 14, px + 27, py + 27, px + 43, py + 27], "#e8e0cc");
      text(g, "▲", px + 56, py + 20, 13, "rgba(255,240,200,0.85)", "center", "bold");
    },
    "~"(g, px, py, x, y, now) { // gelombang sungai yang bergerak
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
    },
    B(g, px, py) { // jembatan papan
      g.fillStyle = "#7d6a4c";
      g.fillRect(px, py + 8, CELL, CELL - 16);
      for (let i = 1; i < 5; i++) {
        strokeSeg(g, px + i * 14, py + 8, px + i * 14, py + CELL - 8,
                  "rgba(60,45,28,0.7)", 2);
      }
      g.fillStyle = "#5d4c34";
      g.fillRect(px, py + 4, CELL, 6);
      g.fillRect(px, py + CELL - 10, CELL, 6);
    },
    L(g, px, py, x, y, now) { // kolam lava berpijar
      const glow = 0.6 + Math.sin(now / 480 + x * 2.1 + y) * 0.18;
      poly(g, [px + 4, py + 22, px + 26, py + 8, px + 52, py + 14,
               px + 66, py + 34, px + 54, py + 58, px + 24, py + 64,
               px + 6, py + 50],
           "rgba(196,64,26," + glow + ")");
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
      blob(g, px + 18, py + 54, 10, 6, "#2e140c", 0.5);
      blob(g, px + 52, py + 16, 8, 5, "#2e140c", -0.4);
    },
    "#"(g, px, py) { // batu cadas
      poly(g, [px + 10, py + 60, px + 18, py + 24, px + 36, py + 10,
               px + 56, py + 28, px + 62, py + 60], "#6e675e");
      poly(g, [px + 36, py + 10, px + 56, py + 28, px + 40, py + 60,
               px + 28, py + 60], "#857d72");
    },
    V(g, px, py) { // pondok desa
      g.fillStyle = "#c9b18a";
      g.fillRect(px + 13, py + 30, 44, 30);
      poly(g, [px + 8, py + 32, px + 35, py + 12, px + 62, py + 32], "#8c4a30");
      g.fillStyle = "#5d4028";
      g.fillRect(px + 30, py + 42, 11, 18);
      g.fillStyle = "#ffd98a";
      g.fillRect(px + 17, py + 38, 8, 8);
      g.fillRect(px + 46, py + 38, 8, 8);
    },
    T(g, px, py) { // benteng jaga dengan panji
      g.fillStyle = "#7d7668";
      g.fillRect(px + 12, py + 18, 46, 44);
      g.fillStyle = "#948c7c";
      for (let i = 0; i < 4; i++) g.fillRect(px + 12 + i * 12, py + 10, 8, 10);
      g.fillStyle = "#4e463c";
      g.fillRect(px + 30, py + 40, 11, 22);
      poly(g, [px + 35, py + 10, px + 35, py - 2, px + 50, py + 4,
               px + 35, py + 8], "#c8452e");
      strokeSeg(g, px + 35, py + 12, px + 35, py - 2, "#3a342c", 2);
    },
    r(g, px, py) { // bekas roda di jalan tua
      g.fillStyle = "rgba(90,72,48,0.55)";
      g.fillRect(px + 4, py + 30, 12, 4);
      g.fillRect(px + 30, py + 38, 14, 4);
      g.fillRect(px + 52, py + 28, 10, 4);
    },
  };

  /* ---------- overlay jangkauan ---------- */

  function paintOverlays(g, S, now) {
    const pulse = 0.55 + Math.sin(now / 260) * 0.18;
    const tileBox = (x, y, inset) => {
      roundedBox(g, cellLeft(x) + inset, cellTop(y) + inset,
                 CELL - inset * 2, CELL - inset * 2, 9);
    };
    const ring = (x, y, colour, width) => {
      g.strokeStyle = colour;
      g.lineWidth = width || 3;
      tileBox(x, y, 4);
      g.stroke();
    };
    // Ubin sasaran berwarna: isian berdenyut + cincin terang + ikon sudut.
    const targetTiles = (tiles, fillRgb, ringColour, icon, iconColour,
                         iconSize, baseAlpha) => {
      for (const t of tiles || []) {
        g.fillStyle = "rgba(" + fillRgb + "," +
                      (baseAlpha + pulse * 0.2) + ")";
        tileBox(t.x, t.y, 3);
        g.fill();
        ring(t.x, t.y, ringColour);
        if (icon) {
          text(g, icon, midX(t.x) + 22, cellTop(t.y) + 20, iconSize,
               iconColour, "center", "bold");
        }
      }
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
        const comma = key.indexOf(",");
        const x = Number(key.slice(0, comma));
        const y = Number(key.slice(comma + 1));
        g.fillStyle = "rgba(232,70,50,0.26)";
        g.fillRect(cellLeft(x) + 2, cellTop(y) + 2, CELL - 4, CELL - 4);
        g.strokeStyle = "rgba(255,110,90,0.45)";
        g.lineWidth = 1.6;
        g.strokeRect(cellLeft(x) + 3.5, cellTop(y) + 3.5, CELL - 7, CELL - 7);
      }
    }
    targetTiles(S.attackTiles, "232,93,79", "rgba(255,170,150,0.95)",
                "⚔", "#ffd9d0", 17, 0.34);
    // Heal memakai denyut yang sedikit lebih lembut daripada serangan.
    for (const t of S.healTiles || []) {
      g.fillStyle = "rgba(111,206,98," + (0.30 + pulse * 0.18) + ")";
      tileBox(t.x, t.y, 3);
      g.fill();
      ring(t.x, t.y, "rgba(190,255,180,0.95)");
      text(g, "✚", midX(t.x) + 22, cellTop(t.y) + 20, 16, "#e2ffd9",
           "center", "bold");
    }
    targetTiles(S.abilityTiles, "240,185,90", "rgba(255,220,150,0.95)",
                null, null, 0, 0.32);

    // Pratinjau jalur bertitik menuju ubin yang diarahkan kursor.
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
      disc(g, midX(last.x), midY(last.y), 6, "#fff3d0");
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
    if (S.cursor) { // kursor keyboard: empat siku emas di sudut ubin
      const cx = cellLeft(S.cursor.x);
      const cy = cellTop(S.cursor.y);
      const arm = 14;
      const corners = [
        [cx + 3, cy + 3, 1, 1],
        [cx + CELL - 3, cy + 3, -1, 1],
        [cx + CELL - 3, cy + CELL - 3, -1, -1],
        [cx + 3, cy + CELL - 3, 1, -1],
      ];
      g.strokeStyle = GOLD;
      g.lineWidth = 2;
      g.beginPath();
      for (const [ox, oy, sx, sy] of corners) {
        g.moveTo(ox, oy + sy * arm);
        g.lineTo(ox, oy);
        g.lineTo(ox + sx * arm, oy);
      }
      g.stroke();
    }
  }

  /* ---------- sosok unit ---------- */

  // Kelas berjubah panjang; sisanya berkaki atau berkuda.
  const ROBED = new Set(["cleric", "mage", "hexer"]);
  // Kelas berat yang membawa perisai di lengan belakang.
  const SHIELDED = new Set(["knight", "warlord", "brute"]);

  // Kuda cavalier digambar dulu, penunggangnya menyusul di atasnya.
  function paintHorse(g, arch) {
    blob(g, 0, 12, 24, 11, "#6b4a2e");
    blob(g, 22, 2, 9, 6, "#6b4a2e", -0.6);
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

  // Penutup kepala khas tiap kelas; headY adalah pusat kepala.
  function paintHeadgear(g, u, arch, headY) {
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
        poly(g, [-12, headY - 4, 2, headY - 26, 11, headY - 4], arch.color);
        g.fillStyle = arch.color;
        g.fillRect(-13, headY - 6, 26, 4);
        disc(g, 2, headY - 26, 3, "#ffd98a");
        break;
      }
      case "cleric": {
        g.fillStyle = "#f5efdd";
        g.beginPath();
        g.arc(0, headY - 2, 10.5, Math.PI * 0.95, Math.PI * 2.05);
        g.fill();
        g.fillRect(-11, headY - 4, 4, 16);
        g.fillRect(7, headY - 4, 4, 16);
        g.fillStyle = GOLD;
        g.fillRect(-1.5, headY - 14, 3, 8);
        g.fillRect(-4, headY - 11.5, 8, 3);
        break;
      }
      case "archer":
      case "skirmisher":
      case "crossbow": {
        g.fillStyle = arch.color;
        g.beginPath();
        g.arc(0, headY - 2, 10, Math.PI * 0.9, Math.PI * 2.1);
        g.fill();
        poly(g, [-10, headY - 2, -14, headY + 12, -6, headY + 8], arch.color);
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
  }

  // Senjata di tangan depan (handX, handY), khas tiap kelas.
  function paintWeapon(g, u, handX, handY, now) {
    switch (u.cls) {
      case "knight":
      case "warlord":
      case "skirmisher": {
        strokeSeg(g, handX, handY, handX + 13, handY - 15, "#dfe7ee", 3.4);
        strokeSeg(g, handX - 3, handY - 3, handX + 4, handY + 3, GOLD, 3);
        break;
      }
      case "cavalier": {
        strokeSeg(g, handX - 8, handY + 8, handX + 22, handY - 12, "#c9a86a", 3.4);
        poly(g, [handX + 22, handY - 12, handX + 15, handY - 13,
                 handX + 18, handY - 6], "#dfe7ee");
        poly(g, [handX + 10, handY - 6, handX + 2, handY - 2,
                 handX + 9, handY + 1], "#c8452e");
        break;
      }
      case "archer": {
        g.strokeStyle = "#7d5a33";
        g.lineWidth = 3;
        g.beginPath();
        g.arc(handX + 4, handY - 4, 15, -1.15, 1.15);
        g.stroke();
        strokeSeg(g,
                  handX + 4 + Math.cos(-1.15) * 15,
                  handY - 4 + Math.sin(-1.15) * 15,
                  handX + 4 + Math.cos(1.15) * 15,
                  handY - 4 + Math.sin(1.15) * 15,
                  "rgba(245,240,225,0.9)", 1.4);
        break;
      }
      case "crossbow": {
        strokeSeg(g, handX - 2, handY + 4, handX + 16, handY - 6, "#7d5a33", 3.4);
        strokeSeg(g, handX + 12, handY - 14, handX + 18, handY + 2, "#7d5a33", 3.4);
        break;
      }
      case "mage":
      case "hexer": {
        strokeSeg(g, handX, handY + 12, handX + 5, handY - 24, "#6b4a2e", 3.2);
        const glow = 0.7 + Math.sin(now / 300 + (u.bobSeed || 0)) * 0.3;
        disc(g, handX + 5, handY - 27, 5.5,
             u.cls === "mage" ? "rgba(255,150,60," + glow + ")"
                              : "rgba(200,130,255," + glow + ")");
        disc(g, handX + 5, handY - 27, 2.2, "#fff3d0");
        break;
      }
      case "cleric": {
        strokeSeg(g, handX, handY + 8, handX + 4, handY - 16, "#8a6d2f", 3.2);
        g.fillStyle = GOLD;
        g.fillRect(handX + 2.4, handY - 24, 3.4, 11);
        g.fillRect(handX - 1.4, handY - 20.5, 11, 3.4);
        break;
      }
      case "brute": {
        strokeSeg(g, handX, handY + 6, handX + 10, handY - 16, "#6b4a2e", 4);
        panel(g, handX + 4, handY - 26, 15, 13, 3, "#857d72");
        break;
      }
      default:
        break;
    }
  }

  // Satu petarung dari bentuk-bentuk dasar: tunggangan, jubah atau kaki,
  // badan, penutup kepala, lalu senjata. Musuh menghadap kiri, hero kanan.
  function paintFigure(g, u, cx, cy, scale, now, opts) {
    const arch = ARCHETYPES[u.cls];
    const s = scale || 1;
    const still = opts && opts.still;
    const bob = still ? 0 : Math.sin(now / 420 + (u.bobSeed || 0)) * 1.6 * s;
    g.save();
    g.translate(cx, cy + bob);
    g.scale((u.side === "enemy" ? -1 : 1) * s, s);
    if (u.flashUntil && now < u.flashUntil) g.globalAlpha = 0.55;
    if (u.acted && u.side === "player" && !(opts && opts.card)) {
      g.globalAlpha = Math.min(g.globalAlpha, 0.55);
    }

    if (u.cls === "cavalier") paintHorse(g, arch);

    const hipY = u.cls === "cavalier" ? -4 : 14;
    if (ROBED.has(u.cls)) {
      poly(g, [-11, 26, -7, hipY - 8, 8, hipY - 8, 12, 26], arch.color);
    } else if (u.cls !== "cavalier") {
      g.fillStyle = "#3c342a";
      g.fillRect(-9, hipY, 7, 14);
      g.fillRect(3, hipY, 7, 14);
      g.fillStyle = "#2a231c";
      g.fillRect(-10, hipY + 13, 9, 4);
      g.fillRect(2, hipY + 13, 9, 4);
    }

    // Badan, selempang, dan perisai untuk kelas berat.
    panel(g, -11, hipY - 16, 23, 19, 6, arch.color);
    g.fillStyle = arch.trim;
    g.fillRect(-11, hipY - 4, 23, 4);
    if (SHIELDED.has(u.cls)) {
      panel(g, -9, hipY - 15, 8, 16, 4, "rgba(255,255,255,0.28)");
      g.fillStyle = arch.trim;
      g.beginPath();
      g.moveTo(-16, hipY - 14);
      g.lineTo(-6, hipY - 14);
      g.lineTo(-6, hipY + 2);
      g.quadraticCurveTo(-11, hipY + 8, -16, hipY + 2);
      g.closePath();
      g.fill();
      disc(g, -11, hipY - 6, 3.4, arch.color);
    }

    const headY = hipY - 26;
    disc(g, 0, headY, 9, "#eec39a");
    disc(g, 3.4, headY - 1, 1.5, "#2c2118");
    paintHeadgear(g, u, arch, headY);

    // Lengan depan menuju gagang senjata.
    const handX = 13;
    const handY = hipY - 6;
    strokeSeg(g, 8, hipY - 10, handX, handY, "#eec39a", 4);
    paintWeapon(g, u, handX, handY, now);
    g.restore();
  }

  // Unit hidup di papan: cincin tim, sosok, papan nama, bilah HP.
  function paintCombatant(g, u, now) {
    if (!u.alive) return;
    const cx = u.px;
    const cy = u.py;
    blob(g, cx, cy + 26, 24, 8, "rgba(0,0,0,0.30)");
    g.strokeStyle = u.side === "player"
      ? "rgba(120,190,255,0.95)" : "rgba(255,120,100,0.95)";
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(cx, cy + 26, 24, 8, 0, 0, Math.PI * 2);
    g.stroke();

    const scale = ARCHETYPES[u.cls].boss ? 1.22 : 1.05;
    paintFigure(g, u, cx, cy, scale, now);

    const plate = (ARCHETYPES[u.cls].boss ? "★ " : "") + u.name;
    g.font = "bold 11.5px Georgia, serif";
    const plateW = Math.max(54, g.measureText(plate).width + 12);
    const plateX = cx - plateW / 2;
    const plateY = Math.max(ORIGIN_Y + 15, cy - 52 * scale);
    panel(g, plateX - 3, plateY - 13, plateW + 6, 24, 5, "rgba(20,14,10,0.72)");
    text(g, plate, cx, plateY - 2, 11.5,
         u.side === "player" ? "#cfe6ff" : "#ffd2c8", "center", "bold");
    g.fillStyle = "#3a2c20";
    g.fillRect(plateX, plateY + 2, plateW, 6);
    const hpFrac = Math.max(0, u.hp / u.maxHp);
    g.fillStyle = hpFrac > 0.5 ? GREEN : hpFrac > 0.25 ? GOLD : RED;
    g.fillRect(plateX, plateY + 2, plateW * hpFrac, 6);
    text(g, String(u.hp), cx + plateW / 2 + 12, plateY + 8, 11,
         INK_LIGHT, "center", "bold");
    if (u.level > 1) {
      text(g, "Lv" + u.level, plateX - 2, plateY + 8, 10, GOLD, "right", "bold");
    }
    if (u.acted && u.side === "player") {
      text(g, "✓", cx + 24, cy + 22, 16, "#bfe8b8", "center", "bold");
    }
  }

  /* ---------- widget ---------- */

  // Menggambar tombol dan, kecuali nonaktif, mendaftarkan kotak kliknya.
  function uiButton(g, S, id, x, y, w, h, label, opts) {
    const o = opts || {};
    const hovered = S.mouse && S.mouse.x >= x && S.mouse.x <= x + w &&
                    S.mouse.y >= y && S.mouse.y <= y + h;
    const fill = o.disabled ? "rgba(70,58,44,0.85)"
      : o.primary ? (hovered ? "#c97e2e" : "#a8661f")
      : (hovered ? "rgba(96,74,50,0.95)" : "rgba(62,48,34,0.95)");
    panel(g, x, y, w, h, 8, fill,
          o.primary ? GOLD : PANEL_EDGE, o.primary ? 2 : 1.4);
    text(g, label, x + w / 2, y + h / 2 + 6, o.size || 16,
         o.disabled ? "#9a8a72" : "#fff3d8", "center", "bold");
    if (!o.disabled) S.buttons.push({ id, x, y, w, h });
    return hovered;
  }

  // Bilah statistik mini berlabel: ATK/DEF/MOV pada kartu unit.
  function statBar(g, x, y, w, label, value, max, colour) {
    text(g, label, x, y + 4, 12.5, INK_DIM, "left", "bold");
    panel(g, x + 38, y - 6, w, 10, 4, "rgba(0,0,0,0.45)");
    panel(g, x + 38, y - 6, Math.max(4, w * Math.min(1, value / max)), 10, 4,
          colour);
    text(g, String(value), x + 44 + w, y + 4, 13, INK_LIGHT, "left", "bold");
  }

  /* ---------- bilah kepala + pita urutan ---------- */

  function headerBar(g, S) {
    panel(g, 14, 10, 1252, 48, 10, PANEL_BG, PANEL_EDGE, 1.4);
    text(g, "🔥 EMBERFALL TACTICS", 30, 41, 21, GOLD, "left", "bold");
    text(g, S.map.name, 330, 41, 18, INK_LIGHT, "left", "bold");
    text(g, "🎯 " + S.map.objective, 610, 41, 15.5, INK_DIM);
    const phaseWord = S.screen !== "battle" ? ""
      : S.phase === "player" ? "▶ YOUR TURN"
      : S.phase === "enemy" ? "▶ ENEMY TURN" : "…";
    text(g, "Turn " + S.turn + "   " + phaseWord, 1152, 41, 17,
         S.phase === "player" ? "#a8dcff" : "#ffb0a0", "right", "bold");
  }

  // Semua unit hidup terurut kecepatan; yang sudah bertindak meredup,
  // yang sedang bertindak memakai cincin emas.
  function speedRibbon(g, S, x, y, w) {
    text(g, "TURN ORDER  ·  by speed", x, y + 4, 12.5, INK_DIM, "left", "bold");
    const order = S.units
      .filter((u) => u.alive)
      .sort((a, b) => b.spd - a.spd || a.id - b.id);
    const chip = Math.min(38, (w - 4) / Math.max(1, order.length));
    order.forEach((u, i) => {
      const cx = x + 4 + i * chip + chip / 2;
      const cy = y + 30;
      g.globalAlpha = u.acted ? 0.38 : 1;
      disc(g, cx, cy, chip / 2 - 2,
           u.side === "player" ? "rgba(52,88,130,0.9)" : "rgba(120,52,44,0.9)");
      g.strokeStyle = S.acting === u ? GOLD : "rgba(255,255,255,0.35)";
      g.lineWidth = S.acting === u ? 3.4 : 1.4;
      g.beginPath();
      g.arc(cx, cy, chip / 2 - 2, 0, Math.PI * 2);
      g.stroke();
      text(g, ARCHETYPES[u.cls].glyph, cx, cy + 6, 16, "#fff", "center", "bold");
      g.globalAlpha = 1;
      if (u.acted) {
        text(g, "✓", cx + chip / 2 - 6, cy - chip / 2 + 8, 11,
             "#bfe8b8", "center", "bold");
      }
    });
    return y + 52;
  }

  /* ---------- kartu unit + ramalan duel ---------- */

  // Warna bilah HP menurut sisa nyawa: hijau, emas, lalu merah.
  function hpColour(frac) {
    if (frac > 0.5) return GREEN;
    if (frac > 0.25) return GOLD;
    return RED;
  }

  function unitCard(g, u, x, y, w, now) {
    const arch = ARCHETYPES[u.cls];
    panel(g, x, y, w, 152, 10, "rgba(0,0,0,0.28)",
          u.side === "player" ? "rgba(120,190,255,0.5)"
                              : "rgba(255,120,100,0.5)", 1.4);

    // Jendela potret dengan sosok pada skala kartu.
    g.save();
    roundedBox(g, x + 8, y + 8, 86, 96, 8);
    g.clip();
    const portraitWash = g.createLinearGradient(x, y, x, y + 112);
    portraitWash.addColorStop(0, u.side === "player" ? "#33506e" : "#5e322c");
    portraitWash.addColorStop(1, "#241a12");
    g.fillStyle = portraitWash;
    g.fillRect(x + 8, y + 8, 86, 96);
    paintFigure(g, u, x + 51, y + 58, 1.3, now, { card: true });
    g.restore();

    text(g, u.name, x + 106, y + 30, 20, INK_LIGHT, "left", "bold");
    text(g, arch.label + " · Lv " + u.level + " · " + arch.weapon,
         x + 106, y + 50, 13.5, INK_DIM);
    text(g, "HP " + u.hp + " / " + u.maxHp, x + 106, y + 72, 15,
         u.hp / u.maxHp > 0.3 ? "#bfe8b8" : "#ffb0a0", "left", "bold");
    panel(g, x + 106, y + 78, w - 122, 9, 4, "rgba(0,0,0,0.5)");
    panel(g, x + 106, y + 78, Math.max(5, (w - 122) * u.hp / u.maxHp), 9, 4,
          hpColour(u.hp / u.maxHp));

    if (u.side === "player") {
      text(g, "XP " + u.xp + " / 100", x + 106, y + 104, 12, INK_DIM);
      panel(g, x + 168, y + 96, w - 184, 6, 3, "rgba(0,0,0,0.5)");
      panel(g, x + 168, y + 96, Math.max(3, (w - 184) * u.xp / 100), 6, 3,
            GOLD);
    }

    const statsY = y + 120;
    statBar(g, x + 12, statsY, 42, "ATK", u.atk, 18, "#e88a5a");
    statBar(g, x + 130, statsY, 42, "DEF", u.def, 12, "#7ab3e8");
    statBar(g, x + 248, statsY, 42, "MOV", u.mov, 7, "#8fd07a");
    const rangeWord = u.range[0] === u.range[1]
      ? String(u.range[0]) : u.range[0] + "–" + u.range[1];
    const extras = [
      arch.magic ? "magic ignores ½ DEF" : "",
      arch.healer ? "heals " + arch.heal : "",
    ].filter(Boolean).map((s) => " · " + s).join("");
    text(g, "Range " + rangeWord + " · SPD " + u.spd + extras,
         x + 12, y + 144, 13, INK_DIM);
    return y + 160;
  }

  function duelForecast(g, S, x, y, w) {
    const f = S.forecast;
    panel(g, x, y, w, 84, 10, "rgba(90,32,24,0.92)",
          "rgba(255,150,120,0.65)", 1.6);
    text(g, "⚔ " + f.attacker.name + "  →  " + f.defender.name,
         x + 14, y + 26, 16.5, "#ffe2d8", "left", "bold");
    text(g, "Damage " + f.dmg + "    Hit " + f.hit + "%    Crit " + f.crit + "%" +
           (f.lethal ? "    ☠ LETHAL" : ""),
         x + 14, y + 48, 15.5, INK_LIGHT, "left", "bold");
    text(g, f.counter
          ? "Counter: " + f.counterDmg + " dmg at " + f.counterHit +
            "% if they survive"
          : "No counterattack — out of their range",
         x + 14, y + 70, 13.5, INK_DIM);
    text(g, "click = strike", x + w - 14, y + 74, 12, INK_DIM, "right");
    return y + 92;
  }

  // Kotak kemampuan yang sedang diarahkan (mode pilih ubin emas).
  function abilityBox(g, S, x, y, w) {
    const power = ARCHETYPES[S.selected.cls].ability;
    panel(g, x, y, w, 70, 10, "rgba(96,68,26,0.92)", GOLD, 1.4);
    text(g, "✦ " + power.name, x + 14, y + 25, 16, "#ffe9bd", "left", "bold");
    wrapped(g, power.blurb + "  Click a gold tile · Esc cancels.",
            x + 14, y + 45, w - 28, 13, INK_DIM, 16);
    return y + 78;
  }

  /* ---------- panel perintah ---------- */

  function sidePanel(g, S, now) {
    const x = SIDE_X;
    const w = SIDE_W;
    panel(g, x, ORIGIN_Y, w, 630, 12, PANEL_BG, PANEL_EDGE, 1.4);

    let y = speedRibbon(g, S, x + 16, ORIGIN_Y + 14, w - 32) + 6;

    const focus = S.forecast ? S.forecast.defender
      : (S.selected || S.hoverUnit || S.acting);
    if (focus) {
      y = unitCard(g, focus, x + 14, y, w - 28, now) + 4;
    } else {
      panel(g, x + 14, y, w - 28, 152, 10, "rgba(0,0,0,0.28)");
      wrapped(g, S.map.intro, x + 28, y + 34, w - 56, 15.5, INK_LIGHT, 21);
      text(g, "Click a blue-ringed hero to command them.",
           x + 28, y + 128, 14, GOLD, "left", "bold");
      y += 160;
    }

    if (S.forecast) y = duelForecast(g, S, x + 14, y, w - 28);
    else if (S.abilityMode && S.selected) y = abilityBox(g, S, x + 14, y, w - 28);

    // Tombol aksi dua kolom, lalu tombol akhir giliran selebar panel.
    const half = (w - 28 - 10) / 2;
    const canAct = S.phase === "player" && S.selected &&
                   !S.selected.acted && !S.animating;
    const power = S.selected ? ARCHETYPES[S.selected.cls].ability : null;
    const powerReady = canAct && S.selected.cd <= 0 && S.selected.moved;
    const abilityLabel = power
      ? "✦ " + power.name + (S.selected.cd > 0 ? " (" + S.selected.cd + ")" : "")
      : "✦ Ability";
    uiButton(g, S, "ability", x + 14, y, half, 37, abilityLabel,
             { disabled: !powerReady, size: 14.5 });
    uiButton(g, S, "wait", x + 24 + half, y, half, 37, "⏳ Wait",
             { disabled: !canAct || !S.selected.moved, size: 15 });
    y += 44;
    uiButton(g, S, "undo", x + 14, y, half, 33, "↩ Undo move",
             { disabled: !(canAct && S.selected.moved && !S.selected.acted),
               size: 14 });
    uiButton(g, S, "threat", x + 24 + half, y, half, 33,
             S.showThreat ? "👁 Threat: on" : "👁 Threat: off", { size: 14 });
    y += 40;
    uiButton(g, S, "endturn", x + 14, y, w - 28, 43,
             S.phase === "player" ? "▶  END TURN  (E)" : "Enemy is moving…",
             { primary: S.phase === "player",
               disabled: S.phase !== "player" || S.animating, size: 18 });
    y += 52;

    // Keterangan medan ubin yang diarahkan, atau petunjuk kontrol.
    const hoveredGround = S.hover ? GROUND[S.map.rows[S.hover.y][S.hover.x]] : null;
    if (hoveredGround) {
      text(g, "▦ " + hoveredGround.name, x + 16, y + 6, 14.5, GOLD,
           "left", "bold");
      y = wrapped(g, hoveredGround.blurb, x + 16, y + 26, w - 32, 13,
                  INK_DIM, 16) + 8;
    } else {
      text(g, "Mouse: select · move · attack    Tab: next hero    H: help",
           x + 16, y + 8, 12.5, INK_DIM);
      y += 22;
    }

    // Log pertempuran, terpaku di kaki panel.
    const logY = ORIGIN_Y + 630 - 100;
    panel(g, x + 14, logY, w - 28, 92, 9, "rgba(0,0,0,0.32)");
    text(g, "BATTLE LOG", x + 26, logY + 20, 11.5, INK_DIM, "left", "bold");
    S.log.slice(-4).forEach((line, i) => {
      text(g, "· " + line, x + 26, logY + 40 + i * 16, 13,
           i === 3 ? INK_LIGHT : INK_DIM);
    });
  }

  /* ---------- efek + spanduk ---------- */

  function fxLayer(g, S, now) {
    for (const p of S.projectiles) {
      strokeSeg(g, p.x - p.vx * 0.03, p.y - p.vy * 0.03, p.x, p.y, p.color, 3);
      disc(g, p.x, p.y, 3.4, "#fff3d0");
    }
    for (const p of S.particles) {
      g.globalAlpha = Math.max(0, 1 - (now - p.born) / p.life);
      disc(g, p.x, p.y, p.r, p.color);
    }
    g.globalAlpha = 1;
    for (const f of S.floaters) {
      const t = (now - f.born) / f.life;
      g.globalAlpha = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
      text(g, f.text, f.x, f.y - t * 46, f.size || 22, f.color,
           "center", "bold");
    }
    g.globalAlpha = 1;
  }

  function bannerLayer(g, S, now) {
    if (!S.banner || now > S.banner.until) return;
    const t = (now - S.banner.started) / (S.banner.until - S.banner.started);
    const alpha = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
    const colour = S.banner.color || GOLD;
    g.globalAlpha = Math.max(0, Math.min(1, alpha));
    g.fillStyle = "rgba(16,11,8,0.78)";
    g.fillRect(ORIGIN_X, 300, GRID_W * CELL, 104);
    g.fillStyle = colour;
    g.fillRect(ORIGIN_X, 300, GRID_W * CELL, 3);
    g.fillRect(ORIGIN_X, 401, GRID_W * CELL, 3);
    text(g, S.banner.text, ORIGIN_X + GRID_W * CELL / 2, 356, 44,
         colour, "center", "bold");
    if (S.banner.sub) {
      text(g, S.banner.sub, ORIGIN_X + GRID_W * CELL / 2, 388, 17,
           INK_LIGHT, "center");
    }
    g.globalAlpha = 1;
  }

  /* ---------- medan tempur ---------- */

  function battlefield(g, S, now) {
    g.save();
    if (S.shakeUntil && now < S.shakeUntil) {
      const magnitude = (S.shakeUntil - now) / 320 * 7;
      g.translate((Math.random() - 0.5) * magnitude,
                  (Math.random() - 0.5) * magnitude);
    }
    panel(g, ORIGIN_X - 8, ORIGIN_Y - 8,
          GRID_W * CELL + 16, GRID_H * CELL + 16, 14,
          "#2e2115", PANEL_EDGE, 2);
    for (let y = 0; y < GRID_H; y++) {
      for (let x = 0; x < GRID_W; x++) paintGround(g, S, x, y, now);
    }
    paintOverlays(g, S, now);
    // Unit digambar dari belakang ke depan menurut posisi pikselnya.
    const byDepth = S.units
      .filter((u) => u.alive)
      .sort((a, b) => a.py - b.py);
    for (const u of byDepth) paintCombatant(g, u, now);
    fxLayer(g, S, now);
    g.restore();
    bannerLayer(g, S, now);
  }

  /* ---------- lembar judul ---------- */

  function titleSheet(g, S, now) {
    const sky = g.createLinearGradient(0, 0, 0, 720);
    sky.addColorStop(0, "#3a2a4a");
    sky.addColorStop(0.45, "#8c4a3a");
    sky.addColorStop(0.72, "#e08a4e");
    sky.addColorStop(1, "#2b1d13");
    g.fillStyle = sky;
    g.fillRect(0, 0, 1280, 720);
    disc(g, 640, 430, 140, "rgba(255,190,110,0.35)");
    disc(g, 640, 430, 92, "#ffd98a");

    // Punggungan gunung dan siluet benteng di kanan.
    poly(g, [0, 520, 180, 360, 330, 500, 520, 380, 720, 520, 920, 370,
             1100, 500, 1280, 400, 1280, 720, 0, 720], "#46304a");
    g.fillStyle = "#2b1d2e";
    g.fillRect(1052, 300, 54, 190);
    g.fillRect(1042, 282, 74, 26);
    g.fillRect(1120, 350, 40, 140);
    g.fillRect(1112, 334, 56, 22);
    poly(g, [1079, 282, 1079, 248, 1114, 260, 1079, 272], "#c8452e");
    g.fillStyle = "#ffd98a";
    g.fillRect(1070, 330, 10, 14);
    g.fillRect(1134, 386, 9, 12);
    g.fillStyle = "#1d130d";
    g.fillRect(0, 560, 1280, 160);
    for (let i = 0; i < 26; i++) { // siluet pinus di sepanjang tepi air
      const tx = 24 + i * 50 + noise(i, 4) * 22;
      const th = 46 + noise(i, 8) * 40;
      poly(g, [tx, 575 - th, tx - 15, 578, tx + 15, 578], "#160f0a");
    }

    text(g, "EMBERFALL", 640, 138, 86, "#ffe9bd", "center", "bold");
    text(g, "T A C T I C S", 640, 192, 40, GOLD, "center", "bold");
    text(g, "Five heroes. Three maps. One ember war to end.",
         640, 232, 19, "#f3e9d2", "center", "italic");

    // Rombongan hero berbaris di tepi air.
    ["knight", "cavalier", "archer", "mage", "cleric"].forEach((cls, i) => {
      paintFigure(g, { cls, side: "player", bobSeed: i * 1.7, acted: false },
                  440 + i * 100, 512, 1.55, now);
    });

    // Simpul peta kampanye: bab selesai, terbuka, dan terkunci.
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
      disc(g, nx, ny, 27,
           done ? "#4e7a3a" : open ? "#a8661f" : "rgba(70,58,44,0.9)");
      g.strokeStyle = GOLD;
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(nx, ny, 27, 0, Math.PI * 2);
      g.stroke();
      text(g, done ? "✓" : open ? String(i + 1) : "🔒",
           nx, ny + 8, 21, "#fff3d8", "center", "bold");
      text(g, chapter.short, nx, ny + 50, 15,
           open ? INK_LIGHT : INK_DIM, "center", "bold");
      if (open) {
        S.buttons.push({ id: "map" + i, x: nx - 62, y: ny - 34, w: 124, h: 92 });
      }
    });

    uiButton(g, S, "start", 490, 268, 300, 56,
             "▶  BEGIN THE CAMPAIGN", { primary: true, size: 19 });
    uiButton(g, S, "help", 545, 338, 190, 42, "📜 How to play", { size: 16 });
    text(g, "Mouse + keyboard · sound on (M) · a complete offline game",
         640, 706, 13.5, INK_DIM, "center");
  }

  /* ---------- lembar bantuan + hasil ---------- */

  const LESSONS = [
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

  function helpSheet(g, S) {
    g.fillStyle = "rgba(10,7,5,0.72)";
    g.fillRect(0, 0, 1280, 720);
    panel(g, 290, 66, 700, 588, 16, PANEL_BG, GOLD, 2);
    text(g, "📜 How to play", 640, 116, 30, GOLD, "center", "bold");
    let y = 158;
    for (const [headline, detail] of LESSONS) {
      text(g, headline, 340, y, 16.5, INK_LIGHT, "left", "bold");
      y += 24;
      if (detail) {
        text(g, detail, 340, y, 15, INK_DIM);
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
    panel(g, 390, 150, 500, 420, 18, PANEL_BG, won ? GOLD : RED, 2.4);
    text(g, won ? "🏆 VICTORY" : "💀 DEFEAT", 640, 226, 46,
         won ? GOLD : "#ffb0a0", "center", "bold");
    const verdict = won
      ? (S.mapIndex >= CHAPTERS.length - 1
          ? "The Ash Warlord falls. The ember war is over!"
          : S.map.short + " is yours. The road onward is open.")
      : "Your heroes have fallen on " + S.map.short + ". Regroup and try again.";
    wrapped(g, verdict, 450, 262, 380, 16.5, INK_LIGHT, 22);
    const standing = S.units.filter((u) => u.side === "player" && u.alive).length;
    text(g, "Turns taken: " + S.turn + "      Heroes standing: " + standing + " / 5",
         640, 336, 16, INK_DIM, "center");
    text(g, "Enemies defeated: " + S.kills + "      Damage dealt: " + S.damageDealt,
         640, 364, 16, INK_DIM, "center");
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

  /* ---------- satu frame utuh ---------- */

  function frame(g, S, now) {
    S.buttons = [];
    backdrop(g, now);
    if (S.screen === "title") {
      titleSheet(g, S, now);
    } else {
      headerBar(g, S);
      battlefield(g, S, now);
      sidePanel(g, S, now);
      uiButton(g, S, "mute", 1164, 16, 42, 36, S.muted ? "🔇" : "🔊",
               { size: 15 });
      uiButton(g, S, "help", 1212, 16, 42, 36, "?", { size: 17 });
      if (S.screen === "victory" || S.screen === "defeat") resultSheet(g, S);
    }
    if (S.showHelp) helpSheet(g, S);
  }

  return { frame, figure: paintFigure, cellLeft, cellTop, midX, midY };
})();
