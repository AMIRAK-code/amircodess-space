// amir.party: a tiny raycaster. Walk the street, blast Amir's GitHub projects or press E to open them.
import { profile, skills, projects, experience, education, languages, fallbackRepos } from './data.js';

// Internal resolution follows the screen shape (landscape ~320 wide, portrait ~220 wide).
let W = 320;
let H = 180;
let HALF = H / 2;
const SKY_H = 90;
const FOV = 0.66;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

const $ = (s) => document.querySelector(s);
const screen = $('#screen');
const sctx = screen.getContext('2d');
const low = document.createElement('canvas');
const lctx = low.getContext('2d');
let frame, buf, zbuf;
function setRes() {
  const aspect = innerWidth / Math.max(1, innerHeight);
  W = aspect >= 1 ? 320 : 220;
  H = Math.round(Math.min(480, Math.max(150, W / aspect)));
  HALF = H / 2;
  low.width = W;
  low.height = H;
  frame = lctx.createImageData(W, H);
  buf = new Uint32Array(frame.data.buffer);
  zbuf = new Float32Array(W);
}
setRes();

const rgb = (r, g, b) => (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
const rand = (() => {
  let s = 1337;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
})();

// ------------------------------------------------------------------ map
// x runs across the street (0..MW), y runs forward (0..MH). Street is x in [3, 9).
const MW = 12;
const MH = 60;
const map = new Uint8Array(MW * MH);
const cell = (x, y) => (x < 0 || y < 0 || x >= MW || y >= MH ? 1 : map[y * MW + x]);
for (let y = 0; y < MH; y++) {
  for (let x = 0; x < MW; x++) {
    let v = 0;
    if (x === 0 || x === MW - 1 || y === 0) v = 1;
    else if (x < 3 || x >= 9) {
      const block = Math.floor(y / 7);
      const alley = y % 7 === 6 && y < MH - 6; // cross streets every 7 cells
      v = alley && (x === 1 || x === 2 || x === 9 || x === 10) ? 0 : 1 + ((block + (x < 3 ? 0 : 2)) % 4);
    }
    if (y === MH - 1) v = 5; // Resume HQ closes the street
    if (y === MH - 1 && (x < 3 || x >= 9)) v = 1 + (x % 4);
    map[y * MW + x] = v;
  }
}

// ------------------------------------------------------------------ textures
const TS = 64;
function makeTex(draw, w = TS, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w);
  return new Uint32Array(g.getImageData(0, 0, w, h).data.buffer.slice(0));
}
function building(base, trim, lit) {
  return makeTex((g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, TS, TS);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(0,0,0,${rand() * 0.18})`;
      g.fillRect((rand() * TS) | 0, (rand() * TS) | 0, 2, 1);
    }
    g.fillStyle = trim;
    g.fillRect(0, 0, TS, 3);
    g.fillRect(0, 30, TS, 2);
    for (let wy = 0; wy < 2; wy++) {
      for (let wx = 0; wx < 3; wx++) {
        const x = 6 + wx * 20;
        const y = 8 + wy * 30;
        const on = rand() < 0.55;
        g.fillStyle = '#0c0718';
        g.fillRect(x - 1, y - 1, 14, 18);
        g.fillStyle = on ? lit : '#1b1430';
        g.fillRect(x, y, 12, 16);
        g.fillStyle = 'rgba(0,0,0,.35)';
        g.fillRect(x + 5, y, 2, 16);
        g.fillRect(x, y + 7, 12, 2);
      }
    }
  });
}
const wallTex = [
  null,
  building('#3a2a5c', '#5b3c8f', '#ffd23f'),
  building('#5a2440', '#8c3462', '#ff9ecf'),
  building('#1f3d5a', '#2c6a8f', '#2ef2ff'),
  building('#4a3a2a', '#6f5638', '#ffb347'),
  makeTex((g) => {
    g.fillStyle = '#26103f';
    g.fillRect(0, 0, TS, TS);
    g.fillStyle = '#ff3d9a';
    g.fillRect(0, 0, TS, 4);
    g.fillRect(0, 60, TS, 4);
    g.fillStyle = '#0c0718';
    g.fillRect(4, 8, 56, 22);
    g.fillStyle = '#2ef2ff';
    g.font = 'bold 9px monospace';
    g.textAlign = 'center';
    g.fillText('RESUME', 32, 18);
    g.fillStyle = '#ffd23f';
    g.fillText('HQ  [E]', 32, 28);
    g.fillStyle = '#ffd23f';
    g.fillRect(24, 36, 16, 24);
    g.fillStyle = '#7a2b00';
    g.fillRect(36, 47, 2, 2);
  }),
];
const N = 32;
const asphalt = makeTex((g) => {
  for (let i = 0; i < N * N; i++) {
    const v = 34 + ((rand() * 16) | 0);
    g.fillStyle = `rgb(${v},${v - 4},${v + 10})`;
    g.fillRect(i % N, (i / N) | 0, 1, 1);
  }
}, N);
const sidewalk = makeTex((g) => {
  g.fillStyle = '#4b4560';
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(255,255,255,${rand() * 0.06})`;
    g.fillRect((rand() * N) | 0, (rand() * N) | 0, 1, 1);
  }
  g.fillStyle = '#2f2a40';
  g.fillRect(0, 0, N, 1);
  g.fillRect(0, 0, 1, N);
}, N);

