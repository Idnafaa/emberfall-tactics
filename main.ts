// Emberfall Tactics — entrypoint penyerahan (Node 22+, hanya pustaka standar).
//
// Tugas berkas ini sempit dan disengaja begitu: ia tidak menjalankan game,
// tidak menyentuh jaringan, dan tidak mengubah satu byte pun dari isi game.
// Yang ia lakukan hanya tiga hal, berurutan:
//   1. menyalin folder game/ dan screenshots/ ke direktori keluaran,
//   2. meminta vendor/makefun-game.ts menyusun dossier.json dari salinan itu,
//   3. berhenti dengan pesan yang bisa dibaca manusia bila ada yang kurang.
//
// Direktori keluaran bawaan adalah /output (tempat grader membaca hasil).
// Saat dijalankan di mesin sendiri, MAKEFUN_OUTPUT_DIR menggantikannya:
//   MAKEFUN_OUTPUT_DIR=/tmp/emberfall-out node main.ts
//
// Game-nya sendiri adalah halaman statis offline: game/index.html memuat
// empat skrip biasa (data, audio, render, game) tanpa modul, tanpa CDN,
// tanpa permintaan jaringan. Semua yang dilihat juri berasal dari folder itu.

import { cpSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

/** Folder tempat main.ts berada; semua sumber dihitung dari sini. */
const entryRoot = fileURLToPath(new URL('.', import.meta.url));

/** Tujuan penyerahan: /output di grader, folder bebas saat uji lokal. */
const outputRoot = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

/**
 * Batas yang diberlakukan gate bounty ini. Hanya text_max_bytes yang
 * membentuk isi dossier; sisanya adalah pagar penolakan — melewatinya
 * berarti entry ditolak sebelum dinilai, jadi lebih baik ketahuan di sini.
 */
const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163_840, // 160 KiB teks sumber di dalam dossier
  screenshots: { max: 4, max_bytes: 262_144 }, // maks 4 gambar, masing-masing 256 KiB
  game_max_files: 993, // entri di bawah game/ (berkas + folder)
  game_max_bytes: 50_331_648, // 48 MiB total isi game/
  game_path_max_bytes: 1000, // panjang path relatif terpanjang di game/
};

/** Nama folder yang wajib ikut tersalin, urutan salin tidak penting. */
const STAGED_FOLDERS = ['game', 'screenshots'] as const;

/** Kesalahan persiapan yang pesannya memang ditujukan untuk dibaca orang. */
class StagingProblem extends Error {
  readonly hint: string;
  constructor(message: string, hint: string) {
    super(message);
    this.name = 'StagingProblem';
    this.hint = hint;
  }
}

/** Benar bila path ada dan berupa direktori; tautan simbolik tidak dihitung. */
function isPlainDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Pastikan folder sumber ada sebelum menyalin apa pun. Menyalin separuh
 * lalu gagal di tengah hanya menyisakan keluaran setengah jadi yang
 * membingungkan, jadi semua pemeriksaan dilakukan di depan.
 */
function requireSourceFolders(): void {
  for (const folder of STAGED_FOLDERS) {
    const source = join(entryRoot, folder);
    if (!isPlainDirectory(source)) {
      throw new StagingProblem(
        `folder ${folder}/ tidak ditemukan di samping main.ts`,
        folder === 'game'
          ? 'game/ harus berisi index.html di akarnya beserta skrip pendukungnya.'
          : 'screenshots/ harus berisi 3–4 PNG/JPEG; yang pertama menurut nama adalah cover.',
      );
    }
  }
  const page = join(entryRoot, 'game', 'index.html');
  let pageIsFile = false;
  try {
    pageIsFile = statSync(page).isFile();
  } catch {
    pageIsFile = false;
  }
  if (!pageIsFile) {
    throw new StagingProblem(
      'game/index.html tidak ada',
      'Halaman pembuka game harus berada persis di akar folder game/.',
    );
  }
}

/** Hitung berkas di bawah sebuah folder, rekursif, untuk laporan ringkas. */
function countFilesUnder(dir: string): number {
  let total = 0;
  const pending: string[] = [dir];
  while (pending.length > 0) {
    const current = pending.pop() as string;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (entry.isDirectory()) pending.push(join(current, entry.name));
      else if (entry.isFile()) total += 1;
    }
  }
  return total;
}

/** Salin satu folder sumber ke keluaran, menimpa salinan lama bila ada. */
function stageFolder(folder: (typeof STAGED_FOLDERS)[number]): number {
  const from = join(entryRoot, folder);
  const to = join(outputRoot, folder);
  cpSync(from, to, { recursive: true, force: true });
  return countFilesUnder(to);
}

/** Format ukuran byte jadi KiB/MiB satu desimal untuk pesan log. */
function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1)} KiB`;
  return `${(kib / 1024).toFixed(2)} MiB`;
}

/**
 * Susun dossier dari salinan yang sudah ter-stage (bukan dari sumber),
 * supaya yang dinilai persis yang terkirim. buildDossier melempar
 * DossierError dengan alasan pertamanya; di sini alasan itu diteruskan
 * apa adanya karena sudah menyebut path dan batas yang dilanggar.
 */
function writeDossier(): number {
  let payload: Uint8Array;
  try {
    payload = buildDossier(outputRoot, GATE_CAPS);
  } catch (err) {
    if (err instanceof DossierError) {
      throw new StagingProblem(
        `dossier ditolak: ${err.message}`,
        'Perbaiki isi game/ atau screenshots/ sesuai batas gate, lalu jalankan lagi.',
      );
    }
    throw err;
  }
  if (payload.byteLength > DOSSIER_MAX_BYTES) {
    throw new StagingProblem(
      `dossier ${humanSize(payload.byteLength)} melewati batas ${humanSize(DOSSIER_MAX_BYTES)}`,
      'Kecilkan screenshot atau pangkas teks sumber di game/.',
    );
  }
  writeFileSync(join(outputRoot, 'dossier.json'), payload);
  return payload.byteLength;
}

/** Alur utama: periksa, salin, susun dossier, laporkan ringkas. */
function main(): void {
  requireSourceFolders();
  mkdirSync(outputRoot, { recursive: true });

  const staged = STAGED_FOLDERS.map((folder) => ({
    folder,
    files: stageFolder(folder),
  }));

  const dossierBytes = writeDossier();

  for (const { folder, files } of staged) {
    console.log(`emberfall: ${folder}/ tersalin (${files} berkas)`);
  }
  console.log(
    `emberfall: dossier.json tertulis (${humanSize(dossierBytes)}) di ${outputRoot}`,
  );
}

try {
  main();
} catch (err) {
  if (err instanceof StagingProblem) {
    console.error(`emberfall: gagal — ${err.message}`);
    console.error(`emberfall: petunjuk — ${err.hint}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
