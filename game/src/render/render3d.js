// render3d.js — three.js 3D render layer for Lantern Harbour Pinball (full 3D build).
// Renderer-only: the 2D sim (game/src/sim/) is untouched. The current 2D
// table is rendered to an offscreen canvas and used as the texture on the
// 3D table top; bumpers, side rails, flippers and the ball are real 3D
// objects with warm lighting and an environment map. The HUD (top bar,
// panels, ticker, overlays) stays 2D on the main canvas. If WebGL is
// unavailable, the caller falls back to the 2D table (ui.use3D stays
// false). three.js r149 UMD is loaded as a classic script (window.THREE)
// from game/vendor/three.min.js — no CDN.
import { drawTable } from './renderer.js?v=20261209m';

// Sim table size and its screen rect in the 1280x720 frame.
const SIM_W = 460;
const SIM_H = 600;
const T_RECT = { x: 360, y: 46, w: 560, h: 636 };
// Texture resolution: 2x the table's screen size for a sharp table top.
const TEX_W = 1120;
const TEX_H = 1272;
// Camera: tilt from vertical, in degrees (Tien: 25-35). 25 is the low
// end: less foreshortening, so the table stays wider at the top and
// occupies more of the frame than at 30.
const CAM_TILT_DEG = 25;
// Camera height above the table. The A-gate used 750 with lookAt z=340,
// which cut the table on all four sides (top ~16%, bottom ~10% incl. the
// flippers and DRAIN, sides ~10%): the projected corners sat at NDC
// ±1.47. At 1575 / lookAt z=310 the whole table fits (corners ≤ NDC
// 0.93) with the flippers, DRAIN label and ramp labels in frame —
// verified numerically in /tmp/camfit.mjs and by the new screenshots.
// That fit left the table at ~76% of the frame (trapezoid area), too
// much black border (Tien 08:24). Closer: 1700 / lookAt z=313 with
// FOV 17.5 puts the corners at NDC ≤ 0.97 and the trapezoid at ~86%
// of the frame (bbox ~92%) — verified in /tmp/camfit3.mjs. The higher
// camera + longer lens flatten the perspective, so the table reads
// more like build M while staying fully in frame.
const CAM_HEIGHT = 1700;
const CAM_LOOK_Z = 313;
// FOV 17.5 (was 20): a longer lens flattens the perspective and pulls
// the table closer, so it occupies ~86% of the frame (up from ~76%)
// while the whole table stays in frame (corners ≤ NDC 0.97).
const CAM_FOV = 17.5;