// sky: a wide strip that wraps with the view angle
const SKY_W = 720;
const sky = (() => {
  const c = document.createElement('canvas');
  c.width = SKY_W;
  c.height = SKY_H;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, SKY_H);
  grad.addColorStop(0, '#0a0418');
  grad.addColorStop(0.7, '#3a1250');
  grad.addColorStop(1, '#ff3d9a');
  g.fillStyle = grad;
  g.fillRect(0, 0, SKY_W, SKY_H);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = rand() < 0.2 ? '#2ef2ff' : '#ffffff';
    g.globalAlpha = 0.3 + rand() * 0.7;
    g.fillRect((rand() * SKY_W) | 0, (rand() * SKY_H * 0.6) | 0, 1, 1);
  }
  g.globalAlpha = 1;
  g.fillStyle = '#ffd23f';
  g.beginPath();
  g.arc(520, 26, 10, 0, Math.PI * 2);
  g.fill();
  // distant skyline
  let x = 0;
  while (x < SKY_W) {
    const w = 10 + rand() * 30;
    const h = 8 + rand() * 30;
    g.fillStyle = '#1a0b2e';
    g.fillRect(x, SKY_H - h, w, h);
    g.fillStyle = 'rgba(255,210,63,.5)';
    for (let k = 0; k < 4; k++) if (rand() < 0.5) g.fillRect(x + 2 + rand() * (w - 4), SKY_H - h + 2 + rand() * (h - 4), 1, 1);
    x += w + rand() * 4;
  }
  return new Uint32Array(g.getImageData(0, 0, SKY_W, SKY_H).data.buffer.slice(0));
})();

const FOG = [26, 10, 44];
function shade(c, f) {
  // f: 0 = full colour, 1 = full fog
  const r = c & 255;
  const g = (c >> 8) & 255;
  const b = (c >> 16) & 255;
  return rgb((r + (FOG[0] - r) * f) | 0, (g + (FOG[1] - g) * f) | 0, (b + (FOG[2] - b) * f) | 0);
}
const fogAt = (d) => Math.min(0.85, d / 22);

