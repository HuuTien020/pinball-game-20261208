// Lantern Harbour Pinball — entrypoint (Node 22, standard library only).
//
// This program hands the game in: it copies the static game files (game/)
// and the screenshots (screenshots/) from this repository into the output
// directory and writes out/dossier.json, the summary the judge reads, using
// the vendored make.fun library. The game itself is plain static files a
// desktop browser loads offline; this file only moves files around.
//
// Run it locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.
//
// Safety note: /output is a mount point on the grader. Never delete it, or
// anything inside it — removing a mount point throws EBUSY ("Device or
// resource busy") and the program exits 1 before doing any work. Copy over
// what is already there, never delete. This exact bug killed two earlier
// entries (soccer + point-and-click, Dec 2026).

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// Where the repository root is (this file lives at the root) and where the
// hand-in goes: the grader's /output, or MAKEFUN_OUTPUT_DIR when set.
const repoRoot = dirname(fileURLToPath(import.meta.url));
const destination = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps for this bounty (from the kit's reference/gate.json):
// at most 4 screenshots of 256 KiB each, at most 993 files / 48 MiB under
// game/, paths under game/ at most 1000 bytes, dossier text at most 160 KiB.
const gateCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Lay out the output tree, copying over whatever is already there. A stale
// file from an earlier run is simply overwritten; nothing is ever removed.
mkdirSync(destination, { recursive: true });
cpSync(join(repoRoot, 'game'), join(destination, 'game'), { recursive: true });
mkdirSync(join(destination, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(destination, 'screenshots'), { recursive: true });
}

// Write the dossier from the tree just laid out. buildDossier throws a
// DossierError when the entry breaks a cap; anything else is a real crash
// and propagates. On a refusal, print the reason and exit 1 so the failure
// is visible in a local run (the grader keeps a run's output from you).
try {
  writeFileSync(join(destination, 'dossier.json'), buildDossier(destination, gateCaps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
