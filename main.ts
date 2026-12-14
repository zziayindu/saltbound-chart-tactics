// Saltbound Chart — hand-in program.
// Copies game/ and screenshots/ into the output directory and writes
// dossier.json with the kit's buildDossier, byte for byte as the gate rebuilds it.
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Caps from the competition rules: 160 KiB dossier text, 4 screenshots of
// 256 KiB, game/ at most 993 entries / 48 MiB / 1000-byte paths.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function clearOutput(dir: string): void {
  // Never remove the output directory itself: in the grader it is a mount
  // point whose parent is not writable. Clear only its entries, and make
  // read-only leftovers from a previous run removable first.
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    return;
  }
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    makeWritable(path);
    rmSync(path, { recursive: true, force: true });
  }
}

function makeWritable(path: string): void {
  try {
    const st = statSync(path);
    if (st.isDirectory()) {
      for (const entry of readdirSync(path)) makeWritable(join(path, entry));
    }
    chmodSync(path, st.isDirectory() ? 0o755 : 0o644);
  } catch {
    // A vanished entry needs no clearing.
  }
}

function copyTree(from: string, to: string): void {
  cpSync(from, to, { recursive: true, dereference: false });
}

function main(): void {
  const gameDir = join(repoRoot, 'game');
  const shotsDir = join(repoRoot, 'screenshots');
  if (!existsSync(join(gameDir, 'index.html'))) {
    throw new Error('game/index.html is missing');
  }
  const dossier = buildDossier(repoRoot, CAPS);
  clearOutput(outputDir);
  copyTree(gameDir, join(outputDir, 'game'));
  copyTree(shotsDir, join(outputDir, 'screenshots'));
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log('Saltbound Chart: wrote game/, screenshots/ and dossier.json (' + dossier.length + ' bytes) to ' + outputDir);
}

main();