// ------------------------------------------------------------------ project sprites
const LANG_COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', HTML: '#e34c26', CSS: '#663399', 'C++': '#f34b7d',
  C: '#555555', Java: '#b07219', Rust: '#dea584', Solidity: '#AA6746', Swift: '#F05138', Kotlin: '#A97BFF', Go: '#00ADD8',
  Dart: '#00B4AB', PHP: '#4F5D95', Shell: '#89e051', Vue: '#41b883', 'Jupyter Notebook': '#DA5B0B',
};
const SPR_W = 32;
const SPR_H = 48;
function initials(name) {
  const parts = name.replace(/[-_.]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().split(/\s+/);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
}
function spriteTex(repo, damage) {
  const accent = LANG_COLORS[repo.language] || '#2ef2ff';
  return makeTex((g) => {
    // arcade-cabinet style project kiosk
    g.fillStyle = '#0c0718';
    g.fillRect(5, 4, 22, 44);
    g.fillStyle = '#2a1a48';
    g.fillRect(6, 5, 20, 42);
    g.fillStyle = accent;
    g.fillRect(6, 5, 20, 4);
    g.fillStyle = '#05020c';
    g.fillRect(8, 11, 16, 14);
    g.fillStyle = accent;
    g.globalAlpha = 0.25;
    g.fillRect(8, 11, 16, 14);
    g.globalAlpha = 1;
    g.fillStyle = '#ffffff';
    g.font = 'bold 9px monospace';
    g.textAlign = 'center';
    g.fillText(initials(repo.name), 16, 22);
    g.fillStyle = '#ff3d9a';
    g.fillRect(9, 29, 4, 4);
    g.fillStyle = '#ffd23f';
    g.fillRect(15, 29, 4, 4);
    g.fillStyle = '#2ef2ff';
    g.fillRect(21, 29, 3, 4);
    g.fillStyle = accent;
    g.fillRect(8, 37, 16, 2);
    g.fillStyle = '#140a24';
    g.fillRect(8, 41, 16, 5);
    // cracks
    g.fillStyle = '#000';
    for (let i = 0; i < damage * 14; i++) g.fillRect(8 + ((rand() * 16) | 0), 11 + ((rand() * 34) | 0), 1 + ((rand() * 2) | 0), 1);
    if (damage) {
      g.fillStyle = '#ff6a00';
      for (let i = 0; i < damage * 4; i++) g.fillRect(7 + ((rand() * 18) | 0), 6 + ((rand() * 40) | 0), 1, 1);
    }
    // crisp pixels: drop anti-aliased alpha
    const d = g.getImageData(0, 0, SPR_W, SPR_H);
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 100 ? 255 : 0;
    g.putImageData(d, 0, 0);
  }, SPR_W, SPR_H);
}
const rubbleTex = makeTex((g) => {
  for (let i = 0; i < 70; i++) {
    const x = 4 + rand() * 24;
    const h = rand() * 10;
    g.fillStyle = ['#2a1a48', '#3d2766', '#0c0718', '#5b3c8f'][(rand() * 4) | 0];
    g.fillRect(x | 0, (47 - h - rand() * 4) | 0, 2 + ((rand() * 3) | 0), 2 + ((rand() * 3) | 0));
  }
  g.fillStyle = '#ff6a00';
  for (let i = 0; i < 8; i++) g.fillRect((8 + rand() * 16) | 0, (40 + rand() * 6) | 0, 1, 1);
}, SPR_W, SPR_H);

// ------------------------------------------------------------------ state
const player = { x: 6, y: 2, a: Math.PI / 2, bob: 0 };
let sprites = [];
let particles = [];
let repos = [];
let kills = 0;
let running = false;
let paused = true;
let shake = 0;
let gun = { t: 9, cool: 0 }; // t = time since last shot
let soundOn = true;
const keys = new Set();
let mouseDX = 0;
const touchMove = { x: 0, y: 0 };
let touchLook = 0;

function placeRepos(list) {
  repos = list;
  sprites = list.map((r, i) => ({
    repo: r,
    x: i % 2 ? 7.7 : 4.3,
    y: 6 + i * 5 + (i % 2) * 1.5,
    hp: 3,
    dead: false,
    flash: 0,
    tex: spriteTex(r, 0),
  }));
  updateHud();
}

// ------------------------------------------------------------------ audio
let ac = null;
function audio() {
  if (!soundOn) return null;
  if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function noise(ctx, dur) {
  const b = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = ctx.createBufferSource();
  s.buffer = b;
  return s;
}
function sfxShot() {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const n = noise(c, 0.45);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(3200, t);
  f.frequency.exponentialRampToValueAtTime(300, t + 0.4);
  const g = c.createGain();
  g.gain.setValueAtTime(0.9, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  n.connect(f).connect(g).connect(c.destination);
  n.start(t);
  const o = c.createOscillator();
  const og = c.createGain();
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
  og.gain.setValueAtTime(0.8, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
  o.connect(og).connect(c.destination);
  o.start(t);
  o.stop(t + 0.3);
  for (const dt of [0.42, 0.56]) {
    const k = noise(c, 0.04);
    const kg = c.createGain();
    kg.gain.value = 0.35;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    k.connect(hp).connect(kg).connect(c.destination);
    k.start(t + dt);
  }
}
function sfxBoom() {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const n = noise(c, 1.2);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(900, t);
  f.frequency.exponentialRampToValueAtTime(80, t + 1.1);
  const g = c.createGain();
  g.gain.setValueAtTime(1, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
  n.connect(f).connect(g).connect(c.destination);
  n.start(t);
}
function sfxBlip() {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'square';
  o.frequency.setValueAtTime(660, t);
  o.frequency.setValueAtTime(990, t + 0.06);
  g.gain.setValueAtTime(0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + 0.16);
}

// ------------------------------------------------------------------ rendering
let dirX = 0, dirY = 1, planeX = FOV, planeY = 0;
function setDir() {
  dirX = Math.cos(player.a);
  dirY = Math.sin(player.a);
  planeX = dirY * FOV;
  planeY = -dirX * FOV;
}

function render() {
  setDir();
  const bobY = REDUCED ? 0 : Math.sin(player.bob) * 2;
  const horizon = (HALF + bobY) | 0;

  // sky
  const skyOff = (((-player.a / (Math.PI * 2)) * SKY_W * 2) % SKY_W + SKY_W) % SKY_W;
  for (let y = 0; y < horizon && y < H; y++) {
    const sy = Math.min(SKY_H - 1, Math.max(0, y - horizon + SKY_H));
    const row = sy * SKY_W;
    for (let x = 0; x < W; x++) buf[y * W + x] = sky[row + (((skyOff + x) | 0) % SKY_W)];
  }

  // floor (road + sidewalks)
  const r0x = dirX - planeX, r0y = dirY - planeY, r1x = dirX + planeX, r1y = dirY + planeY;
  for (let y = horizon; y < H; y++) {
    const p = y - horizon + 0.5;
    const rowDist = (0.5 * H) / p;
    const sx = (rowDist * (r1x - r0x)) / W;
    const sy = (rowDist * (r1y - r0y)) / W;
    let fx = player.x + rowDist * r0x;
    let fy = player.y + rowDist * r0y;
    const f = fogAt(rowDist);
    for (let x = 0; x < W; x++) {
      const tx = ((fx * N) | 0) & (N - 1);
      const ty = ((fy * N) | 0) & (N - 1);
      let c;
      if (fx < 3.5 || fx > 8.5) c = sidewalk[ty * N + tx];
      else if (Math.abs(fx - 6) < 0.05 && ((fy * 1.2) | 0) % 2 === 0) c = rgb(255, 210, 63);
      else if (fy % 7 > 6.1 && fy % 7 < 6.9 && ((fx * 4) | 0) % 2 === 0) c = rgb(150, 145, 172);
      else c = asphalt[ty * N + tx];
      buf[y * W + x] = shade(c, f);
      fx += sx;
      fy += sy;
    }
  }

  // walls (DDA)
  for (let x = 0; x < W; x++) {
    const cam = (2 * x) / W - 1;
    const rx = dirX + planeX * cam;
    const ry = dirY + planeY * cam;
    let mx = player.x | 0, my = player.y | 0;
    const ddx = Math.abs(1 / rx), ddy = Math.abs(1 / ry);
    const stepX = rx < 0 ? -1 : 1, stepY = ry < 0 ? -1 : 1;
    let sdx = rx < 0 ? (player.x - mx) * ddx : (mx + 1 - player.x) * ddx;
    let sdy = ry < 0 ? (player.y - my) * ddy : (my + 1 - player.y) * ddy;
    let side = 0, hit = 0;
    for (let i = 0; i < 80 && !hit; i++) {
      if (sdx < sdy) { sdx += ddx; mx += stepX; side = 0; } else { sdy += ddy; my += stepY; side = 1; }
      hit = cell(mx, my);
    }
    const dist = side === 0 ? sdx - ddx : sdy - ddy;
    zbuf[x] = dist;
    const lineH = (H / dist) | 0;
    const top = horizon - lineH / 2;
    let wx = side === 0 ? player.y + dist * ry : player.x + dist * rx;
    wx -= Math.floor(wx);
    let tx = (wx * TS) | 0;
    if ((side === 0 && rx > 0) || (side === 1 && ry < 0)) tx = TS - tx - 1;
    const tex = wallTex[hit] || wallTex[1];
    const f = Math.min(0.9, fogAt(dist) + (side ? 0.12 : 0));
    const y0 = Math.max(0, top | 0), y1 = Math.min(H, (top + lineH) | 0);
    const step = TS / lineH;
    let ty = (y0 - top) * step;
    for (let y = y0; y < y1; y++) {
      buf[y * W + x] = shade(tex[((ty | 0) & (TS - 1)) * TS + tx], f);
      ty += step;
    }
  }

  // sprites, far to near
  const invDet = 1 / (planeX * dirY - dirX * planeY);
  const visible = [];
  for (const s of sprites) {
    s.screen = null;
    const rx = s.x - player.x, ry = s.y - player.y;
    const tX = invDet * (dirY * rx - dirX * ry);
    const tY = invDet * (-planeY * rx + planeX * ry);
    if (tY <= 0.2) continue;
    s.tY = tY;
    s.sx = (W / 2) * (1 + tX / tY);
    visible.push(s);
  }
  visible.sort((a, b) => b.tY - a.tY);
  for (const s of visible) {
    const scale = 1.1;
    const sh = (H / s.tY) * scale;
    const sw = sh * (SPR_W / SPR_H);
    const bottom = horizon + H / s.tY / 2;
    const top = bottom - sh;
    const x0 = Math.max(0, (s.sx - sw / 2) | 0), x1 = Math.min(W, (s.sx + sw / 2) | 0);
    const tex = s.dead ? rubbleTex : s.tex;
    const f = fogAt(s.tY);
    s.screen = { top, sh, sw };
    for (let x = x0; x < x1; x++) {
      if (s.tY >= zbuf[x]) continue;
      const tx = (((x - (s.sx - sw / 2)) * SPR_W) / sw) | 0;
      const y0 = Math.max(0, top | 0), y1 = Math.min(H, bottom | 0);
      for (let y = y0; y < y1; y++) {
        const ty = (((y - top) * SPR_H) / sh) | 0;
        const c = tex[ty * SPR_W + tx];
        if (!(c >>> 24)) continue;
        buf[y * W + x] = s.flash > 0 ? rgb(255, 255, 255) : shade(c, f);
      }
    }
  }

  // particles
  for (const p of particles) {
    const rx = p.x - player.x, ry = p.y - player.y;
    const tX = invDet * (dirY * rx - dirX * ry);
    const tY = invDet * (-planeY * rx + planeX * ry);
    if (tY <= 0.1) continue;
    const sx = ((W / 2) * (1 + tX / tY)) | 0;
    const sy = (horizon + (H * (0.5 - p.z)) / tY) | 0;
    if (sx < 0 || sx >= W || sy < 0 || sy >= H || tY >= zbuf[sx]) continue;
    const size = Math.max(1, Math.min(3, (3 / tY) | 0));
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
      const X = sx + dx, Y = sy + dy;
      if (X < W && Y < H) buf[Y * W + X] = p.c;
    }
  }

  lctx.putImageData(frame, 0, 0);
  drawGun(bobY);
  return visible;
}

// pixel shotgun, drawn with rects at 320x180 so it stays chunky
function drawGun(bobY) {
  const t = gun.t;
  const recoil = t < 0.12 ? (0.12 - t) * 110 : 0;
  const pump = t > 0.35 && t < 0.7 ? Math.sin(((t - 0.35) / 0.35) * Math.PI) * 10 : 0;
  const sway = REDUCED ? 0 : Math.cos(player.bob * 0.5) * 3;
  const cx = (W / 2 + 30 + sway) | 0;
  const by = (H + 4 + recoil - bobY * 1.5) | 0;
  const r = (x, y, w, h, c) => { lctx.fillStyle = c; lctx.fillRect(cx + x, by + y, w, h); };
  if (t < 0.07) {
    // muzzle flash
    r(-30, -100, 36, 30, '#ff6a00');
    r(-24, -108, 24, 40, '#ffd23f');
    r(-18, -98, 12, 22, '#fff6c2');
    lctx.globalAlpha = 0.18;
    lctx.fillStyle = '#ffd23f';
    lctx.fillRect(0, 0, W, H);
    lctx.globalAlpha = 1;
  }
  // barrels
  r(-22, -72, 10, 42, '#2b2b36');
  r(-12, -72, 10, 42, '#3a3a48');
  r(-20, -72, 2, 42, '#5a5a6e');
  r(-10, -72, 2, 42, '#6a6a80');
  r(-23, -74, 22, 4, '#15151c');
  // pump forearm
  r(-26, -62 + pump, 28, 22, '#6b3a1f');
  r(-26, -62 + pump, 28, 3, '#8a4e2b');
  for (let i = 0; i < 4; i++) r(-24, -56 + pump + i * 4, 24, 1, '#4a2614');
  // hand on pump
  r(-30, -50 + pump, 12, 16, '#c98a5b');
  r(-30, -50 + pump, 12, 3, '#e0a77a');
  // receiver + stock
  r(-28, -32, 34, 40, '#1d1d26');
  r(-28, -32, 34, 3, '#34344a');
  r(-6, -24, 6, 8, '#ff3d9a');
  // right hand + sleeve
  r(4, -22, 22, 18, '#c98a5b');
  r(4, -22, 22, 3, '#e0a77a');
  r(18, -10, 40, 30, '#2a1a48');
  r(18, -10, 40, 4, '#ff3d9a');
}

function drawOverlay(visible) {
  const sw = screen.width, sh = screen.height;
  const k = Math.min(sw / W, sh / H);
  const ox = (sw - W * k) / 2, oy = (sh - H * k) / 2;
  sctx.imageSmoothingEnabled = false;
  sctx.fillStyle = '#000';
  sctx.fillRect(0, 0, sw, sh);
  const jx = shake > 0 && !REDUCED ? (Math.random() - 0.5) * shake * 8 * k : 0;
  const jy = shake > 0 && !REDUCED ? (Math.random() - 0.5) * shake * 8 * k : 0;
  sctx.drawImage(low, ox + jx, oy + jy, W * k, H * k);

  // repo name tags above kiosks
  sctx.textAlign = 'center';
  for (const s of visible) {
    if (s.tY > 13 || !s.screen) continue;
    const cx = s.sx;
    if (cx < 0 || cx >= W || s.tY >= zbuf[cx | 0] + 0.01) continue;
    const size = Math.max(7, Math.min(14, (22 / s.tY) | 0)) * (k / 4);
    const x = ox + cx * k;
    const y = oy + (s.screen.top + (s.dead ? s.screen.sh * 0.6 : 0) - 3) * k;
    sctx.font = `${Math.max(8, size)}px "Press Start 2P", monospace`;
    const label = s.dead ? `☠ ${s.repo.name}` : s.repo.name;
    const tw = sctx.measureText(label).width;
    sctx.fillStyle = 'rgba(12,7,24,.8)';
    sctx.fillRect(x - tw / 2 - 6, y - size - 6, tw + 12, size + 10);
    sctx.fillStyle = s.dead ? '#ff6a00' : '#ffd23f';
    sctx.fillText(label, x, y);
  }

  // crosshair
  const cx = sw / 2, cy = oy + (H / 2) * k;
  sctx.fillStyle = '#2ef2ff';
  const u = Math.max(2, k * 0.6);
  sctx.fillRect(cx - u * 5, cy - u / 2, u * 3, u);
  sctx.fillRect(cx + u * 2, cy - u / 2, u * 3, u);
  sctx.fillRect(cx - u / 2, cy - u * 5, u, u * 3);
  sctx.fillRect(cx - u / 2, cy + u * 2, u, u * 3);
}

// ------------------------------------------------------------------ gameplay
function blocked(x, y) {
  if (cell(x | 0, y | 0)) return true;
  for (const s of sprites) if (!s.dead && (s.x - x) ** 2 + (s.y - y) ** 2 < 0.35 ** 2) return true;
  return false;
}
function move(dx, dy) {
  const R = 0.22;
  if (!blocked(player.x + dx + Math.sign(dx) * R, player.y)) player.x += dx;
  if (!blocked(player.x, player.y + dy + Math.sign(dy) * R)) player.y += dy;
}

function burst(x, y, z, colors, n, speed = 2) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = Math.random() * speed;
    particles.push({
      x, y, z,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 1 + Math.random() * speed,
      life: 0.6 + Math.random() * 0.9,
      c: colors[(Math.random() * colors.length) | 0],
    });
  }
}
const hexToPix = (h) => rgb(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16));

function shoot() {
  if (gun.cool > 0 || paused) return;
  gun.t = 0;
  gun.cool = 0.75;
  shake = 0.35;
  sfxShot();
  // pellets: anything whose sprite covers the middle third of the crosshair column and is in front of the wall
  let target = null;
  for (const s of sprites) {
    if (s.dead || !s.screen || s.tY > 16) continue;
    const half = s.screen.sw / 2 + 6;
    if (Math.abs(s.sx - W / 2) < half && s.tY < zbuf[W / 2]) if (!target || s.tY < target.tY) target = s;
  }
  if (!target) {
    const d = zbuf[W / 2] - 0.05;
    burst(player.x + dirX * d, player.y + dirY * d, 0.5, [rgb(255, 210, 63), rgb(200, 200, 220)], 10, 0.8);
    return;
  }
  const dmg = target.tY < 4 ? 3 : target.tY < 8 ? 2 : 1;
  target.hp -= dmg;
  target.flash = 0.08;
  const accent = hexToPix(LANG_COLORS[target.repo.language] || '#2ef2ff');
  burst(target.x, target.y, 0.6, [accent, rgb(255, 255, 255), rgb(255, 106, 0)], 14, 1.2);
  if (target.hp <= 0) destroy(target);
  else target.tex = spriteTex(target.repo, 3 - target.hp);
}
function destroy(s) {
  s.dead = true;
  kills++;
  shake = 1;
  sfxBoom();
  burst(s.x, s.y, 0.5, [rgb(255, 106, 0), rgb(255, 210, 63), rgb(255, 61, 154), rgb(46, 242, 255), rgb(40, 40, 50)], 80, 3);
  updateHud();
  flashPrompt(`💥 ${s.repo.name} DESTROYED`);
  if (kills === sprites.length) {
    setTimeout(() => showBanner(), 900);
  }
}

function target() {
  // the closest project in front of you within reach, else Resume HQ
  let best = null;
  for (const s of sprites) {
    const d = Math.hypot(s.x - player.x, s.y - player.y);
    if (d > 2.4 || !s.screen || s.tY <= 0) continue;
    if (Math.abs(s.sx - W / 2) > W * 0.3) continue;
    if (!best || d < best.d) best = { s, d };
  }
  if (best) return { kind: 'repo', s: best.s };
  if (player.y > MH - 4 && dirY > 0.5) return { kind: 'hq' };
  return null;
}
function use() {
  if (paused) return;
  const t = target();
  if (!t) return;
  sfxBlip();
  if (t.kind === 'hq') openResume();
  else openCard(t.s);
}

let promptTimer = 0;
let promptMsg = '';
function flashPrompt(msg) {
  promptMsg = msg;
  promptTimer = 1.8;
}
function updatePrompt() {
  const el = $('#prompt');
  let msg = '';
  if (promptTimer > 0) msg = promptMsg;
  else {
    const t = target();
    if (t?.kind === 'hq') msg = '[E] ENTER RESUME HQ';
    else if (t) msg = `[E] OPEN ${t.s.repo.name}${t.s.dead ? ' (WRECKED)' : ''}`;
    else if (player.y < 5) msg = 'WALK FORWARD ↑';
  }
  if (el.textContent !== msg) el.textContent = msg;
}
function updateHud() {
  $('#hud-left').textContent = sprites.filter((s) => !s.dead).length;
  $('#hud-kills').textContent = kills;
}

// ------------------------------------------------------------------ loop
let last = performance.now();
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!running) player.a += dt * 0.08;
  if (!paused) {
    const turn = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
    player.a += turn * 2.4 * dt - mouseDX * 0.0028 - touchLook * 0.006;
    mouseDX = 0;
    touchLook = 0;
    let fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    let str = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    fwd += -touchMove.y;
    str += touchMove.x;
    const len = Math.hypot(fwd, str);
    if (len > 1) { fwd /= len; str /= len; }
    const sp = (keys.has('ShiftLeft') ? 4.6 : 3.2) * dt;
    setDir();
    const px = planeX / FOV, py = planeY / FOV;
    move((dirX * fwd + px * str) * sp, (dirY * fwd + py * str) * sp);
    if (len > 0.1) player.bob += dt * 10;
    if (keys.has('Space') || firing) shoot();
  }
  gun.t += dt;
  gun.cool -= dt;
  shake = Math.max(0, shake - dt * 2.5);
  promptTimer -= dt;
  for (const s of sprites) s.flash -= dt;
  for (const p of particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 6 * dt; p.life -= dt;
    if (p.z < 0) { p.z = 0; p.vz *= -0.3; p.vx *= 0.6; p.vy *= 0.6; }
  }
  particles = particles.filter((p) => p.life > 0);

  const visible = render();
  drawOverlay(visible);
  if (running) updatePrompt();
  requestAnimationFrame(tick);
}