export function is3DAvailable() {
  if (typeof window === 'undefined' || !window.THREE) return false;
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

// Environment map: a small generated equirect canvas (warm bright top,
// cool fill blob, dark floor) run through PMREM. No external file, no
// network. It is what makes the metal ball read as steel instead of a
// dark marble: without an env map a high-metalness standard material has
// almost nothing to reflect. It is assigned per material (see
// createRenderer3D), never to the scene: the table plane covers ~3/4 of
// the canvas, so an env fetch on every one of its fragments is the main
// cost in software rendering, and the table must stay dark anyway.
function buildEnvironment(THREE, renderer) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const x = c.getContext('2d');
  const sky = x.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#fff6e0');
  sky.addColorStop(0.45, '#ffd9a0');
  sky.addColorStop(0.55, '#3a2c1c');
  sky.addColorStop(1, '#0a1220');
  x.fillStyle = sky;
  x.fillRect(0, 0, 512, 256);
  // Key blob: warm white, upper-left (matches the key light).
  let blob = x.createRadialGradient(130, 55, 4, 130, 55, 110);
  blob.addColorStop(0, 'rgba(255, 244, 214, 0.95)');
  blob.addColorStop(1, 'rgba(255, 244, 214, 0)');
  x.fillStyle = blob;
  x.fillRect(0, 0, 512, 256);
  // Fill blob: cool blue-white, upper-right.
  blob = x.createRadialGradient(400, 70, 4, 400, 70, 90);
  blob.addColorStop(0, 'rgba(190, 215, 255, 0.8)');
  blob.addColorStop(1, 'rgba(190, 215, 255, 0)');
  x.fillStyle = blob;
  x.fillRect(0, 0, 512, 256);
  // Low warm strip: the lantern glow from below the horizon.
  blob = x.createRadialGradient(256, 200, 4, 256, 200, 130);
  blob.addColorStop(0, 'rgba(255, 179, 71, 0.55)');
  blob.addColorStop(1, 'rgba(255, 179, 71, 0)');
  x.fillStyle = blob;
  x.fillRect(0, 0, 512, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromEquirectangular(tex);
  tex.dispose();
  pmrem.dispose();
  return envRT.texture;
}

// Create the 3D renderer. canvas2d is the main 2D canvas (used to place
// the WebGL canvas exactly over the table area). Returns null when WebGL
// cannot be initialised (caller falls back to 2D).
export function createRenderer3D(canvas2d) {
  const THREE = window.THREE;
  if (!THREE) return null;
  const canvas = document.createElement('canvas');
  canvas.id = 'game3d';
  // Transparent, above the 2D canvas, below the DOM overlays (z 10).
  // pointer-events:none so clicks still reach the 2D canvas.
  canvas.style.cssText = 'position:fixed;z-index:1;pointer-events:none;';
  document.body.appendChild(canvas);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    canvas.remove();
    return null;
  }
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // Position the WebGL canvas over the table area, from the 2D canvas's
  // on-screen rect (robust to viewport scaling, not just 1280x720).
  function place() {
    const r = canvas2d.getBoundingClientRect();
    const x = r.left + (r.width * T_RECT.x) / 1280;
    const y = r.top + (r.height * T_RECT.y) / 720;
    const w = (r.width * T_RECT.w) / 1280;
    const h = (r.height * T_RECT.h) / 720;
    canvas.style.left = `${x}px`;
    canvas.style.top = `${y}px`;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    renderer.setSize(w, h, false);
  }
  place();
  window.addEventListener('resize', place);

  const scene = new THREE.Scene();
  // Environment map: generated once (buildEnvironment), assigned ONLY to
  // the small 3D objects (ball, bumpers, rails, flippers) — NOT to the
  // scene or the table. The table plane covers ~3/4 of the canvas, so an
  // env fetch on every one of its fragments is the main cost in software
  // rendering; the small objects are a fraction of the pixels and are
  // exactly the ones that need reflections to read as metal. The table
  // keeps its dark 2D look with no env contribution.
  const envTex = buildEnvironment(THREE, renderer);
  const camera = new THREE.PerspectiveCamera(CAM_FOV, T_RECT.w / T_RECT.h, 1, 5000);
  // Camera above the table centre, tilted toward the viewer (the drain
  // end, +z). Tilt is measured from the vertical.
  const tilt = (CAM_TILT_DEG * Math.PI) / 180;
  const camD = CAM_HEIGHT * Math.tan(tilt);
  camera.position.set(SIM_W / 2, CAM_HEIGHT, SIM_H / 2 + camD);
  // Look slightly below the table centre: with the higher camera this
  // centres the fitted table in the frame (see CAM_HEIGHT note).
  camera.lookAt(SIM_W / 2, 0, CAM_LOOK_Z);

  // Lighting: warm directional key from the upper-left, soft ambient,
  // cool fill, and a warm point light near the top centre for the
  // lantern glow. Ambient is kept low (0.32, was 0.55): the A-gate's
  // brighter ambient washed the table texture pale. The env map now
  // carries most of the fill, so the table stays dark while the metal
  // objects stay bright.
  const amb = new THREE.AmbientLight(0xffffff, 0.32);
  scene.add(amb);
  const key = new THREE.DirectionalLight(0xffe0b3, 1.1);
  key.position.set(80, 500, 120);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9fc4ff, 0.3);
  fill.position.set(420, 400, 500);
  scene.add(fill);
  const glow = new THREE.PointLight(0xffb347, 0.6, 700);
  glow.position.set(SIM_W / 2, 120, 120);
  scene.add(glow);

  // ---- table top: the 2D table as a texture on a flat plane ----
  // Offscreen 2D canvas at 2x; drawTable is called with a pre-transform
  // that maps the table's 1280x720 screen rect onto this canvas. The
  // texture is re-rendered ONLY when the table state changes (see
  // tableSignature): the A-gate re-rendered it every frame, which was
  // the main cost in software rendering.
  const texCanvas = document.createElement('canvas');
  texCanvas.width = TEX_W;
  texCanvas.height = TEX_H;
  const texCtx = texCanvas.getContext('2d');
  const texture = new THREE.CanvasTexture(texCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const tableMat = new THREE.MeshStandardMaterial({
    map: texture, roughness: 0.85, metalness: 0.05,
  });
  const table = new THREE.Mesh(new THREE.PlaneGeometry(SIM_W, SIM_H), tableMat);
  // rotation.x = -PI/2 lays the plane flat in the XZ plane; with the
  // plane centred at (230, 0, 300), texture top (sim y=0) lands at z=0
  // and sim (x, y) maps to world (x, 0, y). Verified by the gate shots.
  table.rotation.x = -Math.PI / 2;
  table.position.set(SIM_W / 2, 0, SIM_H / 2);
  scene.add(table);

  // Texture re-render accounting (read by main.js / tests).
  const stats = { texRenders: 0, texSkips: 0 };
  let lastSig = null;
  // Test hook (?texevery=1): re-render the texture every frame, like the
  // A-gate did — used to measure what the signature optimisation saves.
  const TEX_EVERY = typeof location !== 'undefined'
    && new URLSearchParams(location.search).get('texevery') === '1';
  // A short signature of everything visible in the table texture. The
  // 250 ms time bucket keeps the pulses (dragon glow, dock glow,
  // culvert pulse, Festival rays/lights/particles, bumper flash) alive
  // at 4 Hz while the table is otherwise static — re-rendering 4x/s
  // instead of 60x/s. Balls, flippers and particles are NOT in the
  // texture (they are 3D objects / skipped), so they never force a
  // re-render. Score, rank and the ticker are HUD, not texture.
  function tableSignature(game, t) {
    const r = game.rules;
    const tb = game.table;
    const dg = r.dragon;
    const dragonSec = dg.active ? Math.max(0, Math.ceil(dg.until - r.time)) : -1;
    return [
      r.lanterns.join(''),
      tb.targets.map((tg) => (tg.lit ? 1 : 0)).join(''),
      r.rollovers.join(''),
      r.mult, r.chain,
      r.dockOpen ? 1 : 0, r.lockedBalls, r.festival ? 1 : 0,
      r.rallyActive ? 1 : 0, r.kickbackArmed ? 1 : 0, r.rampCombo,
      dg.active ? 1 : 0, dg.pierHit ? 1 : 0, dg.lightHit ? 1 : 0,
      dragonSec, dg.lastCatch || '',
      tb.bumpers.map((b) => (b.flashUntil !== undefined && game.time < b.flashUntil) ? 1 : 0).join(''),
      Math.round(tb.spinner.angle * 10),
      game.state,
      Math.round(game.plungerPower * 20), game.plungerHeld ? 1 : 0,
      Math.floor(t * 4),
    ].join('|');
  }
  function renderTexture(game, ui, t) {
    const sig = tableSignature(game, t);
    if (sig === lastSig && !TEX_EVERY) {
      stats.texSkips += 1;
      return;
    }
    lastSig = sig;
    texCtx.save();
    // Bed fill (Tien 11:55 — black triangles at the table's bottom
    // corners): the playfield gradient in drawTable only fills the
    // tableBoundaryPath, so the texture texels OUTSIDE the boundary
    // (the plane's corners, above the arch and below the walls' inward
    // curves) stayed cleared transparent-black (RGB 0) and rendered as
    // black triangles on the opaque plane. Fill the whole texture with
    // the dark playfield gradient INSTEAD of clearing it, so every
    // corner reads as dark playfield, not a black gap.
    const bed = texCtx.createLinearGradient(0, 0, 0, TEX_H);
    bed.addColorStop(0, '#0d2f57');
    bed.addColorStop(1, '#081a33');
    texCtx.fillStyle = bed;
    texCtx.fillRect(0, 0, TEX_W, TEX_H);
    texCtx.scale(2, 2);
    texCtx.translate(-T_RECT.x, -T_RECT.y);
    // texture3D: darker playfield background (renderer.js), no 2D balls /
    // flippers / particles / shake — those are 3D objects or skipped.
    // A fresh object per re-render so the shared ui is never mutated:
    // the 2D fallback path must keep the build-M look.
    drawTable(texCtx, game, t, { ...ui, texture3D: true });
    texCtx.restore();
    texture.needsUpdate = true;
    stats.texRenders += 1;
  }

  // ---- bumpers: gold cylinders over the 2D bumper caps ----
  // The top cap carries a canvas radial-gradient texture (bright
  // specular offset toward the upper-left key light, mid gold, darker
  // amber edge) so the near-top-down cap reads as a domed physical
  // object instead of a flat uniform disc; the side is a darker gold
  // so the cylinder wall reads. Cylinder material groups are
  // [side, top, bottom]. Emissive is reduced across the board (was
  // 0.55 base / 1.4 hot-or-Festival on the cap, 0.9 / 2.0 on the ring):
  // the old caps blew out to white-yellow in Dragon Pearl.
  function buildBumperCapTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(48, 44, 4, 64, 64, 64);
    g.addColorStop(0, '#fff3c4');
    g.addColorStop(0.25, '#ffd97a');
    g.addColorStop(0.55, '#ffb347');
    g.addColorStop(0.85, '#d98a1f');
    g.addColorStop(1, '#a8640f');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const bumperCapTex = buildBumperCapTexture();
  const bumperSideMat = new THREE.MeshStandardMaterial({
    color: 0xb97a1e, emissive: 0x8a5200, emissiveIntensity: 0.3,
    metalness: 0.55, roughness: 0.35, envMap: envTex, envMapIntensity: 0.6,
  });
  const bumperTopMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: bumperCapTex, emissive: 0xcc7a00, emissiveIntensity: 0.3,
    metalness: 0.3, roughness: 0.35, envMap: envTex, envMapIntensity: 0.6,
  });
  const bumperBottomMat = new THREE.MeshStandardMaterial({
    color: 0x8a5200, metalness: 0.55, roughness: 0.4,
  });
  const bumperGeo = new THREE.CylinderGeometry(22, 22, 16, 40);
  const bumperMeshes = [];
  const bumperSideMats = [];
  const bumperTopMats = [];
  for (let i = 0; i < 3; i++) {
    const side = bumperSideMat.clone();
    const top = bumperTopMat.clone();
    const bottom = bumperBottomMat.clone();
    const m = new THREE.Mesh(bumperGeo, [side, top, bottom]);
    m.position.set(0, 8, 0);
    scene.add(m);
    bumperMeshes.push(m);
    bumperSideMats.push(side);
    bumperTopMats.push(top);
  }
  // A thin bright ring on each bumper cap (the Space Cadet light ring).
  const ringGeo = new THREE.TorusGeometry(22, 2.5, 10, 40);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffe9a8, emissive: 0xffd97a, emissiveIntensity: 0.6,
    metalness: 0.3, roughness: 0.4, envMap: envTex, envMapIntensity: 0.6,
  });
  const ringMeshes = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(ringGeo, ringMat.clone());
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 16.5, 0);
    scene.add(m);
    ringMeshes.push(m);
  }

  // ---- side rails: raised silver rails over the 2D side walls ----
  // Left wall x=20 (y 140-480), right wall x=440 (y 140-560), plunger
  // divider x=408 (y 170-560). The rails sit 6-7 px INSIDE the wall
  // line (outer face 6.5 px inside it), are 8 tall (was 11) and start
  // below the arch (z 180, was 140): a tall rail's top face shifts
  // up-screen under the camera tilt, and at the arch the gold rim curves
  // away from the wall line, so the old rail tops landed ON the rim and
  // read as white bars protruding past it (Tien 11:55 — the two right
  // bars overlapped the gold rim). Shorter, deeper inside and dimmer
  // (envMapIntensity 0.35, was 0.6) they read as rails, not white bars.
  // The plunger divider is an interior divider, not a table edge, so it
  // stays centred on its line.
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x9fb2c4, metalness: 0.85, roughness: 0.3, envMap: envTex, envMapIntensity: 0.35,
  });
  const rails = [];
  function addRail(x, y0, y1) {
    const len = y1 - y0;
    const m = new THREE.Mesh(new THREE.BoxGeometry(5, 8, len), railMat);
    m.position.set(x, 4, (y0 + y1) / 2);
    scene.add(m);
    rails.push(m);
  }
  addRail(29, 180, 480);
  addRail(430, 180, 560);
  addRail(408, 170, 560);

  // ---- flippers: ORANGE 3D boxes that rotate with the sim flipper angle ----
  // Box length = sim flipper len (66), pivot at one end (geometry
  // translated +len/2 in X). A 2D angle θ (sim x right, y down) maps to
  // world direction (cosθ, 0, sinθ), which is rotation.y = -θ.
  // COLOUR (Tien 08:24): the A-gate flippers were pale gold (0xffd97a)
  // and the pivot caps pale blue-white (0xe8eef7) — both read as cream/
  // white, the same as the ball, so in Festival the ball was hard to
  // find. Now the flippers AND their pivot caps are vivid ORANGE
  // (0xff6b1a), clearly distinct from the silver ball by colour alone.
  // The 2D flippers are NOT drawn into the texture (renderer.js skips
  // them in texture3D mode), so these boxes are the only flippers —
  // no double image.
  const flipperLen = 66;
  const flipperGeo = new THREE.BoxGeometry(flipperLen, 10, 13);
  flipperGeo.translate(flipperLen / 2, 0, 0);
  const flipperMat = new THREE.MeshStandardMaterial({
    color: 0xff6b1a, metalness: 0.25, roughness: 0.4,
    emissive: 0x903a00, emissiveIntensity: 0.5,
    envMap: envTex, envMapIntensity: 0.7,
  });
  const capGeo = new THREE.CylinderGeometry(9, 9, 11, 24);
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xff6b1a, metalness: 0.25, roughness: 0.4,
    emissive: 0x903a00, emissiveIntensity: 0.5,
    envMap: envTex, envMapIntensity: 0.7,
  });
  const flipperMeshes = [];
  const flipperCaps = [];
  for (let i = 0; i < 2; i++) {
    const m = new THREE.Mesh(flipperGeo, flipperMat);
    m.position.set(0, 5, 0);
    scene.add(m);
    flipperMeshes.push(m);
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(0, 5.5, 0);
    scene.add(cap);
    flipperCaps.push(cap);
  }

  // ---- ball: a SILVER metal sphere, one per live ball ----
  // COLOUR (Tien 08:24): the ball was pure white (0xffffff) with a
  // cream emissive lift — it read as the same cream/white as the pale
  // flippers and pivot caps, so in Festival it was hard to find. Now
  // it is cool STEEL (0xd6dce2, bluish-silver) with high metalness
  // (0.85) and low roughness (0.12), so the env map gives it a sharp
  // specular highlight and it reads as bright metal, clearly distinct
  // from the orange flippers by colour alone. A ball inside a culvert
  // is hidden (the 2D renderer hides it too — it is inside the pipe).
  const ballGeo = new THREE.SphereGeometry(10, 32, 24);
  const ballMat = new THREE.MeshStandardMaterial({
    color: 0xd6dce2, metalness: 0.85, roughness: 0.12,
    emissive: 0x111418, emissiveIntensity: 0.3, envMap: envTex, envMapIntensity: 1.8,
  });
  const ballMeshes = [];
  function ensureBalls(n) {
    while (ballMeshes.length < n) {
      const m = new THREE.Mesh(ballGeo, ballMat);
      scene.add(m);
      ballMeshes.push(m);
    }
    for (let i = 0; i < ballMeshes.length; i++) {
      ballMeshes[i].visible = i < n;
    }
  }

  // Render one frame. game/ui are the same objects the 2D renderer
  // reads. In frozen (screenshot) mode the texture is rendered from the
  // frozen state, so captures are deterministic.
  function render(game, ui) {
    const t = ui.frozen ? 0 : ui.time;
    // 1) Re-render the 2D table into the texture canvas — only when the
    // table state changed (tableSignature), not every frame.
    renderTexture(game, ui, t);

    // 2) Bumpers follow the sim (position fixed; glow when hot / Festival).
    const table3 = game.table;
    for (let i = 0; i < 3; i++) {
      const b = table3.bumpers[i];
      if (!b) continue;
      bumperMeshes[i].position.set(b.x, 8, b.y);
      ringMeshes[i].position.set(b.x, 16.5, b.y);
      const hot = b.flashUntil !== undefined && game.time < b.flashUntil;
      const fest = !!game.rules.festival;
      const glow = hot || fest ? 0.8 : 0.3;
      bumperTopMats[i].emissiveIntensity = glow;
      bumperSideMats[i].emissiveIntensity = glow;
      ringMeshes[i].material.emissiveIntensity = hot || fest ? 1.2 : 0.6;
    }

    // 3) Flippers follow the sim angle.
    for (let i = 0; i < 2; i++) {
      const f = table3.flippers[i];
      if (!f) continue;
      flipperMeshes[i].position.set(f.pivot.x, 5, f.pivot.y);
      flipperMeshes[i].rotation.y = -f.angle;
      flipperCaps[i].position.set(f.pivot.x, 5.5, f.pivot.y);
    }

    // 4) Balls follow the sim (hidden while inside a culvert).
    const balls = game.balls || [];
    ensureBalls(balls.length);
    for (let i = 0; i < balls.length; i++) {
      ballMeshes[i].position.set(balls[i].x, 10, balls[i].y);
      ballMeshes[i].visible = !balls[i].inCulvert;
    }

    renderer.render(scene, camera);
  }

  function hide() {
    canvas.style.display = 'none';
  }
  function show() {
    canvas.style.display = 'block';
  }

  return { render, hide, show, canvas, camera, scene, place, stats };
}
