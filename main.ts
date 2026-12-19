// Hand-in program for flight-game-1219 (Lantern Run - Sky Courier).
// Copies game/ and screenshots/ from this repository into the output
// directory (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere), then
// writes dossier.json there with the kit library. Node 22, stdlib only,
// no network, and both grader runs produce identical bytes.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const repoDir = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const from = join(repoDir, name);
  if (!existsSync(from)) {
    throw new Error('missing ' + name + '/ in the repository');
  }
  cpSync(from, join(outDir, name), { recursive: true });
}

function main(): void {
  mkdirSync(outDir, { recursive: true });
  copyTree('game');
  copyTree('screenshots');
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log('wrote ' + join(outDir, 'dossier.json')
    + ' (' + dossier.byteLength + ' bytes)');
}

try {
  main();
} catch (err) {
  if (err instanceof DossierError) {
    console.error('dossier refused: ' + err.message);
  } else {
    console.error('hand-in failed: ' + (err as Error).message);
  }
  process.exit(1);
}