function resize() {
  setRes();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  screen.width = Math.round(innerWidth * dpr);
  screen.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ input
let firing = false;
const isTouch = matchMedia('(pointer: coarse)').matches;
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') { closeOverlays(); return; }
  if (!running || overlayOpen()) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'Space' && !e.repeat) shoot();
  if (e.code === 'KeyE' || e.code === 'Enter') use();
  if (e.code === 'KeyR' || e.code === 'Tab') openResume();
  if (e.code === 'KeyM') toggleSound();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); firing = false; });
screen.addEventListener('mousedown', (e) => {
  if (!running || isTouch || e.button !== 0) return;
  if (document.pointerLockElement !== screen) { screen.requestPointerLock?.(); return; }
  firing = true;
});
addEventListener('mouseup', () => { firing = false; });
addEventListener('mousemove', (e) => { if (document.pointerLockElement === screen) mouseDX += e.movementX; });
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== screen && running && !overlayOpen()) flashPrompt('CLICK TO AIM');
});

// touch: left stick to move, drag anywhere else to look
if (isTouch) {
  const stick = $('#stick');
  const knob = stick.querySelector('i');
  let stickId = null, lookId = null, lookX = 0;
  stick.addEventListener('pointerdown', (e) => { stickId = e.pointerId; stick.setPointerCapture(e.pointerId); stickMove(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) stickMove(e); });
  const stickEnd = () => { stickId = null; touchMove.x = touchMove.y = 0; knob.style.transform = ''; };
  stick.addEventListener('pointerup', stickEnd);
  stick.addEventListener('pointercancel', stickEnd);
  function stickMove(e) {
    const r = stick.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2);
    let y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    touchMove.x = x;
    touchMove.y = y;
    knob.style.transform = `translate(${x * 36}px, ${y * 36}px)`;
  }
  screen.addEventListener('pointerdown', (e) => { lookId = e.pointerId; lookX = e.clientX; });
  screen.addEventListener('pointermove', (e) => { if (e.pointerId === lookId) { touchLook += e.clientX - lookX; lookX = e.clientX; } });
  screen.addEventListener('pointerup', () => { lookId = null; });
  const fire = $('#t-fire');
  fire.addEventListener('pointerdown', (e) => { e.preventDefault(); firing = true; });
  fire.addEventListener('pointerup', () => { firing = false; });
  fire.addEventListener('pointercancel', () => { firing = false; });
  $('#t-use').addEventListener('click', use);
}

// ------------------------------------------------------------------ UI
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const overlayOpen = () => !$('#card').hidden || !$('#resume').hidden || !$('#start').hidden;
function pause(on) {
  paused = on;
  keys.clear();
  firing = false;
  if (on && document.pointerLockElement) document.exitPointerLock();
}
let lastFocus = null;
function show(el) {
  lastFocus = document.activeElement;
  el.hidden = false;
  pause(true);
  el.querySelector('.close')?.focus();
}
function closeOverlays() {
  if (!$('#start').hidden) return;
  $('#card').hidden = true;
  $('#resume').hidden = true;
  if (running) pause(false);
  lastFocus?.focus?.();
}
for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', closeOverlays);
for (const o of document.querySelectorAll('#card, #resume')) o.addEventListener('click', (e) => { if (e.target === o) closeOverlays(); });

function openCard(s) {
  const r = s.repo;
  $('#card-kicker').textContent = s.dead ? '☠ WRECKED PROJECT' : 'PROJECT';
  $('#card-title').textContent = r.name;
  $('#card-desc').textContent = r.description || 'No description yet. Open it on GitHub to see what it does.';
  const bits = [];
  if (r.language) bits.push(`<span class="dot" style="background:${esc(LANG_COLORS[r.language] || '#2ef2ff')}"></span>${esc(r.language)}`);
  if (r.stars != null) bits.push(`★ ${r.stars}`);
  if (r.pushed) bits.push(`updated ${new Date(r.pushed).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`);
  $('#card-meta').innerHTML = bits.join(' &nbsp;·&nbsp; ');
  const actions = $('#card-actions');
  actions.innerHTML = '';
  const a = document.createElement('a');
  a.className = 'btn primary';
  a.href = r.url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = 'OPEN ON GITHUB ↗';
  actions.append(a);
  if (r.homepage) {
    const h = document.createElement('a');
    h.className = 'btn';
    h.href = r.homepage;
    h.target = '_blank';
    h.rel = 'noopener';
    h.textContent = 'LIVE SITE ↗';
    actions.append(h);
  }
  if (s.dead) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = '🔧 REBUILD';
    b.addEventListener('click', () => {
      s.dead = false;
      s.hp = 3;
      s.tex = spriteTex(r, 0);
      kills--;
      updateHud();
      closeOverlays();
      flashPrompt(`🔧 ${r.name} REBUILT`);
    });
    actions.append(b);
  }
  show($('#card'));
}

function buildResume() {
  const repoCards = repos
    .map((r) => `<a class="repo" href="${esc(r.url)}" target="_blank" rel="noopener"><b>${esc(r.name)}</b><small>${esc(r.description || r.language || 'GitHub project')}</small></a>`)
    .join('');
  $('#resume-body').innerHTML = `
    <div class="r-head">
      <div class="r-avatar">AA</div>
      <div>
        <h2 id="resume-title">${esc(profile.name)}</h2>
        <p>${esc(profile.title)} · ${esc(profile.location)}</p>
      </div>
    </div>
    <div class="r-links">
      <a class="btn primary" href="mailto:${esc(profile.email)}">✉ EMAIL ME</a>
      <a class="btn" href="${esc(profile.github)}" target="_blank" rel="noopener">GITHUB ↗</a>
      <a class="btn" href="${esc(profile.website)}" target="_blank" rel="noopener">AMIRCODESS.COM ↗</a>
    </div>
    <h3>// PROFILE</h3>
    <p>${esc(profile.summary)}</p>
    <h3>// SKILLS</h3>
    <div class="skills">${skills.map((g) => `<div class="skill"><b>${g.icon} ${esc(g.group)}</b><div class="chips">${g.items.map((i) => `<span class="chip">${esc(i)}</span>`).join('')}</div></div>`).join('')}</div>
    <h3>// EXPERIENCE</h3>
    <ul class="timeline">${experience.map((x) => `<li><span class="when">${esc(x.when)}</span><br><b>${x.icon} ${esc(x.role)}, ${esc(x.org)}</b> · ${esc(x.where)}${x.text ? `<p>${esc(x.text)}</p>` : ''}</li>`).join('')}</ul>
    <h3>// EDUCATION</h3>
    <ul class="timeline">${education.map((x) => `<li><span class="when">${esc(x.when)}</span><br><b>${esc(x.title)}, ${esc(x.org)}</b> · ${esc(x.where)}<p>${esc(x.text)}</p></li>`).join('')}</ul>
    <h3>// FEATURED WORK</h3>
    <ul class="timeline">${projects.map((p) => `<li><b>${p.icon} ${esc(p.name)}</b> · <span class="when">${esc(p.tag)}</span>${p.points.map((t) => `<p>${esc(t)}</p>`).join('')}</li>`).join('')}</ul>
    <h3>// TOP GITHUB REPOS</h3>
    <div class="repo-list">${repoCards}</div>
    <h3>// LANGUAGES</h3>
    <div class="skills">${languages.map((l) => `<div class="skill"><b>${esc(l.name)}</b><small class="meta">${esc(l.level)}</small><div class="lang-bar"><i style="width:${(l.fill / 5) * 100}%"></i></div></div>`).join('')}</div>`;
}
function openResume() {
  buildResume();
  show($('#resume'));
}

function showBanner() {
  const b = $('#banner');
  b.innerHTML = 'YOU DESTROYED ALL MY PROJECTS.<br>HIRE ME SO I CAN BUILD MORE.<br><button class="btn primary" id="banner-go">OPEN RESUME</button>';
  b.hidden = false;
  $('#banner-go').addEventListener('click', () => { b.hidden = true; openResume(); });
  setTimeout(() => { b.hidden = true; }, 9000);
}

function toggleSound() {
  soundOn = !soundOn;
  $('#btn-sound').textContent = soundOn ? '🔊' : '🔇';
  if (!soundOn && ac) ac.suspend();
}
$('#btn-sound').addEventListener('click', toggleSound);
$('#btn-resume').addEventListener('click', openResume);

function start() {
  $('#start').hidden = true;
  $('#hud').hidden = false;
  if (isTouch) $('#touch').hidden = false;
  running = true;
  player.a = Math.PI / 2;
  pause(false);
  audio();
  document.activeElement?.blur?.();
  if (!isTouch) screen.requestPointerLock?.();
  flashPrompt(isTouch ? 'DRAG TO LOOK · STICK TO WALK' : 'WASD TO WALK · CLICK TO SHOOT');
}
$('#play').addEventListener('click', start);
$('#skip').addEventListener('click', () => {
  $('#start').hidden = true;
  $('#hud').hidden = false;
  running = true;
  openResume();
});

// ------------------------------------------------------------------ data
async function loadRepos() {
  const fallback = fallbackRepos.map((name) => ({ name, description: '', language: '', stars: null, url: `https://github.com/AMIRAK-code/${name}`, homepage: '' }));
  const sources = [
    async () => (await getJSON('/api/repos')).repos,
    async () => {
      const list = await getJSON('https://api.github.com/users/AMIRAK-code/repos?per_page=100&type=owner');
      return list
        .filter((r) => !r.fork && !r.archived && r.name.toLowerCase() !== 'amirak-code')
        .sort((a, b) => b.stargazers_count - a.stargazers_count || new Date(b.pushed_at) - new Date(a.pushed_at))
        .slice(0, 10)
        .map((r) => ({ name: r.name, description: r.description || '', language: r.language || '', stars: r.stargazers_count, url: r.html_url, homepage: r.homepage || '', pushed: r.pushed_at }));
    },
  ];
  for (const src of sources) {
    try {
      const list = await src();
      if (Array.isArray(list) && list.length) return list;
    } catch {}
  }
  return fallback;
}
async function getJSON(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(res.status);
  return res.json();
}

placeRepos(fallbackRepos.map((name) => ({ name, description: '', language: '', url: `https://github.com/AMIRAK-code/${name}`, homepage: '' })));
requestAnimationFrame(tick);
loadRepos().then((list) => {
  placeRepos(list);
  $('#loading').textContent = `${list.length} PROJECTS READY`;
});
