// MONKEY MAYHEM VR - WebXR monkey arena. Gorilla-style arm locomotion, explosive guns, grab & throw,
// bots, online rooms with friends and spatial voice chat. Runs in the Quest browser or any WebXR browser.
import * as THREE from 'three';
import { Net } from './net.js';
import { createTerminal } from './terminal.js';
import { SERVERS } from './config.js';

const V3 = THREE.Vector3;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const lerpAngle = (a, b, t) => a + ((((b - a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * t;
const r2 = (x) => Math.round(x * 100) / 100;
const $ = (id) => document.getElementById(id);
let ARENA = 50;
const UP = new V3(0, 1, 0);
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const NAMES = ['Bongo', 'Kiko', 'Mango', 'Zazu', 'Biscuit', 'Chunk', 'Rascal', 'Peanut', 'Gizmo', 'Boomer', 'Tango', 'Fuzz'];
const randName = () => NAMES[Math.floor(Math.random() * NAMES.length)] + Math.floor(rnd(10, 99));

/* ================= profile (friend code, name, friends) ================= */
function saveProfile(p) { try { localStorage.setItem('mm_profile', JSON.stringify(p)); } catch (e) {} }
const hslHex = (h, l) => new THREE.Color().setHSL(h, 0.6, l).getHex();
function loadProfile() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem('mm_profile') || 'null'); } catch (e) {}
  if (!p || !/^[A-Z2-9]{6}$/.test(p.code || '')) {
    p = { code: Array.from({ length: 6 }, () => ALPHA[Math.floor(Math.random() * 32)]).join(''), name: randName(), friends: [] };
    saveProfile(p);
  }
  p.friends = Array.isArray(p.friends) ? p.friends : [];
  if (typeof p.hue !== 'number') { p.hue = 0.07; p.lit = 0.28; }
  if (typeof p.fur !== 'number') p.fur = hslHex(p.hue, p.lit);
  return p;
}
const profile = loadProfile();

/* ================= renderer / scene ================= */
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7cc4ea);
scene.fog = new THREE.Fog(0x7cc4ea, 35, 115);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.04, 300);
camera.position.set(0, 1.6, 0);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x4a6a3a, 1.1));
const sun = new THREE.DirectionalLight(0xfff2d0, 2.0);
sun.position.set(20, 40, 10);
scene.add(sun);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ================= audio ================= */
let actx = null, noiseBuf = null;
function getAC() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function noise(dur, f0, f1, gain, type = 'lowpass') {
  if (!actx) return;
  const t = actx.currentTime;
  const s = actx.createBufferSource();
  s.buffer = noiseBuf; s.loop = true;
  const f = actx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = actx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(actx.destination);
  s.start(t); s.stop(t + dur + 0.05);
}
function tone(f0, f1, dur, gain, type = 'square') {
  if (!actx) return;
  const t = actx.currentTime;
  const o = actx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = actx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(actx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function sfx(k, v = 1) {
  if (!actx || v < 0.03) return;
  switch (k) {
    case 'shot': noise(0.09, 3000, 800, 0.35 * v, 'bandpass'); tone(220, 60, 0.08, 0.12 * v); break;
    case 'shotgun': noise(0.3, 2500, 250, 0.7 * v); tone(120, 40, 0.15, 0.2 * v); break;
    case 'rocket': noise(0.4, 1500, 300, 0.4 * v, 'bandpass'); tone(150, 50, 0.25, 0.15 * v, 'sawtooth'); break;
    case 'boom': noise(1.5, 900, 40, 1.2 * v); tone(70, 25, 0.9, 0.7 * v, 'sine'); break;
    case 'hit': noise(0.08, 900, 200, 0.4 * v); break;
    case 'spawn': tone(400, 1400, 0.18, 0.14, 'triangle'); break;
    case 'click': tone(900, 600, 0.04, 0.12, 'square'); break;
  }
}
const distVol = (p) => clamp(1.1 - p.distanceTo(playerHead) / 55, 0, 1);

/* ================= game state ================= */
const player = { hp: 100, vel: new V3(), kills: 0, deaths: 0, hurt: 0, lastBy: null, inv: 0, reserve: {} };
let mode = 'free', curMapId = '';
const match = { limit: 15, scores: new Map(), over: false, t: 0, winner: '' };
const playerHead = new V3();
let online = false;
const voice = { speak: 0, yell: 0 };
const mic = { ok: false, an: null, buf: null };
let micStream = null;
let hudNote = '', hudNoteT = 0;
const note = (t) => { hudNote = t; hudNoteT = 4; };
const setStatus = (t) => { const s = $('status'); if (s) s.textContent = t; };

/* ================= world ================= */
const colliders = [];
let curParent = scene;
function addBox(x, y, z, w, h, d, color, collide = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y + h / 2, z);
  curParent.add(m);
  if (collide) colliders.push({ min: new V3(x - w / 2, y, z - d / 2), max: new V3(x + w / 2, y + h, z + d / 2) });
  return m;
}
function makeLabel(text, sub, w = 2.4) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(10,20,10,.8)'; x.fillRect(0, 0, 512, 160);
  x.strokeStyle = '#ffd23f'; x.lineWidth = 6; x.strokeRect(3, 3, 506, 154);
  x.fillStyle = '#ffd23f'; x.font = 'bold 58px sans-serif'; x.textAlign = 'center'; x.fillText(text, 256, 82);
  x.fillStyle = '#ffffff'; x.font = '30px sans-serif'; x.fillText(sub, 256, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, w * 160 / 512), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
}
{
  // Monkey mirror: a window into a lit room where your reflection lives
  const MZ = -4;
  addBox(-4.6, 0, MZ, 6.8, 6, 0.3, 0x4a4a52);
  addBox(4.6, 0, MZ, 6.8, 6, 0.3, 0x4a4a52);
  addBox(0, 0, MZ, 2.4, 0.3, 0.3, 0x4a4a52);
  addBox(0, 2.6, MZ, 2.4, 3.4, 0.3, 0x4a4a52);
  addBox(0, 0, -13, 24, 6, 0.3, 0x2a2a35);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.5, 0.1), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  frame.position.set(0, 1.45, MZ - 0.1); scene.add(frame);
  const lamp = new THREE.PointLight(0xfff0d0, 8, 14); lamp.position.set(0, 3, -8); scene.add(lamp);
  const mirrorSign = makeLabel('MONKEY MIRROR', 'say hi to yourself');
  mirrorSign.position.set(0, 3.4, MZ + 0.2); scene.add(mirrorSign);
}
const MIRROR_Z = -4;

/* ================= items & guns ================= */
const ITEMS = [
  { name: 'Pistol', kind: 'gun', rate: 0.2, speed: 70, dmg: 30, len: 0.12, color: 0x2b2b2b, accent: 0xcccccc, tracer: 0xffee88, spread: 0.004 },
  { name: 'Machine Gun', kind: 'gun', auto: true, rate: 0.07, speed: 80, dmg: 14, len: 0.3, color: 0x333a2a, accent: 0x999999, tracer: 0xffcc55, spread: 0.03 },
  { name: 'Shotgun', kind: 'gun', rate: 0.75, speed: 60, dmg: 16, len: 0.4, color: 0x5a3b22, accent: 0xaaaaaa, tracer: 0xffaa44, pellets: 9, spread: 0.11, life: 1 },
  { name: 'Rocket Launcher', kind: 'gun', rate: 1.1, speed: 28, explode: 5.5, power: 85, len: 0.55, rad: 0.05, color: 0x55603a, accent: 0xcc3322, rocket: true, life: 6 },
  { name: 'Grenade Launcher', kind: 'gun', rate: 0.6, speed: 17, explode: 4.5, power: 70, len: 0.3, rad: 0.035, color: 0x3a3f4a, accent: 0xddaa22, gravity: true, bounce: true, fuse: 1.8, life: 4, grenadeShell: true },
  { name: 'Mini Nuke', kind: 'gun', rate: 2.5, speed: 20, explode: 13, power: 170, len: 0.45, rad: 0.08, color: 0x222222, accent: 0xff3300, nuke: true, life: 8 },
  { name: 'Grenade', kind: 'throw', prop: 'grenade' },
  { name: 'Dynamite', kind: 'throw', prop: 'dynamite' },
  { name: 'Explosive Barrel', kind: 'throw', prop: 'barrel' },
];
ITEMS.forEach((it) => { if (it.kind === 'gun') it.muzzle = 0.12 + it.len; });
// [magazine size, starting reserve, reload seconds]
const AMMO = { 'Pistol': [12, 48, 1.0], 'Machine Gun': [30, 120, 1.6], 'Shotgun': [6, 24, 1.8], 'Rocket Launcher': [2, 6, 2.2], 'Grenade Launcher': [4, 12, 2.0], 'Mini Nuke': [1, 2, 3.0] };
ITEMS.forEach((it, i) => { if (it.kind === 'gun') { [it.mag, it.res, it.reload] = AMMO[it.name]; player.reserve[i] = it.res; } });
function resetAmmo() { ITEMS.forEach((it, i) => { if (it.kind === 'gun') player.reserve[i] = it.res; }); }
const BOT_DEFS = [
  { speed: 30, dmg: 9, life: 3, tracer: 0xff5533 },
  { speed: 36, dmg: 5, life: 3, tracer: 0xff9933 },
  { rocket: true, speed: 17, explode: 4, power: 45, life: 6 },
];
function makeGunMesh(def) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: def.color });
  const dark = new THREE.MeshLambertMaterial({ color: 0x151515 });
  const acc = new THREE.MeshLambertMaterial({ color: def.accent || 0x999999 });
  const add = (geo, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
  const L = def.len;
  add(new THREE.BoxGeometry(0.045, 0.07, 0.16), mat, 0, 0, 0);
  add(new THREE.BoxGeometry(0.035, 0.09, 0.04), dark, 0, -0.07, 0.05, 0.2);
  if (def.rocket || def.nuke) {
    const r = def.rad;
    add(new THREE.CylinderGeometry(r, r, L, 12), mat, 0, 0.03, 0.05 - L / 2, Math.PI / 2);
    add(new THREE.CylinderGeometry(r * 1.3, r, 0.06, 12), acc, 0, 0.03, 0.05 - L, Math.PI / 2);
    if (def.nuke) add(new THREE.CylinderGeometry(r * 1.05, r * 1.05, 0.05, 12), new THREE.MeshBasicMaterial({ color: 0xffdd00 }), 0, 0.03, -0.12, Math.PI / 2);
  } else {
    add(new THREE.CylinderGeometry(def.rad || 0.014, def.rad || 0.014, L, 8), dark, 0, 0.01, -0.08 - L / 2, Math.PI / 2);
    if (def.name === 'Machine Gun') add(new THREE.BoxGeometry(0.03, 0.12, 0.05), acc, 0, -0.09, -0.02);
    if (def.name === 'Grenade Launcher') add(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 10), acc, 0, 0, -0.04, Math.PI / 2);
    if (def.name === 'Shotgun') add(new THREE.BoxGeometry(0.05, 0.05, 0.14), acc, 0, -0.03, -0.18);
  }
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc040 }));
  flash.position.set(0, 0.01, -0.1 - L);
  flash.visible = false;
  g.add(flash);
  g.userData.flash = flash;
  return g;
}

/* ================= monkeys ================= */
const sphGeo = new THREE.SphereGeometry(1, 14, 10);
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const armGeo = new THREE.CylinderGeometry(0.045, 0.035, 1, 8).translate(0, 0.5, 0);
const legGeo = new THREE.CylinderGeometry(0.06, 0.045, 0.6, 8).translate(0, -0.3, 0);
const domeGeo = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
const rimGeo = new THREE.TorusGeometry(1, 0.07, 6, 20);

function makeMonkey(color) {
  const root = new THREE.Group(), g = new THREE.Group(), limbs = new THREE.Group();
  g.rotation.order = 'YXZ';
  root.add(g); root.add(limbs);
  const fur = new THREE.MeshLambertMaterial({ color });
  const skin = new THREE.MeshLambertMaterial({ color: 0xd9a67c });
  const eyeMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const black = new THREE.MeshLambertMaterial({ color: 0x050505 });
  const mouthMat = new THREE.MeshLambertMaterial({ color: 0x3a0505 });
  const olive = new THREE.MeshLambertMaterial({ color: 0x4b5a24 });
  const oliveD = new THREE.MeshLambertMaterial({ color: 0x333f18 });
  const S = (geo, mat, sx, sy = sx, sz = sx) => { const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); return m; };
  const at = (o, x, y, z, parent) => { o.position.set(x, y, z); parent.add(o); return o; };

  at(S(sphGeo, fur, 0.2, 0.27, 0.16), 0, 0.88, 0, g);          // body
  at(S(sphGeo, skin, 0.15, 0.2, 0.08), 0, 0.86, 0.1, g);       // belly
  const headG = new THREE.Group(); headG.position.set(0, 1.28, 0); g.add(headG);
  at(S(sphGeo, fur, 0.15), 0, 0, 0, headG);
  at(S(sphGeo, skin, 0.11, 0.1, 0.07), 0, -0.01, 0.09, headG);  // face plate
  at(S(sphGeo, skin, 0.075, 0.055, 0.07), 0, -0.045, 0.14, headG); // muzzle
  for (const s of [-1, 1]) at(S(sphGeo, skin, 0.05, 0.05, 0.02), s * 0.15, 0, 0, headG); // ears
  const eyes = [], pupils = [], brows = [];
  for (const s of [-1, 1]) {
    at(S(sphGeo, black, 0.042), s * 0.055, 0.035, 0.115, headG);  // eye socket
    const eye = new THREE.Group(); eye.position.set(s * 0.055, 0.035, 0.125); headG.add(eye);
    eye.add(S(sphGeo, eyeMat, 0.034));
    const pupil = S(sphGeo, black, 0.016); pupil.position.z = 0.028; eye.add(pupil);
    eyes.push(eye); pupils.push(pupil);
    const brow = S(boxGeo, fur, 0.075, 0.016, 0.016); brow.position.set(s * 0.055, 0.085, 0.14); brow.userData.side = s;
    headG.add(brow); brows.push(brow);
  }
  const mouth = at(S(sphGeo, mouthMat, 0.04, 0.004, 0.02), 0, -0.075, 0.185, headG);
  const jaw = at(S(sphGeo, skin, 0.055, 0.028, 0.055), 0, -0.105, 0.11, headG);
  // war helmet
  const helmet = new THREE.Group(); helmet.position.set(0, 0.105, 0); helmet.rotation.x = -0.12; headG.add(helmet);
  helmet.add(S(domeGeo, olive, 0.185));
  const rim = S(rimGeo, oliveD, 0.185); rim.rotation.x = Math.PI / 2; helmet.add(rim);
  at(S(boxGeo, new THREE.MeshLambertMaterial({ color: 0xc9b458 }), 0.06, 0.045, 0.012), 0, 0.1, 0.178, helmet);
  const legs = []; // hands-only monkey: no legs
  const arms = [], hands = [];
  for (let k = 0; k < 2; k++) {
    const arm = new THREE.Mesh(armGeo, fur); limbs.add(arm); arms.push(arm);
    const h = new THREE.Group(); h.add(S(sphGeo, fur, 0.065)); limbs.add(h); hands.push(h);
  }
  const shoulders = [new V3(0.21, 1.1, 0), new V3(-0.21, 1.1, 0)]; // 0 = left (+x), 1 = right (-x); model faces +Z
  const m = { root, group: g, headG, helmet, arms, hands, legs };
  m.setTransform = (base, yaw, pitch, scale, tilt = 0, swing = 0) => {
    g.position.copy(base); g.rotation.set(tilt, yaw, 0); g.scale.setScalar(scale);
    headG.rotation.set(-pitch, 0, 0);
    g.updateMatrixWorld(true);
  };
  m.setLimbs = (hL, hR) => {
    const hs = [hL, hR];
    for (let k = 0; k < 2; k++) {
      const sh = g.localToWorld(shoulders[k].clone());
      const hp = hs[k] || g.localToWorld(new V3(shoulders[k].x * 1.5, 0.62, 0.12));
      hands[k].position.copy(hp);
      const d = hp.clone().sub(sh), len = d.length() || 1e-4;
      arms[k].position.copy(sh);
      arms[k].quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / len));
      arms[k].scale.set(1, len, 1);
    }
  };
  const skinBase = new THREE.Color(0xd9a67c), bloodC = new THREE.Color(0x8a0a0a);
  m.setFace = (speak, yell, anger, blood) => {
    const open = clamp(speak * 0.8 + yell * 0.9, 0, 1);
    mouth.scale.set(0.04 + open * 0.012, 0.004 + open * 0.05, 0.02 + open * 0.01);
    jaw.position.y = -0.105 - open * 0.05;
    const pop = clamp(yell, 0, 1);
    for (let i = 0; i < 2; i++) {
      eyes[i].position.z = 0.125 + pop * 0.085;   // eyes pop out of their sockets
      eyes[i].scale.setScalar(1 + pop * 0.95);
      pupils[i].scale.setScalar(1 - pop * 0.35);
    }
    const rr = 1 - pop * 0.7 - anger * 0.08;
    eyeMat.color.setRGB(1, rr, rr);
    const th = 0.22 + anger * 0.3 + pop * 0.3;
    for (const b of brows) b.rotation.z = b.userData.side * th;
    skin.color.lerpColors(skinBase, bloodC, clamp(blood, 0, 1) * 0.8);
    headG.rotation.z = pop > 0.2 ? (Math.random() - 0.5) * 0.07 * pop : 0;
  };
  m.setFur = (c) => fur.color.setHex(c);
  m.setFace(0, 0, 0.6, 0);
  return m;
}

/* ================= particles, decals, flashes ================= */
const MAXP = 1000;
const pMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAXP);
pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pMesh.frustumCulled = false;
scene.add(pMesh);
const parts = [];
const dummy = new THREE.Object3D();
const tmpC = new THREE.Color(), tmpC2 = new THREE.Color();
dummy.scale.setScalar(0); dummy.updateMatrix();
const zeroMat = dummy.matrix.clone();
for (let i = 0; i < MAXP; i++) {
  parts.push({ a: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s0: 0, s1: 0, c0: 0, c1: 0, g: 0, d: 0, blood: false });
  pMesh.setMatrixAt(i, zeroMat);
  pMesh.setColorAt(i, tmpC.setHex(0xffffff));
}
let pPtr = 0;
function emit(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, g = 0, d = 0, blood = false) {
  const p = parts[pPtr]; pPtr = (pPtr + 1) % MAXP;
  p.a = true; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = life; p.max = life;
  p.s0 = s0; p.s1 = s1; p.c0 = c0; p.c1 = c1; p.g = g; p.d = d; p.blood = blood;
}
const randDir = () => { const v = new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)); if (v.lengthSq() < 1e-4) v.set(0, 1, 0); return v.normalize(); };
const splatGeo = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
function makeDecalPool(color, n) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const arr = [];
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(splatGeo, mat); m.visible = false; scene.add(m); arr.push(m); }
  return { arr, i: 0 };
}
const bloodPool = makeDecalPool(0x6e0505, 110), scorchPool = makeDecalPool(0x0a0a0a, 24);
function splat(pool, x, z, s) {
  const m = pool.arr[pool.i]; pool.i = (pool.i + 1) % pool.arr.length;
  m.visible = true; m.position.set(x, 0.012 + Math.random() * 0.004, z);
  m.scale.set(s * rnd(0.7, 1.3), 1, s * rnd(0.7, 1.3)); m.rotation.y = rnd(0, 6.283);
}
function bloodBurst(pos, dir, n) {
  for (let i = 0; i < n; i++) {
    const r = randDir();
    const sp = rnd(1, 5);
    emit(pos.x, pos.y, pos.z, dir.x * sp + r.x * 2, dir.y * sp + r.y * 2 + 1, dir.z * sp + r.z * 2, rnd(0.6, 1.3), rnd(0.025, 0.05), 0.02, 0xcc0a0a, 0x5a0000, 12, 0.2, true);
  }
}
const flashes = [];
function updateParticles(dt) {
  for (let i = 0; i < MAXP; i++) {
    const p = parts[i];
    if (!p.a) continue;
    p.life -= dt;
    if (p.life <= 0) { p.a = false; pMesh.setMatrixAt(i, zeroMat); continue; }
    p.vy -= p.g * dt;
    const dr = Math.max(0, 1 - p.d * dt);
    p.vx *= dr; p.vy *= dr; p.vz *= dr;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.blood && p.y < 0.03) { splat(bloodPool, p.x, p.z, rnd(0.05, 0.16)); p.a = false; pMesh.setMatrixAt(i, zeroMat); continue; }
    if (p.y < 0.02 && !p.blood) { p.y = 0.02; p.vy = Math.abs(p.vy) * 0.3; }
    const t = 1 - p.life / p.max;
    dummy.position.set(p.x, p.y, p.z);
    dummy.scale.setScalar(lerp(p.s0, p.s1, t));
    dummy.updateMatrix();
    pMesh.setMatrixAt(i, dummy.matrix);
    tmpC.setHex(p.c0).lerp(tmpC2.setHex(p.c1), t);
    pMesh.setColorAt(i, tmpC);
  }
  pMesh.instanceMatrix.needsUpdate = true;
  if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i]; f.t += dt;
    const k = f.t / f.dur;
    if (k >= 1) { scene.remove(f.mesh); f.mesh.material.dispose(); flashes.splice(i, 1); continue; }
    f.mesh.scale.setScalar(f.R * (0.25 + k * 1.1));
    f.mesh.material.opacity = 0.9 * (1 - k);
  }
}

/* ================= physics helpers ================= */
function supportHeight(x, z, y, tol = 0.35) {
  let h = 0;
  for (const c of colliders) if (x > c.min.x && x < c.max.x && z > c.min.z && z < c.max.z && c.max.y <= y + tol && c.max.y > h) h = c.max.y;
  return h;
}
function insideAny(p) {
  for (const c of colliders) if (p.x > c.min.x && p.x < c.max.x && p.y > c.min.y && p.y < c.max.y && p.z > c.min.z && p.z < c.max.z) return true;
  return false;
}
function collideSphere(pos, vel, r, rest) {
  let hit = false;
  if (pos.y < r) { pos.y = r; if (vel.y < 0) vel.y *= -rest; hit = true; }
  for (const c of colliders) {
    const cx = clamp(pos.x, c.min.x, c.max.x), cy = clamp(pos.y, c.min.y, c.max.y), cz = clamp(pos.z, c.min.z, c.max.z);
    let dx = pos.x - cx, dy = pos.y - cy, dz = pos.z - cz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < r * r) {
      let d = Math.sqrt(d2);
      if (d < 1e-5) { dx = 0; dy = 1; dz = 0; d = 0; } else { dx /= d; dy /= d; dz /= d; }
      const pen = r - d;
      pos.x += dx * pen; pos.y += dy * pen; pos.z += dz * pen;
      const vn = vel.x * dx + vel.y * dy + vel.z * dz;
      if (vn < 0) { vel.x -= (1 + rest) * vn * dx; vel.y -= (1 + rest) * vn * dy; vel.z -= (1 + rest) * vn * dz; }
      hit = true;
    }
  }
  const rr = Math.hypot(pos.x, pos.z);
  if (rr > ARENA - r) {
    const k = (ARENA - r) / rr; pos.x *= k; pos.z *= k;
    const nx = pos.x / (ARENA - r), nz = pos.z / (ARENA - r);
    const vn = vel.x * nx + vel.z * nz;
    if (vn > 0) { vel.x -= (1 + rest) * vn * nx; vel.z -= (1 + rest) * vn * nz; }
    hit = true;
  }
  return hit;
}
function isTouching(p) {
  if (p.y < 0.12) return true;
  for (const c of colliders) {
    if (p.x > c.min.x - 0.07 && p.x < c.max.x + 0.07 && p.y > c.min.y - 0.07 && p.y < c.max.y + 0.07 && p.z > c.min.z - 0.07 && p.z < c.max.z + 0.07) return true;
  }
  return false;
}

/* ================= props (grab & throw) ================= */
const props = [];
const PROPS = {
  crate: { r: 0.32, mk: () => new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshLambertMaterial({ color: 0x9a6b3a })) },
  barrel: {
    r: 0.4, explosive: true, R: 5.5, power: 95, sync: true,
    mk: () => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.85, 12), new THREE.MeshLambertMaterial({ color: 0xc02a1a })));
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.12, 12), new THREE.MeshLambertMaterial({ color: 0xffd23f }));
      g.add(band);
      return g;
    },
  },
  grenade: { r: 0.08, fuse: 2.2, R: 4.5, power: 100, sync: true, mk: () => new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshLambertMaterial({ color: 0x4a5a2a })) },
  dynamite: {
    r: 0.1, fuse: 3, R: 6.5, power: 140, sync: true,
    mk: () => {
      const g = new THREE.Group();
      const mat = new THREE.MeshLambertMaterial({ color: 0xcc2a2a });
      for (const x of [-0.04, 0, 0.04]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 8), mat); s.position.x = x; g.add(s); }
      return g;
    },
  },
};
function spawnProp(type, pos, vel, owner = 'player', ownerId = null, armed = false) {
  const def = PROPS[type];
  const mesh = def.mk();
  mesh.position.copy(pos);
  scene.add(mesh);
  const p = { type, def, mesh, pos: pos.clone(), vel: vel.clone(), r: def.r, held: null, fuse: armed ? def.fuse || 0 : 0, dead: false, owner, ownerId };
  props.push(p);
  return p;
}
function detonate(p) {
  if (p.dead) return;
  p.dead = true;
  scene.remove(p.mesh);
  if (p.held) { p.held.held = null; p.held = null; }
  explode(p.pos, p.def.R || 4, p.def.power || 80, p.owner, p.ownerId);
}
function updateProps(dt) {
  for (const p of props) {
    if (p.dead) continue;
    if (p.held) {
      const h = p.held;
      p.pos.copy(h.wp).addScaledVector(fwd(h), 0.06);
      p.vel.set(0, 0, 0);
      p.mesh.position.copy(p.pos);
      p.mesh.quaternion.copy(h.wq);
      continue;
    }
    p.vel.y -= 14 * dt;
    p.pos.addScaledVector(p.vel, dt);
    const grounded = collideSphere(p.pos, p.vel, p.r, 0.35);
    if (grounded && p.pos.y < p.r + 0.03) { const f = Math.pow(0.1, dt); p.vel.x *= f; p.vel.z *= f; }
    p.mesh.position.copy(p.pos);
    p.mesh.rotation.x += p.vel.z * dt * 1.5;
    p.mesh.rotation.z -= p.vel.x * dt * 1.5;
    if (p.fuse > 0) {
      p.fuse -= dt;
      emit(p.pos.x, p.pos.y + p.r, p.pos.z, rnd(-0.5, 0.5), rnd(0.5, 1.5), rnd(-0.5, 0.5), 0.25, 0.03, 0.005, 0xffee66, 0xff5500, 0, 0);
      if (p.fuse <= 0) { detonate(p); continue; }
    }
    const speed = p.vel.length();
    if (speed > 5 && !online) {
      for (const b of bots) {
        if (b.dead || b.off) continue;
        if (Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z) < 0.55 && p.pos.y > b.pos.y && p.pos.y < b.pos.y + 1.6) {
          damageBot(b, speed * 3.5, p.pos, p.vel.clone().normalize());
          p.vel.multiplyScalar(-0.3);
          if (p.def.explosive && speed > 9) p.fuse = 0.05;
        }
      }
    }
    if (p.def.explosive && speed > 14 && grounded) p.fuse = 0.05;
  }
  for (let i = props.length - 1; i >= 0; i--) if (props[i].dead) props.splice(i, 1);
}
function spawnStartProps() { // starting props: some right next to spawn so you can try grabbing immediately
  spawnProp('crate', new V3(-1.6, 0.4, -1.4), new V3());
  spawnProp('crate', new V3(-2.1, 0.4, 0.3), new V3());
  spawnProp('barrel', new V3(1.8, 0.5, 1.4), new V3());
  spawnProp('barrel', new V3(2.4, 0.5, -0.2), new V3());
  for (let i = 0; i < 8; i++) {
    const a = rnd(0, 6.283), r = rnd(14, ARENA - 6);
    spawnProp(i % 2 ? 'barrel' : 'crate', new V3(Math.cos(a) * r, 0.5, Math.sin(a) * r), new V3());
  }
}

/* ================= bullets & explosions ================= */
const bullets = [];
const mTracer = new THREE.BoxGeometry(0.02, 0.02, 0.5);
const matRocket = new THREE.MeshLambertMaterial({ color: 0x777777 });
const matRed = new THREE.MeshLambertMaterial({ color: 0xcc2222 });
function spawnBullet(pos, dir, def, owner, ownerId = null) {
  let mesh;
  if (def.rocket) {
    mesh = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 8), matRocket); b.rotation.x = Math.PI / 2;
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 8), matRed); c.rotation.x = Math.PI / 2; c.position.z = 0.26;
    mesh.add(b); mesh.add(c);
  } else if (def.nuke) {
    mesh = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff3a10 }));
  } else if (def.grenadeShell) {
    mesh = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshLambertMaterial({ color: 0x4a5a2a }));
  } else {
    mesh = new THREE.Mesh(mTracer, new THREE.MeshBasicMaterial({ color: def.tracer || 0xffee88 }));
  }
  mesh.position.copy(pos);
  scene.add(mesh);
  bullets.push({ pos: pos.clone(), vel: dir.clone().multiplyScalar(def.speed), def, owner, ownerId, mesh, life: def.life || 3, fuse: def.fuse || 0 });
}
function impact(b) {
  const d = b.def;
  if (d.explode) explode(b.pos, d.explode, d.power, b.owner, b.ownerId);
  else for (let i = 0; i < 5; i++) { const r = randDir(); emit(b.pos.x, b.pos.y, b.pos.z, r.x * 3, r.y * 3 + 1, r.z * 3, 0.3, 0.025, 0.005, 0xffdd88, 0xff6600, 10, 0); }
  return true;
}
function bulletHit(b) {
  const p = b.pos, def = b.def;
  if (def.bounce) { if (collideSphere(p, b.vel, 0.08, 0.45)) { b.vel.x *= 0.85; b.vel.z *= 0.85; } }
  else if (p.y < 0.03 || insideAny(p) || Math.hypot(p.x, p.z) > ARENA) return impact(b);
  if (b.owner === 'player') {
    for (const bot of bots) {
      if (bot.dead || bot.off) continue;
      const head = new V3(bot.pos.x, bot.pos.y + 1.3, bot.pos.z), chest = new V3(bot.pos.x, bot.pos.y + 0.85, bot.pos.z);
      const hs = p.distanceTo(head) < 0.2, cs = p.distanceTo(chest) < 0.42;
      if (hs || cs) {
        if (def.explode) return impact(b);
        damageBot(bot, def.dmg * (hs ? 2 : 1), p, b.vel.clone().normalize());
        return true;
      }
    }
    if (online) {
      for (const r of remotes.values()) {
        if (!r.init) continue;
        if (p.distanceTo(r.head) < 0.22 || p.distanceTo(new V3(r.head.x, r.head.y - 0.5, r.head.z)) < 0.4) {
          if (def.explode) return impact(b);
          bloodBurst(p, b.vel.clone().normalize(), 8);
          sfx('hit', 0.7);
          return true;
        }
      }
    }
  } else if (p.distanceTo(playerHead) < 0.26 || p.distanceTo(new V3(playerHead.x, playerHead.y - 0.55, playerHead.z)) < 0.4) {
    if (def.explode) return impact(b);
    hurtPlayer(def.dmg, b.ownerId);
    bloodBurst(p, b.vel.clone().normalize(), 6);
    return true;
  }
  for (const l of lootBoxes) if (!l.open && p.distanceTo(l.pos) < 0.55) { openLoot(l); return impact(b); }
  for (const pr of props) {
    if (pr.dead || pr.held) continue;
    if (p.distanceTo(pr.pos) < pr.r + 0.05) {
      pr.vel.addScaledVector(b.vel, 0.02);
      if (pr.def.explosive) pr.fuse = Math.max(pr.fuse, 0.05);
      if (def.explode) return impact(b);
      return impact(b);
    }
  }
  return false;
}
function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    let dead = false;
    if (b.def.gravity) b.vel.y -= 18 * dt;
    const steps = Math.max(1, Math.ceil(b.vel.length() * dt / 0.25));
    const sx = b.vel.x * dt / steps, sy = b.vel.y * dt / steps, sz = b.vel.z * dt / steps;
    for (let s = 0; s < steps && !dead; s++) {
      b.pos.x += sx; b.pos.y += sy; b.pos.z += sz;
      if (bulletHit(b)) dead = true;
    }
    b.life -= dt;
    if (!dead && b.fuse) { b.fuse -= dt; if (b.fuse <= 0) { impact(b); dead = true; } }
    if (!dead && b.life <= 0) dead = true;
    if (!dead) {
      b.mesh.position.copy(b.pos);
      b.mesh.lookAt(b.pos.x + b.vel.x, b.pos.y + b.vel.y, b.pos.z + b.vel.z);
      if (b.def.rocket || b.def.nuke) emit(b.pos.x, b.pos.y, b.pos.z, rnd(-0.3, 0.3), rnd(-0.3, 0.3), rnd(-0.3, 0.3), 0.6, 0.12, 0.3, 0xaaaaaa, 0x333333, 0, 1);
    }
    if (dead) { scene.remove(b.mesh); bullets.splice(i, 1); }
  }
}
function explode(pos, R, power, owner = 'player', ownerId = null) {
  sfx('boom', clamp(R / 6, 0.5, 1.6) * distVol(pos));
  const n = Math.floor(24 + R * 9);
  for (let i = 0; i < n; i++) {
    const d = randDir(), sp = rnd(0.3, 1) * R * 2.2;
    emit(pos.x, pos.y, pos.z, d.x * sp, d.y * sp + R * 0.4, d.z * sp, rnd(0.35, 0.9), R * 0.07 * rnd(0.6, 1.3), R * 0.02, 0xfff0a0, 0xb02800, 2, 2.2);
  }
  for (let i = 0; i < n / 2; i++) {
    const d = randDir(), sp = rnd(0.1, 0.6) * R;
    emit(pos.x + d.x * R * 0.2, pos.y + d.y * R * 0.2, pos.z + d.z * R * 0.2, d.x * sp, Math.abs(d.y) * sp + 1, d.z * sp, rnd(1, 2.2), R * 0.1, R * 0.2, 0x555555, 0x1a1a1a, -0.5, 0.8);
  }
  const fm = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, depthWrite: false }));
  fm.position.copy(pos); scene.add(fm);
  flashes.push({ mesh: fm, t: 0, dur: 0.35 + R * 0.02, R });
  if (pos.y < R * 0.6) splat(scorchPool, pos.x, pos.z, R * 0.45);

  for (const l of lootBoxes) if (!l.open && l.pos.distanceTo(pos) < R) openLoot(l);
  for (const b of bots) {
    if (b.dead || b.off) continue;
    const c = new V3(b.pos.x, b.pos.y + 0.9, b.pos.z);
    const d = c.distanceTo(pos);
    if (d < R) {
      const f = 1 - d / R, dir = c.clone().sub(pos).normalize();
      b.kb.addScaledVector(dir, f * power * 0.12);
      b.vel.y = Math.max(b.vel.y, f * power * 0.08);
      damageBot(b, power * f, c, dir);
    }
  }
  const hd = playerHead.distanceTo(pos);
  if (hd < R * 1.1) {
    const f = 1 - hd / (R * 1.1), dir = playerHead.clone().sub(pos).normalize();
    player.vel.addScaledVector(dir, f * (R > 8 ? 26 : 14));
    player.vel.y += f * 6;
    if (player.vel.length() > 24) player.vel.setLength(24);
    hurtPlayer(power * f * (owner === 'player' ? 0.25 : 0.7), owner === 'remote' ? ownerId : null);
    hapticAll(1, 150);
  }
  for (const p of props) {
    if (p.dead || p.held) continue;
    const d = p.pos.distanceTo(pos);
    if (d < R * 1.3 && d > 0.01) {
      const f = 1 - d / (R * 1.3);
      p.vel.addScaledVector(p.pos.clone().sub(pos).normalize(), f * power * 0.13);
      p.vel.y += f * 4;
      if ((p.def.explosive || p.def.fuse) && d < R * 0.9 && p.fuse <= 0) p.fuse = 0.12 + d * 0.03;
    }
  }
}

/* ================= bots ================= */
const bots = [];
const FURS = [0x5b3a22, 0x3b2a1f, 0x8a5a2b, 0x2e2e33, 0x6b4a35, 0x7a3b1d];
const botTarget = new V3();
class Bot {
  constructor(i) {
    this.kind = i % 3;
    this.m = makeMonkey(FURS[i % FURS.length]);
    scene.add(this.m.root);
    this.pos = new V3(); this.vel = new V3(); this.kb = new V3();
    this.t = rnd(0, 10); this.talk = 0; this.talkT = rnd(1, 4); this.yell = 0;
    this.fire = rnd(2, 5); this.burst = 0; this.burstT = 0;
    this.strafe = Math.random() < 0.5 ? 1 : -1; this.strafeT = rnd(2, 5);
    this.off = false;
    const def = [ITEMS[0], ITEMS[1], ITEMS[3]][this.kind];
    this.pivot = new THREE.Group();
    const gm = makeGunMesh(def); gm.rotation.y = Math.PI; gm.scale.setScalar(1.15);
    this.pivot.add(gm); this.flash = gm.userData.flash;
    this.m.hands[1].add(this.pivot);
    this.respawn();
  }
  respawn() {
    for (let n = 0; n < 25; n++) {
      const a = rnd(0, 6.283), r = rnd(16, ARENA - 8);
      this.pos.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      if (!insideAny(new V3(this.pos.x, 0.5, this.pos.z)) && !insideAny(new V3(this.pos.x, 1.5, this.pos.z))) break;
    }
    this.vel.set(0, 0, 0); this.kb.set(0, 0, 0);
    this.hp = 100; this.dead = false; this.deadT = 0; this.blood = 0; this.yaw = 0; this.flashT = 0;
  }
  update(dt) {
    const m = this.m;
    this.t += dt;
    this.yell = Math.max(0, this.yell - dt * 1.4);
    if (this.flashT > 0) { this.flashT -= dt; this.flash.visible = this.flashT > 0; }
    if (this.dead) {
      this.deadT += dt;
      const k = Math.min(1, this.deadT / 0.5);
      m.setTransform(new V3(this.pos.x, Math.max(0.1, this.pos.y + 0.12 * k), this.pos.z), this.yaw, 0, 1, -k * Math.PI / 2, 0);
      m.setLimbs(null, null);
      m.setFace(0, 1, 0.6, 1);
      if (this.deadT > (mode === 'combat' ? 3 : 5)) this.respawn();
      return;
    }
    const dx = playerHead.x - this.pos.x, dz = playerHead.z - this.pos.z;
    const d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
    let mx = 0, mz = 0;
    if (d > 18) { mx = nx; mz = nz; } else if (d < 8) { mx = -nx; mz = -nz; }
    this.strafeT -= dt;
    if (this.strafeT < 0) { this.strafe *= -1; this.strafeT = rnd(1.5, 4); }
    mx += -nz * this.strafe * 0.8; mz += nx * this.strafe * 0.8;
    const ml = Math.hypot(mx, mz) || 1, sp = 4;
    this.vel.x = lerp(this.vel.x, mx / ml * sp, Math.min(1, dt * 4));
    this.vel.z = lerp(this.vel.z, mz / ml * sp, Math.min(1, dt * 4));
    this.vel.y -= 18 * dt;
    this.pos.x += (this.vel.x + this.kb.x) * dt; this.pos.z += (this.vel.z + this.kb.z) * dt; this.pos.y += this.vel.y * dt;
    this.kb.multiplyScalar(Math.pow(0.1, dt));
    for (const c of colliders) { // push out of walls and pillars
      if (this.pos.y < c.max.y - 0.25 && this.pos.y + 1.5 > c.min.y) {
        const l = c.min.x - 0.3, r = c.max.x + 0.3, f = c.min.z - 0.3, bk = c.max.z + 0.3;
        if (this.pos.x > l && this.pos.x < r && this.pos.z > f && this.pos.z < bk) {
          const ox = Math.min(this.pos.x - l, r - this.pos.x), oz = Math.min(this.pos.z - f, bk - this.pos.z);
          if (ox < oz) this.pos.x += (this.pos.x - l < r - this.pos.x) ? -ox : ox;
          else this.pos.z += (this.pos.z - f < bk - this.pos.z) ? -oz : oz;
        }
      }
    }
    const rr = Math.hypot(this.pos.x, this.pos.z);
    if (rr > ARENA - 1) { this.pos.x *= (ARENA - 1) / rr; this.pos.z *= (ARENA - 1) / rr; }
    const gh = supportHeight(this.pos.x, this.pos.z, this.pos.y);
    let grounded = false;
    if (this.pos.y <= gh) { this.pos.y = gh; if (this.vel.y < 0) this.vel.y = 0; grounded = true; if (Math.random() < dt * 0.35) this.vel.y = 6.5; }
    // talking + yelling
    this.talkT -= dt;
    if (this.talkT <= 0) { this.talk = rnd(0.8, 2.2); this.talkT = rnd(3, 8) + this.talk; }
    const speak = this.talk > 0 ? 0.5 + 0.5 * Math.abs(Math.sin(this.t * 14)) : 0;
    this.talk -= dt;
    // shooting
    this.fire -= dt;
    if (this.fire <= 0 && d < 40) { this.shoot(); this.fire = rnd(1.4, 3.2); }
    if (this.burst > 0) { this.burstT -= dt; if (this.burstT <= 0) { this.burst--; this.burstT = 0.1; this.fireBullet(); } }
    // pose
    this.yaw = Math.atan2(dx, dz);
    const run = Math.hypot(this.vel.x, this.vel.z) / 4;
    const swing = grounded ? Math.sin(this.t * 10) * 0.7 * run : 0.5;
    m.setTransform(this.pos, this.yaw, 0, 1, 0, swing);
    const hL = m.group.localToWorld(new V3(0.32, 0.6 + Math.sin(this.t * 10) * 0.08 * run, 0.1 + Math.cos(this.t * 10) * 0.25 * run));
    const hR = m.group.localToWorld(new V3(-0.25, 1.0, 0.42));
    m.setLimbs(hL, hR);
    botTarget.set(playerHead.x, playerHead.y - 0.1, playerHead.z);
    this.pivot.lookAt(botTarget);
    m.setFace(speak, Math.min(1, this.yell * 2), 0.6, this.blood);
  }
  muzzle() { const o = new V3(); this.pivot.getWorldPosition(o); return o; }
  fireBullet() {
    const o = this.muzzle();
    const t = botTarget.clone().add(new V3(rnd(-0.5, 0.5), rnd(-0.4, 0.4), rnd(-0.5, 0.5)));
    const dir = t.sub(o).normalize();
    o.addScaledVector(dir, 0.3);
    spawnBullet(o, dir, BOT_DEFS[this.kind], 'bot');
    sfx(this.kind === 2 ? 'rocket' : 'shot', distVol(o) * 0.7);
    this.flashT = 0.05; this.flash.visible = true;
  }
  shoot() {
    this.yell = 1;
    if (Math.random() < 0.2) {
      const o = this.muzzle(), t = botTarget.clone(), dist = o.distanceTo(t);
      const v = t.sub(o).normalize().multiplyScalar(Math.min(22, 8 + dist * 0.55)); v.y += 3 + dist * 0.12;
      spawnProp('grenade', o, v, 'bot', null, true);
      return;
    }
    if (this.kind === 1) { this.burst = 4; this.burstT = 0; } else this.fireBullet();
  }
}
// No bots: real players only.
function applyBotCount() {
  const n = online ? 0 : (mode === 'combat' ? 8 : 6);
  bots.forEach((b, i) => { b.off = i >= n; b.m.root.visible = !b.off; });
}
function damageBot(b, dmg, pos, dir) {
  if (b.dead) return;
  b.hp -= dmg;
  b.blood = Math.min(1, b.blood + dmg / 80);
  b.yell = 1.2;
  bloodBurst(pos, dir, Math.floor(6 + dmg / 4));
  sfx('hit', distVol(pos));
  if (b.hp <= 0) {
    b.dead = true; b.deadT = 0; b.yaw = b.yaw || 0;
    player.kills++;
    matchKill(profile.code, null);
    note('KILL! ' + player.kills);
    bloodBurst(new V3(b.pos.x, b.pos.y + 1, b.pos.z), new V3(0, 1, 0), 40);
    for (let i = 0; i < 6; i++) splat(bloodPool, b.pos.x + rnd(-0.6, 0.6), b.pos.z + rnd(-0.6, 0.6), rnd(0.2, 0.5));
  }
}

/* ================= player damage ================= */
function respawnPlayer(died = false) {
  player.hp = 100; player.vel.set(0, 0, 0); player.hurt = 0; player.inv = 2;
  if (online) rig.position.set(rnd(-14, 14), 0, rnd(-14, 14)); else rig.position.set(0, 0, 0);
  if (died && mode === 'combat') { // combat: you lose your guns when you die, you get a fresh pistol
    resetAmmo();
    setItem(hands[0], ITEMS.length);
    setItem(hands[1], 0);
  }
}
// Safe zone around the Monkey Net computer: nobody can hurt you in here.
const SAFE = { x: -3.5, z: -1, r: 3.2 };
const inSafeZone = (p) => Math.hypot(p.x - SAFE.x, p.z - SAFE.z) < SAFE.r && p.y < 4;
function hurtPlayer(d, by = null) {
  if (d <= 0 || player.inv > 0 || inSafeZone(playerHead)) return;
  player.hp -= d;
  player.hurt = Math.min(1, player.hurt + d / 35);
  if (by) player.lastBy = by;
  sfx('hit');
  hapticAll(0.8, 80);
  if (player.hp <= 0) {
    player.deaths++;
    note('YOU DIED');
    bloodBurst(playerHead, new V3(0, 1, 0), 40);
    const killer = online ? (player.lastBy || null) : 'BOTS';
    if (online) net.sendEv({ k: 'd', by: killer || '' });
    matchKill(killer, profile.code);
    player.lastBy = null;
    respawnPlayer(true);
  }
}

/* ================= hands, input, locomotion ================= */
const hands = [0, 1].map((side) => ({
  side, ctrl: null, src: null, desk: null, root: new THREE.Group(),
  idx: ITEMS.length, gun: -1, gunMesh: null, held: null, hold: 0, holdFired: false, cool: 0,
  trigPrev: false, gripPrev: false, wp: new V3(), wq: new THREE.Quaternion(), lastWp: new V3(), vel: new V3(),
  prevLocal: new V3(), local: new V3(), prevTouch: false, pz: 1, recoil: 0, mag: 0, reloadT: 0, aPrev: false,
}));
hands.forEach((h) => {
  h.glow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: 0x40ffe0, transparent: true, opacity: 0.6 }));
  h.glow.visible = false;
  h.root.add(h.glow);
});
const fwd = (h) => new V3(0, 0, -1).applyQuaternion(h.wq);
// Gorilla-style long arms: the virtual hand reaches ARM_REACH times as far from the shoulder as your real hand,
// so you can touch the ground without crouching. Guns and grabbing follow the long hand too.
const ARM_REACH = 1.9;
const _cw = new V3(), _sh = new V3();
function extendHand(h) {
  h.ctrl.getWorldPosition(_cw);
  if (h.desk || !h.src) { h.wp.copy(_cw); h.local.copy(h.ctrl.position); return; }
  camera.getWorldPosition(_sh); _sh.y -= 0.22;
  h.wp.copy(_cw).sub(_sh).multiplyScalar(ARM_REACH).add(_sh);
  h.local.copy(rig.worldToLocal(h.wp.clone()));
  h.root.position.copy(h.ctrl.worldToLocal(h.wp.clone()));
}
function bindHand(i, ctrl, src) {
  const h = hands[i];
  if (h.ctrl && h.root.parent === h.ctrl) h.ctrl.remove(h.root);
  h.ctrl = ctrl; h.src = src;
  if (ctrl) ctrl.add(h.root);
}
for (let k = 0; k < 2; k++) {
  const c = renderer.xr.getController(k);
  rig.add(c);
  c.addEventListener('connected', (e) => { const side = e.data.handedness === 'left' ? 0 : 1; hands[side].desk = null; bindHand(side, c, e.data); });
  c.addEventListener('disconnected', () => { for (const h of hands) if (h.ctrl === c) bindHand(h.side, null, null); });
}
const desk = { on: false, yaw: 0, pitch: 0, keys: {}, trig: false, locked: false };
const deskCtrl = new THREE.Object3D();
deskCtrl.position.set(0.28, -0.22, -0.45);
camera.add(deskCtrl);
function bindDesk() { hands[1].desk = desk; bindHand(1, deskCtrl, null); }
bindDesk();

function haptic(h, i = 0.5, ms = 40) { try { const a = h.src && h.src.gamepad && h.src.gamepad.hapticActuators; if (a && a[0]) a[0].pulse(i, ms); } catch (e) {} }
function hapticAll(i, ms) { hands.forEach((h) => haptic(h, i, ms)); }

function setItem(h, idx, mag = null) {
  if (h.gunMesh) { h.root.remove(h.gunMesh); h.gunMesh = null; }
  if (h.held) release(h, true);
  h.idx = idx; h.gun = -1;
  const it = ITEMS[idx];
  if (!it) { note('Hands free'); return; }
  if (it.kind === 'gun') {
    h.gun = idx;
    h.reloadT = 0;
    h.mag = mag == null ? it.mag : mag;
    if (mag == null) player.reserve[idx] = Math.max(player.reserve[idx] || 0, it.res);
    const gm = makeGunMesh(it); gm.position.set(0, -0.02, 0.03);
    h.root.add(gm); h.gunMesh = gm;
  } else {
    const p = spawnProp(it.prop, h.wp.clone(), new V3(), 'player');
    p.held = h; h.held = p;
  }
  note(it.name);
  for (let i = 0; i < 24; i++) { const r = randDir(); emit(h.wp.x, h.wp.y, h.wp.z, r.x * 1.5, r.y * 1.5, r.z * 1.5, 0.5, 0.03, 0.005, 0x40ffe0, 0x0040ff, 0, 1.5); }
  sfx('spawn'); haptic(h, 0.6, 60);
}
function tryGrab(h) {
  const reach = h.desk ? 1.4 : 0.32;
  if (grabWorld(h, reach)) return;
  if (h.gun >= 0) return;
  let best = null, bd = 1e9;
  for (const p of props) {
    if (p.dead) continue;
    const d = p.pos.distanceTo(h.wp);
    if (d < p.r + reach && d < bd) { best = p; bd = d; }
  }
  if (!best) return;
  if (best.held) best.held.held = null;
  best.held = h; h.held = best;
  haptic(h, 0.4, 30);
}
function release(h, silent = false) {
  const p = h.held;
  if (!p) return;
  p.held = null; h.held = null;
  if (silent) { p.vel.set(0, 0, 0); return; }
  if (h.desk) p.vel.copy(fwd(h)).multiplyScalar(13).add(player.vel);
  else p.vel.copy(h.vel).multiplyScalar(1.25);
  if (p.vel.length() > 26) p.vel.setLength(26);
  if (p.def.fuse && p.fuse <= 0) p.fuse = p.def.fuse;
  if (online && p.def.sync) net.sendEv({ k: 't', y: p.type, o: [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z)], v: [r2(p.vel.x), r2(p.vel.y), r2(p.vel.z)] });
}
function fire(h, def, idx) {
  h.mag--;
  const d = fwd(h), o = h.wp.clone().addScaledVector(d, def.muzzle);
  const n = def.pellets || 1;
  for (let i = 0; i < n; i++) {
    const dd = d.clone();
    if (def.spread) { dd.x += rnd(-1, 1) * def.spread; dd.y += rnd(-1, 1) * def.spread; dd.z += rnd(-1, 1) * def.spread; dd.normalize(); }
    spawnBullet(o, dd, def, 'player');
  }
  if (online) net.sendEv({ k: 'f', i: idx, o: [r2(o.x), r2(o.y), r2(o.z)], d: [r2(d.x), r2(d.y), r2(d.z)] });
  sfx(def.pellets ? 'shotgun' : (def.rocket || def.nuke || def.grenadeShell) ? 'rocket' : 'shot');
  h.recoil = def.explode ? 0.09 : 0.04;
  if (h.gunMesh) { h.gunMesh.userData.flash.visible = true; setTimeout(() => { if (h.gunMesh) h.gunMesh.userData.flash.visible = false; }, 50); }
  haptic(h, def.explode ? 1 : 0.5, def.explode ? 120 : 40);
}
function startReload(h) {
  const def = ITEMS[h.gun];
  if (!def || h.reloadT > 0 || h.mag >= def.mag || (player.reserve[h.gun] || 0) <= 0) return;
  h.reloadT = def.reload; sfx('click'); haptic(h, 0.3, 30);
}
function finishReload(h) {
  const def = ITEMS[h.gun];
  if (!def) return;
  const take = Math.min(def.mag - h.mag, player.reserve[h.gun] || 0);
  h.mag += take; player.reserve[h.gun] -= take;
  sfx('click'); haptic(h, 0.5, 40);
}
function readInput(h) {
  const r = { trig: false, grip: false, stick: false, b: false, a: false };
  const gp = h.src && h.src.gamepad;
  if (gp) { const b = gp.buttons; r.trig = !!(b[0] && b[0].pressed); r.grip = !!(b[1] && b[1].pressed); r.stick = !!(b[3] && b[3].pressed); r.b = !!(b[5] && b[5].pressed); r.a = !!(b[4] && b[4].pressed); }
  else if (h.desk) { r.trig = desk.trig && desk.locked; r.grip = !!desk.keys.KeyF; r.b = !!desk.keys.KeyB; r.stick = !!desk.keys.KeyV; r.a = !!desk.keys.KeyR; }
  return r;
}
let manualYell = 0;
function updateHands(dt) {
  for (const h of hands) {
    if (!h.ctrl) continue;
    extendHand(h); h.ctrl.getWorldQuaternion(h.wq);
    const raw = h.wp.clone().sub(h.lastWp).divideScalar(Math.max(dt, 1e-3));
    h.vel.lerp(raw, 0.5);
    const inp = readInput(h);
    if (inp.stick) manualYell = 1;
    if (inp.b) {
      h.hold += dt;
      h.glow.visible = true; h.glow.scale.setScalar(0.6 + (h.hold / 0.45) * 1.2);
      if (h.hold >= 0.45 && !h.holdFired) { h.holdFired = true; setItem(h, (h.idx + 1) % (ITEMS.length + 1)); }
    } else { h.hold = 0; h.holdFired = false; h.glow.visible = false; }
    if (inp.grip && !h.gripPrev) tryGrab(h);
    if (!inp.grip && h.gripPrev) release(h);
    const def = h.gun >= 0 ? ITEMS[h.gun] : null;
    h.cool -= dt;
    if (def) {
      if (inp.a && !h.aPrev) startReload(h);
      if (h.reloadT > 0) { h.reloadT -= dt; if (h.reloadT <= 0) finishReload(h); }
      else if (inp.trig && (def.auto || !h.trigPrev) && h.cool <= 0) {
        if (h.mag > 0) { fire(h, def, h.gun); h.cool = def.rate; if (h.mag <= 0) startReload(h); }
        else { if (!h.trigPrev) { sfx('click'); note((player.reserve[h.gun] || 0) > 0 ? 'Reloading' : 'Out of ammo - find an ammo box'); } startReload(h); h.cool = 0.3; }
      }
    }
    h.aPrev = inp.a;
    h.trigPrev = inp.trig; h.gripPrev = inp.grip;
    h.recoil = Math.max(0, h.recoil - dt * 0.5);
    if (h.gunMesh) {
      h.gunMesh.position.z = 0.03 + h.recoil;
      let tilt = 0;
      if (def && h.reloadT > 0) { const e = def.reload - h.reloadT; tilt = -0.9 * Math.min(1, e / 0.25, h.reloadT / 0.25); }
      h.gunMesh.rotation.x = tilt;
    }
  }
}
function refreshHands() {
  rig.updateMatrixWorld(true);
  for (const h of hands) if (h.ctrl) { extendHand(h); h.ctrl.getWorldQuaternion(h.wq); h.lastWp.copy(h.wp); }
}
const player_ = { grounded: false };
// Thumbstick: left stick walks, right stick snap-turns. Hand pushing still works on top of it.
const stickOf = (h) => { const a = h.src && h.src.gamepad && h.src.gamepad.axes; if (!a) return [0, 0]; return a.length >= 4 ? [a[2], a[3]] : [a[0] || 0, a[1] || 0]; };
let snapReady = true;
function snapTurn(angle) {
  camera.getWorldPosition(_sh);
  const before = _sh.clone();
  rig.rotation.y += angle;
  rig.updateMatrixWorld(true);
  camera.getWorldPosition(_sh);
  rig.position.add(before.sub(_sh));
  rig.updateMatrixWorld(true);
}
function updateXRMove(dt) {
  const [rx] = stickOf(hands[1]);
  if (Math.abs(rx) > 0.7) { if (snapReady) { snapTurn(rx > 0 ? -Math.PI / 6 : Math.PI / 6); snapReady = false; } } else if (Math.abs(rx) < 0.35) snapReady = true;
  let n = 0;
  const push = new V3();
  for (const h of hands) {
    if (!h.ctrl || !h.src) { h.prevTouch = false; continue; }
    const t = isTouching(h.wp);
    if (t && h.prevTouch) { push.x += h.prevLocal.x - h.local.x; push.y += h.prevLocal.y - h.local.y; push.z += h.prevLocal.z - h.local.z; n++; }
    h.prevTouch = t;
    h.prevLocal.copy(h.local);
  }
  if (n > 0) {
    push.divideScalar(n);
    if (push.length() > 1) push.setLength(1);
    push.applyQuaternion(rig.quaternion);
    if (rig.position.y < 0.5 && inWater(playerHead.x, playerHead.z)) push.multiplyScalar(0.55);
    rig.position.add(push);
    const v = push.clone().divideScalar(Math.max(dt, 1e-3)).multiplyScalar(1.25);
    player.vel.lerp(v, 0.6);
    if (player.vel.length() > 14) player.vel.setLength(14);
  } else {
    const [lx, ly] = stickOf(hands[0]);
    const shNow = supportHeight(playerHead.x, playerHead.z, rig.position.y);
    if (Math.hypot(lx, ly) > 0.15 && rig.position.y <= shNow + 0.06) {
      const d = new V3(); camera.getWorldDirection(d); d.y = 0;
      if (d.lengthSq() > 1e-4) {
        d.normalize();
        const right = new V3(-d.z, 0, d.x);
        const sp = (rig.position.y < 0.5 && inWater(playerHead.x, playerHead.z)) ? 1.6 : 3.2;
        rig.position.addScaledVector(d, -ly * sp * dt).addScaledVector(right, lx * sp * dt);
      }
    }
    player.vel.y -= 16 * dt;
    rig.position.addScaledVector(player.vel, dt);
    const sh = supportHeight(playerHead.x, playerHead.z, rig.position.y);
    if (rig.position.y < sh) {
      rig.position.y = sh;
      if (player.vel.y < 0) player.vel.y = 0;
      const f = Math.pow(0.02, dt); player.vel.x *= f; player.vel.z *= f;
    }
  }
  clampArena();
}
function clampArena() {
  const r = Math.hypot(rig.position.x, rig.position.z);
  if (r > ARENA - 1.5) { rig.position.x *= (ARENA - 1.5) / r; rig.position.z *= (ARENA - 1.5) / r; }
}
function updateDesk(dt) {
  const k = desk.keys;
  camera.rotation.order = 'YXZ';
  camera.rotation.set(desk.pitch, desk.yaw, 0);
  let sp = k.ShiftLeft ? 9 : 6;
  if (rig.position.y < 0.5 && inWater(rig.position.x, rig.position.z)) sp *= 0.5;
  const fx = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0), rx = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
  const f = new V3(-Math.sin(desk.yaw), 0, -Math.cos(desk.yaw)), r = new V3(Math.cos(desk.yaw), 0, -Math.sin(desk.yaw));
  const mv = f.multiplyScalar(fx).addScaledVector(r, rx);
  if (mv.lengthSq() > 0) mv.normalize().multiplyScalar(sp);
  player.vel.x = lerp(player.vel.x, mv.x, Math.min(1, dt * 10));
  player.vel.z = lerp(player.vel.z, mv.z, Math.min(1, dt * 10));
  player.vel.y -= 16 * dt;
  rig.position.addScaledVector(player.vel, dt);
  const sh = supportHeight(rig.position.x, rig.position.z, rig.position.y);
  if (rig.position.y <= sh) { rig.position.y = sh; if (player.vel.y < 0) player.vel.y = 0; if (k.Space) player.vel.y = 7.5; }
  clampArena();
}

/* ================= microphone & voice ================= */
async function startMic() {
  if (micStream) return true;
  try {
    const ac = getAC();
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } });
    micStream = s;
    const src = ac.createMediaStreamSource(s);
    const an = ac.createAnalyser(); an.fftSize = 512;
    src.connect(an);
    mic.an = an; mic.buf = new Float32Array(an.fftSize); mic.ok = true;
    net.setLocalStream(s);
    setStatus('Microphone is on. Your monkey will move its mouth when you talk and pop its eyes when you yell.');
    return true;
  } catch (e) {
    setStatus('Microphone unavailable: ' + (e && e.message ? e.message : e));
    return false;
  }
}
const micOn = () => !!(micStream && micStream.getAudioTracks()[0] && micStream.getAudioTracks()[0].enabled);
function updateMic(dt) {
  let st = 0, yt = 0;
  if (mic.ok && micOn()) {
    mic.an.getFloatTimeDomainData(mic.buf);
    let s = 0;
    for (let i = 0; i < mic.buf.length; i++) s += mic.buf[i] * mic.buf[i];
    const rms = Math.sqrt(s / mic.buf.length);
    st = clamp((rms - 0.012) / 0.08, 0, 1);
    yt = rms > 0.18 ? 1 : 0;
  }
  if (manualYell > 0) { yt = 1; st = 1; manualYell -= dt * 4; }
  voice.speak = lerp(voice.speak, st, Math.min(1, dt * 20));
  voice.yell = yt > voice.yell ? yt : Math.max(0, voice.yell - dt * 2.5);
}
const voices = new Map();
function attachVoice(id, stream) {
  detachVoice(id);
  const ac = getAC();
  const a = new Audio(); a.srcObject = stream; a.muted = true; // keeps the stream flowing in Chromium
  a.play && a.play().catch(() => {});
  const src = ac.createMediaStreamSource(stream);
  const pan = ac.createPanner();
  pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 1.5; pan.rolloffFactor = 1.1; pan.maxDistance = 80;
  const gain = ac.createGain(); gain.gain.value = 1.7;
  src.connect(pan); pan.connect(gain); gain.connect(ac.destination);
  voices.set(id, { a, src, pan, gain });
}
function detachVoice(id) {
  const v = voices.get(id);
  if (!v) return;
  try { v.src.disconnect(); v.pan.disconnect(); v.gain.disconnect(); v.a.srcObject = null; } catch (e) {}
  voices.delete(id);
}
function setPos(node, p) { if (node.positionX) { node.positionX.value = p.x; node.positionY.value = p.y; node.positionZ.value = p.z; } else if (node.setPosition) node.setPosition(p.x, p.y, p.z); }
function updateVoices() {
  if (!actx || !voices.size) return;
  const L = actx.listener, d = new V3(); camera.getWorldDirection(d);
  setPos(L, playerHead);
  if (L.forwardX) { L.forwardX.value = d.x; L.forwardY.value = d.y; L.forwardZ.value = d.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
  else if (L.setOrientation) L.setOrientation(d.x, d.y, d.z, 0, 1, 0);
  for (const [id, v] of voices) { const r = remotes.get(id); if (r && r.init) setPos(v.pan, r.head); }
}

/* ================= online: remotes, net, terminal ================= */
const remotes = new Map();
const presence = new Map();
let serverIdx = 0;
function makeTag(name) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 72;
  const x = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sp.scale.set(0.5, 0.14, 1); sp.renderOrder = 5;
  let last = -1;
  const set = (hp) => {
    hp = Math.round(hp); if (hp === last) return; last = hp;
    x.clearRect(0, 0, 256, 72);
    x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.lineJoin = 'round';
    x.lineWidth = 6; x.strokeStyle = 'rgba(20,30,15,.9)'; x.strokeText(name, 128, 34);
    x.fillStyle = '#fff'; x.fillText(name, 128, 34);
    x.fillStyle = '#400'; x.fillRect(20, 46, 216, 14); x.fillStyle = '#e33'; x.fillRect(20, 46, 216 * clamp(hp / 100, 0, 1), 14);
    tex.needsUpdate = true;
  };
  set(100);
  return { sp, set };
}
function furFromId(id) {
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return new THREE.Color().setHSL(0.03 + (h % 100) / 100 * 0.1, 0.5, 0.22 + (h % 7) * 0.03).getHex();
}
function addRemote(id, name) {
  if (remotes.has(id)) return;
  const m = makeMonkey(furFromId(id));
  m.root.visible = false; scene.add(m.root);
  const tag = makeTag(name); scene.add(tag.sp);
  const pv = [0, 1].map((k) => { const g = new THREE.Group(); m.hands[k].add(g); return g; });
  remotes.set(id, { id, name, m, tag, pv, curG: [-2, -2], head: new V3(), tHead: new V3(), fy: 0, yaw: 0, tYaw: 0, pitch: 0, hl: null, hr: null, tHl: new V3(), tHr: new V3(), hasHl: false, hasHr: false, al: new V3(0, 0, -1), ar: new V3(0, 0, -1), speak: 0, sp: 0, yell: 0, yl: 0, hp: 100, g: [-1, -1], init: false, lastPos: new V3(), swing: 0 });
  term.dirty = true;
}
function removeRemote(id) {
  const r = remotes.get(id);
  if (r) { scene.remove(r.m.root); scene.remove(r.tag.sp); remotes.delete(id); }
  detachVoice(id);
  term.dirty = true;
}
function clearRemotes() { for (const id of [...remotes.keys()]) removeRemote(id); for (const id of [...voices.keys()]) detachVoice(id); }
function applyRemoteState(id, m) {
  const r = remotes.get(id);
  if (!r || !m.p) return;
  r.tHead.fromArray(m.p); r.fy = m.fy || 0; r.tYaw = m.yw || 0; r.pitch = m.pt || 0;
  r.hasHl = !!m.hl; if (m.hl) r.tHl.fromArray(m.hl);
  r.hasHr = !!m.hr; if (m.hr) r.tHr.fromArray(m.hr);
  if (m.al) r.al.fromArray(m.al);
  if (m.ar) r.ar.fromArray(m.ar);
  if (m.c != null && m.c !== r.fur) { r.fur = m.c; r.m.setFur(m.c); }
  r.speak = m.sp || 0; r.yell = m.yl || 0; r.hp = m.hp == null ? 100 : m.hp; r.g = m.g || [-1, -1];
  if (!r.init) { r.head.copy(r.tHead); r.yaw = r.tYaw; r.init = true; }
}
function applyRemoteEv(id, m) {
  const r = remotes.get(id);
  if (!r) return;
  if (m.k === 'f' && ITEMS[m.i] && ITEMS[m.i].kind === 'gun') {
    const def = ITEMS[m.i], o = new V3().fromArray(m.o), d = new V3().fromArray(m.d);
    for (let i = 0; i < (def.pellets || 1); i++) {
      const dd = d.clone();
      if (def.spread) { dd.x += rnd(-1, 1) * def.spread; dd.y += rnd(-1, 1) * def.spread; dd.z += rnd(-1, 1) * def.spread; dd.normalize(); }
      spawnBullet(o, dd, def, 'remote', id);
    }
    sfx(def.pellets ? 'shotgun' : (def.rocket || def.nuke || def.grenadeShell) ? 'rocket' : 'shot', distVol(o) * 0.8);
  } else if (m.k === 't' && PROPS[m.y]) {
    spawnProp(m.y, new V3().fromArray(m.o), new V3().fromArray(m.v), 'remote', id, true);
  } else if (m.k === 'd') {
    if (m.by === profile.code) { player.kills++; note('You got ' + r.name + '! Kills: ' + player.kills); }
    matchKill(m.by || null, id);
  }
}
function updateRemotes(dt) {
  const k = Math.min(1, dt * 14);
  for (const r of remotes.values()) {
    if (!r.init) continue;
    r.m.root.visible = true;
    r.head.lerp(r.tHead, k); r.yaw = lerpAngle(r.yaw, r.tYaw, k);
    r.hl = r.hasHl ? (r.hl || r.tHl.clone()).lerp(r.tHl, k) : null;
    r.hr = r.hasHr ? (r.hr || r.tHr.clone()).lerp(r.tHr, k) : null;
    r.sp = lerp(r.sp, r.speak, k); r.yl = lerp(r.yl, r.yell, k);
    const s = clamp((r.head.y - r.fy) / 1.28, 0.55, 1.4);
    const base = new V3(r.head.x - Math.sin(r.yaw) * 0.1, r.head.y - 1.28 * s, r.head.z - Math.cos(r.yaw) * 0.1);
    const spd = r.lastPos.distanceTo(r.head) / Math.max(dt, 1e-3); r.lastPos.copy(r.head);
    r.swing = Math.sin(performance.now() * 0.012) * clamp(spd * 0.15, 0, 0.7);
    r.m.setTransform(base, r.yaw, r.pitch, s, 0, r.swing);
    r.m.setLimbs(r.hl, r.hr);
    r.m.setFace(r.sp, r.yl, 0.6, 1 - r.hp / 100);
    for (let h = 0; h < 2; h++) {
      if (r.g[h] !== r.curG[h]) {
        r.curG[h] = r.g[h];
        while (r.pv[h].children.length) r.pv[h].remove(r.pv[h].children[0]);
        const def = ITEMS[r.g[h]];
        if (def && def.kind === 'gun') { const gm = makeGunMesh(def); gm.rotation.y = Math.PI; r.pv[h].add(gm); }
      }
      if (r.pv[h].children.length) {
        const hp = r.m.hands[h].position, a = h ? r.ar : r.al;
        r.pv[h].lookAt(hp.x + a.x, hp.y + a.y, hp.z + a.z);
      }
    }
    r.tag.sp.position.set(base.x + Math.sin(r.yaw) * 0.24 * s, base.y + 0.9 * s, base.z + Math.cos(r.yaw) * 0.24 * s); // on the chest
    r.tag.set(r.hp);
  }
}
let netT = 0, myYaw = 0, myPitch = 0;
function sendNetState(dt) {
  if (!online) return;
  netT -= dt;
  if (netT > 0) return;
  netT = 1 / 15;
  const aim = (h) => { const f = fwd(h); return [r2(f.x), r2(f.y), r2(f.z)]; };
  const arr = (v) => [r2(v.x), r2(v.y), r2(v.z)];
  net.sendState({
    c: profile.fur, p: arr(playerHead), fy: r2(rig.position.y), yw: r2(myYaw), pt: r2(myPitch),
    hl: hands[0].ctrl ? arr(hands[0].wp) : 0, hr: hands[1].ctrl ? arr(hands[1].wp) : 0,
    al: aim(hands[0]), ar: aim(hands[1]),
    sp: r2(voice.speak), yl: r2(voice.yell), hp: Math.max(0, Math.round(player.hp)), g: [hands[0].gun, hands[1].gun],
  });
}

const net = new Net({
  identity: () => ({ id: profile.code, name: profile.name }),
  onStatus: () => { term.dirty = true; },
  onOpen: () => pollFriends(),
  onJoined: (room, peers, map, rmode) => {
    online = true; clearRemotes();
    if (map && map !== curMapId) loadMap(map);
    setMode(rmode || 'free');
    peers.forEach((p) => addRemote(p.id, p.name));
    applyBotCount();
    respawnPlayer();
    term.setMsg('Joined room ' + room + '. Share this code with friends!');
    note('Room ' + room);
  },
  onLeft: () => {
    online = false; clearRemotes();
    applyBotCount();
    bots.forEach((b) => b.respawn());
    match.scores.clear(); match.over = false;
    respawnPlayer();
    term.dirty = true;
  },
  onPeerJoin: (p) => { addRemote(p.id, p.name); note(p.name + ' joined'); },
  onPeerLeave: (id) => { const r = remotes.get(id); note((r ? r.name : 'A monkey') + ' left'); removeRemote(id); },
  onState: applyRemoteState,
  onEv: applyRemoteEv,
  onPresence: (list) => {
    presence.clear();
    for (const e of list) {
      presence.set(e.code, e);
      const f = profile.friends.find((x) => x.code === e.code);
      if (f && e.name && f.name !== e.name) { f.name = e.name; saveProfile(profile); }
    }
    term.dirty = true;
  },
  onError: (t) => term.setMsg(t),
  onTrack: attachVoice,
  onTrackEnd: detachVoice,
});
function pollFriends() { if (net.status === 'online' && profile.friends.length) net.queryFriends(profile.friends.map((f) => f.code)); }
setInterval(pollFriends, 6000);

const MODES = [
  { id: 'free', name: 'FREE PLAY', desc: 'Explore, loot and mess around. No score limit.' },
  { id: 'combat', name: 'COMBAT', desc: 'Deathmatch. First to 15 kills wins. You drop your guns when you die and get a fresh pistol.' },
];
const MAPS = [
  { id: 'jungle', name: 'Jungle Valley', desc: 'Dense forest with two rivers, wooden bridges, houses to loot, loot boxes and guns lying everywhere.', radius: 75, sky: 0x8fd0e8, fog: [30, 105], seed: 11, build: () => buildJungle() },
  { id: 'arena', name: 'Monkey Arena', desc: 'Open grass arena with stone ruins to climb and fight on. A few loot boxes and guns.', radius: 50, sky: 0x7cc4ea, fog: [35, 115], seed: 22, build: () => buildArena() },
  { id: 'town', name: 'Boom Town', desc: 'Streets, houses, parked cars and barricades. Good for close combat and explosions.', radius: 58, sky: 0xb9c6d2, fog: [30, 100], seed: 33, build: () => buildTown() },
];

const term = createTerminal(THREE, {
  state: () => ({
    status: net.status, room: net.room, server: SERVERS[serverIdx].name, me: profile,
    peers: [...remotes.values()].map((r) => ({ id: r.id, name: r.name })),
    friends: profile.friends.map((f) => { const p = presence.get(f.code); return { code: f.code, name: (p && p.name) || f.name, online: !!(p && !p.off), room: (p && p.room) || null }; }),
    micOn: micOn(), micAvail: !!micStream,
    maps: MAPS.map((m) => ({ id: m.id, name: m.name, desc: m.desc })), modes: MODES, mapId: curMapId, modeId: mode,
  }),
  join: (r) => { net.join(r); term.setMsg('Joining ' + r + '...'); },
  host: () => { net.host(curMapId, mode); term.setMsg('Creating a room...'); },
  leave: () => { if (net.room) { net.leave(); term.setMsg('Left the room. Back to solo mode.'); } else term.setMsg('You are already in solo mode.'); },
  addFriend: (code) => {
    code = String(code).toUpperCase();
    if (code === profile.code) return term.setMsg('That is your own friend code.');
    if (profile.friends.some((f) => f.code === code)) return term.setMsg('Already on your friends list.');
    const peer = remotes.get(code);
    profile.friends.push({ code, name: peer ? peer.name : '?' });
    saveProfile(profile); pollFriends(); term.setMsg('Friend added.');
  },
  removeFriend: (code) => { profile.friends = profile.friends.filter((f) => f.code !== code); saveProfile(profile); term.setMsg('Friend removed.'); },
  joinFriend: (code) => { const p = presence.get(code); if (p && p.room) { net.join(p.room); term.setMsg('Joining ' + p.room + '...'); } },
  toggleMic: () => {
    if (!micStream) return term.setMsg('Enable the microphone on the start screen before entering VR.');
    const t = micStream.getAudioTracks()[0]; t.enabled = !t.enabled;
    term.setMsg(t.enabled ? 'Mic on.' : 'Mic muted.');
  },
  newName: () => { profile.name = randName(); saveProfile(profile); net.rename(); term.setMsg('You are now ' + profile.name + '.'); },
  cycleServer: () => {
    if (SERVERS.length < 2) return term.setMsg('Only one server is set up. Add more in config.js.');
    serverIdx = (serverIdx + 1) % SERVERS.length;
    net.disconnect(); net.connect(SERVERS[serverIdx].url);
    term.setMsg('Switching to ' + SERVERS[serverIdx].name + '...');
  },
  setHue: (v) => { profile.hue = clamp(v, 0, 1); applyFur(hslHex(profile.hue, profile.lit)); },
  setLit: (v) => { profile.lit = lerp(0.06, 0.88, clamp(v, 0, 1)); applyFur(hslHex(profile.hue, profile.lit)); },
  setFur: (c) => applyFur(c),
  randomFur: () => { profile.hue = Math.random(); profile.lit = rnd(0.15, 0.7); applyFur(hslHex(profile.hue, profile.lit)); },
  setMap: (id) => { if (net.room) return term.setMsg('Leave the room to change the map.'); loadMap(id); term.setMsg('Loaded ' + MAPS.find((m) => m.id === id).name); },
  setMode: (id) => { if (net.room) return term.setMsg('Leave the room to change the mode.'); setMode(id); term.setMsg('Mode: ' + MODES.find((m) => m.id === id).name); },
});
function applyFur(c) {
  profile.fur = c; saveProfile(profile);
  me.setFur(c); twin.setFur(c);
  term.dirty = true;
}
term.group.position.set(-3.5, 0, -1);
term.group.rotation.y = Math.PI / 2;
scene.add(term.group);
{ // glowing green safe zone marking on the floor
  const disc = new THREE.Mesh(new THREE.CircleGeometry(SAFE.r, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2cff6a, transparent: true, opacity: 0.13, depthWrite: false }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(SAFE.r - 0.12, SAFE.r, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4dff82, transparent: true, opacity: 0.85, depthWrite: false }));
  disc.position.set(SAFE.x, 0.025, SAFE.z); ring.position.set(SAFE.x, 0.03, SAFE.z);
  scene.add(disc, ring);
  const lab = makeLabel('SAFE ZONE', 'no damage inside the green circle', 2.2);
  lab.position.set(SAFE.x, 3.3, SAFE.z); lab.rotation.y = Math.PI / 2; scene.add(lab);
}
let wasSafe = false;
function updateSafeZone() {
  const s = inSafeZone(playerHead);
  if (s !== wasSafe) { wasSafe = s; note(s ? 'Safe zone: nobody can hurt you here' : 'Leaving the safe zone'); }
}
colliders.push({ min: new V3(-3.75, 0, -1.9), max: new V3(-3.25, 0.95, -0.1) });
{
  const s = makeLabel('MONKEY NET', 'room codes - friends - voice chat', 2.2);
  s.position.set(-3.55, 2.55, -1); s.rotation.y = Math.PI / 2; scene.add(s);
}
// gun spawner pad
const spinner = new THREE.Group();
{
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.08, 24), new THREE.MeshBasicMaterial({ color: 0x20e0c8 }));
  pad.position.set(3, 0.04, -1.5); scene.add(pad);
  spinner.position.set(3, 1.2, -1.5); scene.add(spinner);
  ITEMS.filter((i) => i.kind === 'gun').forEach((it, i, a) => {
    const gm = makeGunMesh(it); const ang = i / a.length * Math.PI * 2;
    gm.position.set(Math.cos(ang) * 0.5, 0, Math.sin(ang) * 0.5); gm.rotation.y = -ang + Math.PI / 2 + Math.PI; gm.scale.setScalar(0.9);
    spinner.add(gm);
  });
  const sign = makeLabel('GUN SPAWNER', 'hold B (right) or Y (left)', 2.4);
  sign.position.set(3, 2.3, -1.5); sign.lookAt(0, 2.0, 0); scene.add(sign);
}
scene.updateMatrixWorld(true);

function updateTerminalPoke() {
  for (const h of hands) {
    if (!h.ctrl || !h.src) continue;
    const tip = h.wp.clone().addScaledVector(fwd(h), 0.07);
    const l = term.panel.worldToLocal(tip);
    const inside = Math.abs(l.x) < 0.8 && Math.abs(l.y) < 0.5;
    if (inside && l.z < 0.03 && l.z > -0.12 && h.pz >= 0.03) {
      if (term.press((l.x + 0.8) / 1.6, (0.5 - l.y) / 1.0)) { sfx('click'); haptic(h, 0.5, 25); }
    }
    h.pz = inside ? l.z : 1;
  }
}

/* ================= maps, loot boxes, pickups, match ================= */
const mapGroup = new THREE.Group();
scene.add(mapGroup);
const hubColliders = colliders.slice();
const lootBoxes = [], pickups = [], rivers = [];
let seed = 1;
const srand = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const srnd = (a, b) => a + srand() * (b - a);
const inHub = (x, z, pad = 0) => Math.abs(x) < 13 + pad && z > -17 - pad && z < 9 + pad;
const nearRiver = (z, pad = 0) => rivers.some((r) => Math.abs(z - r.z) < r.w / 2 + pad);
const inWater = (x, z) => nearRiver(z, 0);

function disposeObj(o) {
  o.traverse((n) => {
    if (n.geometry) n.geometry.dispose();
    if (n.material) (Array.isArray(n.material) ? n.material : [n.material]).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
  });
}
function clearMap() {
  while (mapGroup.children.length) { const c = mapGroup.children[0]; mapGroup.remove(c); disposeObj(c); }
}
function baseWorld(groundColor, wallColor, R) {
  const g = new THREE.Mesh(new THREE.CircleGeometry(R + 10, 56), new THREE.MeshLambertMaterial({ color: groundColor }));
  g.rotation.x = -Math.PI / 2; mapGroup.add(g);
  const w = new THREE.Mesh(new THREE.CylinderGeometry(R + 2, R + 2, 16, 56, 1, true), new THREE.MeshLambertMaterial({ color: wallColor, side: THREE.DoubleSide }));
  w.position.y = 8; mapGroup.add(w);
}
function hubPad(color) {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshLambertMaterial({ color }));
  p.rotation.x = -Math.PI / 2; p.position.set(0, 0.02, -4); mapGroup.add(p);
}
function instanced(geo, mat, items) {
  if (!items.length) return;
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  items.forEach((it, i) => {
    q.setFromAxisAngle(UP, it.ry || 0);
    m.compose(it.p, q, typeof it.s === 'number' ? new V3(it.s, it.s, it.s) : it.s);
    im.setMatrixAt(i, m); im.setColorAt(i, c.setHex(it.c));
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.frustumCulled = false;
  mapGroup.add(im);
}
const trunkGeo = new THREE.CylinderGeometry(0.5, 0.62, 1, 7).translate(0, 0.5, 0);
const coneGeo = new THREE.ConeGeometry(1, 1, 9).translate(0, 0.5, 0);
const white = () => new THREE.MeshLambertMaterial({ color: 0xffffff });
function addForest(count, R, avoid) {
  const trunks = [], cones = [], balls = [];
  let tries = 0;
  while (trunks.length < count && tries++ < count * 25) {
    const a = srnd(0, 6.283), r = Math.sqrt(srand()) * (R - 3);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (inHub(x, z, 3) || (avoid && avoid(x, z))) continue;
    const h = srnd(4, 8);
    trunks.push({ p: new V3(x, 0, z), s: new V3(srnd(0.35, 0.55), h, srnd(0.35, 0.55)), c: 0x5a3d20 });
    colliders.push({ min: new V3(x - 0.45, 0, z - 0.45), max: new V3(x + 0.45, h, z + 0.45) });
    if (srand() < 0.7) {
      const greens = [0x1f5a2a, 0x2a6b30, 0x24602c];
      for (let k = 0; k < 3; k++) cones.push({ p: new V3(x, h * 0.3 + k * h * 0.22, z), s: new V3(2.5 - k * 0.55, h * 0.4, 2.5 - k * 0.55), c: greens[Math.floor(srand() * 3)] });
    } else {
      balls.push({ p: new V3(x, h + 0.5, z), s: new V3(srnd(2, 2.8), srnd(1.6, 2.2), srnd(2, 2.8)), c: 0x3a7a30 });
      balls.push({ p: new V3(x + srnd(-1, 1), h + 0.1, z + srnd(-1, 1)), s: srnd(1.4, 2), c: 0x2f6e2c });
    }
  }
  instanced(trunkGeo, white(), trunks);
  instanced(coneGeo, white(), cones);
  instanced(sphGeo, white(), balls);
}
function addRiver(z, w, R) {
  const len = 2 * Math.sqrt(Math.max(1, R * R - z * z));
  const bank = new THREE.Mesh(new THREE.PlaneGeometry(len, w + 2.4), new THREE.MeshLambertMaterial({ color: 0x9a8a5a }));
  bank.rotation.x = -Math.PI / 2; bank.position.set(0, 0.02, z); mapGroup.add(bank);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(len, w), new THREE.MeshLambertMaterial({ color: 0x2f7fc0, transparent: true, opacity: 0.85 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0.05, z); mapGroup.add(water);
  rivers.push({ z, w });
}
function addBridge(x, z, riverW) {
  const L = riverW + 4, deck = 3.4, wood = 0x8b6a3e, dark = 0x5a4326;
  addBox(x, 0.9, z, deck, 0.2, L, wood);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) addBox(x, 0, z + s * (L / 2 + 0.5 + k), deck, 0.825 - k * 0.275, 1, dark);
  }
  for (const sx of [-1, 1]) addBox(x + sx * (deck / 2 - 0.06), 1.1, z, 0.12, 0.9, L, dark);
}
function addHouse(cx, cz, w, d, door, wallC, roofC) {
  const t = 0.25, h = 3, dh = 2.3, dw = 1.8;
  const wx = (z, hasDoor) => {
    if (!hasDoor) { addBox(cx, 0, z, w, h, t, wallC); return; }
    const seg = (w - dw) / 2;
    addBox(cx - (dw / 2 + seg / 2), 0, z, seg, h, t, wallC);
    addBox(cx + (dw / 2 + seg / 2), 0, z, seg, h, t, wallC);
    addBox(cx, dh, z, dw, h - dh, t, wallC);
  };
  const wz = (x, hasDoor) => {
    if (!hasDoor) { addBox(x, 0, cz, t, h, d, wallC); return; }
    const seg = (d - dw) / 2;
    addBox(x, 0, cz - (dw / 2 + seg / 2), t, h, seg, wallC);
    addBox(x, 0, cz + (dw / 2 + seg / 2), t, h, seg, wallC);
    addBox(x, dh, cz, t, h - dh, dw, wallC);
  };
  wx(cz - d / 2, door === 'N'); wx(cz + d / 2, door === 'S');
  wz(cx - w / 2, door === 'W'); wz(cx + w / 2, door === 'E');
  addBox(cx, h, cz, w + 0.7, 0.25, d + 0.7, roofC);
}
function freeSpot(minR = 8, maxR = ARENA - 6) {
  for (let i = 0; i < 80; i++) {
    const a = srnd(0, 6.283), r = srnd(minR, maxR);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (inHub(x, z, 2) || nearRiver(z, 1.5)) continue;
    if (insideAny(new V3(x, 0.4, z)) || insideAny(new V3(x, 1.4, z))) continue;
    return { x, z };
  }
  return null;
}

/* ---- loot boxes ---- */
const lootWood = new THREE.MeshLambertMaterial({ color: 0x7a4a22 }), lootGold = new THREE.MeshLambertMaterial({ color: 0xe0b020 });
function addLoot(x, z) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.6), lootWood); base.position.y = 0.25; g.add(base);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.12, 0.64), lootGold); band.position.y = 0.4; g.add(band);
  const pivot = new THREE.Group(); pivot.position.set(0, 0.5, -0.3);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 0.6), lootWood); lid.position.set(0, 0.09, 0.3); pivot.add(lid);
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.05), lootGold); lock.position.set(0, 0.0, 0.62); pivot.add(lock);
  g.add(pivot);
  const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  beacon.position.y = 1.05; g.add(beacon);
  g.position.set(x, 0, z); g.rotation.y = srnd(0, 6.283);
  mapGroup.add(g);
  colliders.push({ min: new V3(x - 0.4, 0, z - 0.4), max: new V3(x + 0.4, 0.5, z + 0.4) });
  lootBoxes.push({ g, pivot, beacon, pos: new V3(x, 0.4, z), open: false, t: 0 });
}
function randGunIdx() {
  const r = Math.random();
  if (r < 0.27) return 0; if (r < 0.5) return 1; if (r < 0.7) return 2; if (r < 0.85) return 4; if (r < 0.96) return 3; return 5;
}
function openLoot(l) {
  if (l.open) return;
  l.open = true; l.t = 70; l.pivot.rotation.x = -1.9; l.beacon.visible = false;
  sfx('spawn', distVol(l.pos));
  const n = 2 + (Math.random() < 0.4 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + Math.random(), pos = new V3(l.pos.x + Math.cos(a) * 0.6, 0.75, l.pos.z + Math.sin(a) * 0.6);
    const r = Math.random();
    if (r < 0.5) spawnPickup('gun', randGunIdx(), pos);
    else if (r < 0.78) spawnPickup('ammo', 0, pos);
    else if (r < 0.9) spawnPickup('health', 0, pos);
    else spawnProp(Math.random() < 0.5 ? 'grenade' : 'dynamite', new V3(pos.x, 0.8, pos.z), new V3(rnd(-1, 1), 3, rnd(-1, 1)));
  }
}

/* ---- pickups ---- */
const ammoMat = new THREE.MeshLambertMaterial({ color: 0x3a6a2a }), yellowMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf2f2f2 }), redMat = new THREE.MeshBasicMaterial({ color: 0xd02020 });
function spawnPickup(kind, val, pos, respawn = 0, mag = null) {
  let mesh;
  if (kind === 'gun') {
    mesh = new THREE.Group();
    const gm = makeGunMesh(ITEMS[val]); gm.scale.setScalar(1.5); mesh.add(gm);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.018, 6, 20), new THREE.MeshBasicMaterial({ color: 0x40ffe0 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = -0.2; mesh.add(ring);
  } else if (kind === 'ammo') {
    mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.22), ammoMat));
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.24), yellowMat); st.position.y = 0.04; mesh.add(st);
  } else {
    mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.2), whiteMat));
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.22), redMat), c2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.22), redMat);
    mesh.add(c1); mesh.add(c2);
  }
  mesh.position.copy(pos);
  mapGroup.add(mesh);
  const p = { kind, val, mesh, base: pos.clone(), respawn, taken: false, dead: false, t: 0, mag: mag == null && kind === 'gun' ? ITEMS[val].mag : mag };
  pickups.push(p);
  return p;
}
function takePickup(p) {
  p.taken = true; p.mesh.visible = false; p.t = p.respawn;
  if (!p.respawn) p.dead = true;
}
function collectPickup(p) {
  if (p.kind === 'ammo') {
    ITEMS.forEach((it, i) => { if (it.kind === 'gun') player.reserve[i] = Math.min(it.res * 3, (player.reserve[i] || 0) + Math.ceil(it.res * 0.4)); });
    note('Ammo refilled'); sfx('spawn', 0.8);
  } else {
    player.hp = Math.min(100, player.hp + 40); note('Health +40'); sfx('spawn', 0.8);
  }
  hapticAll(0.4, 40);
  takePickup(p);
}
function grabWorld(h, reach) {
  for (const l of lootBoxes) {
    if (!l.open && l.pos.distanceTo(h.wp) < 0.55 + reach) { openLoot(l); haptic(h, 0.6, 50); return true; }
  }
  let best = null, bd = 1e9;
  for (const p of pickups) {
    if (p.kind !== 'gun' || p.taken || p.dead) continue;
    const d = p.mesh.position.distanceTo(h.wp);
    if (d < 0.45 + reach && d < bd) { best = p; bd = d; }
  }
  if (!best) return false;
  if (h.gun >= 0) spawnPickup('gun', h.gun, h.wp.clone().add(new V3(0, 0.15, 0)), 0, h.mag);
  takePickup(best);
  setItem(h, best.val, best.mag);
  player.reserve[best.val] = (player.reserve[best.val] || 0) + ITEMS[best.val].mag;
  return true;
}
function updatePickups(dt) {
  const time = performance.now() / 1000;
  for (const p of pickups) {
    if (p.dead) continue;
    if (p.taken) {
      p.t -= dt;
      if (p.t <= 0) { p.taken = false; p.mesh.visible = true; }
      continue;
    }
    p.mesh.position.y = p.base.y + Math.sin(time * 2 + p.base.x) * 0.08;
    p.mesh.rotation.y += dt * 1.6;
    if (p.kind !== 'gun') {
      const mp = p.mesh.position;
      if (Math.hypot(mp.x - playerHead.x, mp.z - playerHead.z) < 1.0 && Math.abs(mp.y - rig.position.y) < 2) collectPickup(p);
      else for (const h of hands) if (h.ctrl && h.wp.distanceTo(mp) < 0.5) { collectPickup(p); break; }
    }
  }
  for (let i = pickups.length - 1; i >= 0; i--) {
    if (pickups[i].dead) { mapGroup.remove(pickups[i].mesh); disposeObj(pickups[i].mesh); pickups.splice(i, 1); }
  }
  for (const l of lootBoxes) {
    if (!l.open) { l.beacon.rotation.y += dt * 2; continue; }
    l.t -= dt;
    if (l.t <= 0) { l.open = false; l.pivot.rotation.x = 0; l.beacon.visible = true; }
  }
}
function scatterLoot(nLoot, nGun, nAmmo, nHealth) {
  for (let i = 0; i < nLoot; i++) { const s = freeSpot(); if (s) addLoot(s.x, s.z); }
  for (let i = 0; i < nGun; i++) { const s = freeSpot(); if (s) spawnPickup('gun', randGunIdx(), new V3(s.x, 0.85, s.z), 40); }
  for (let i = 0; i < nAmmo; i++) { const s = freeSpot(); if (s) spawnPickup('ammo', 0, new V3(s.x, 0.4, s.z), 40); }
  for (let i = 0; i < nHealth; i++) { const s = freeSpot(); if (s) spawnPickup('health', 0, new V3(s.x, 0.4, s.z), 45); }
}

/* ---- map builders ---- */
const WALLS = [0xb8a078, 0x9a7b5a, 0xc9b38a, 0x8a8f7a, 0xa5694a];
const ROOFS = [0x6a3a2a, 0x4a4a52, 0x7a4a2a, 0x35503a];
function buildJungle() {
  const R = 75;
  baseWorld(0x3d7a35, 0x1d4a22, R);
  hubPad(0x7a6a48);
  addRiver(30, 9, R); addRiver(-40, 8, R);
  for (const rv of rivers) for (let i = 0; i < 2; i++) addBridge(-30 + i * 60 + srnd(-10, 10), rv.z, rv.w);
  const spots = [];
  for (let tries = 0; spots.length < 9 && tries < 500; tries++) {
    const x = srnd(-60, 60), z = srnd(-62, 62);
    if (Math.hypot(x, z) > R - 14 || inHub(x, z, 8) || nearRiver(z, 9) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 20)) continue;
    spots.push({ x, z, w: srnd(6, 8.5), d: srnd(6, 8) });
  }
  const doors = ['N', 'S', 'E', 'W'];
  spots.forEach((s) => {
    addHouse(s.x, s.z, s.w, s.d, doors[Math.floor(srand() * 4)], WALLS[Math.floor(srand() * WALLS.length)], ROOFS[Math.floor(srand() * ROOFS.length)]);
    addLoot(s.x - s.w / 2 + 1.2, s.z - s.d / 2 + 1.2);
    addLoot(s.x + s.w / 2 - 1.2, s.z + s.d / 2 - 1.2);
    spawnPickup('gun', randGunIdx(), new V3(s.x, 0.85, s.z), 40);
    spawnPickup('ammo', 0, new V3(s.x + 1.2, 0.4, s.z - 0.8), 40);
  });
  addForest(190, R, (x, z) => nearRiver(z, 3) || spots.some((s) => Math.abs(s.x - x) < s.w / 2 + 3 && Math.abs(s.z - z) < s.d / 2 + 3));
  for (let i = 0; i < 14; i++) { // fallen logs for cover
    const s = freeSpot(14); if (!s) continue;
    const alongX = srand() < 0.5, len = srnd(3, 4.5);
    addBox(s.x, 0, s.z, alongX ? len : 0.8, 0.8, alongX ? 0.8 : len, 0x5a3d20);
  }
  for (let i = 0; i < 12; i++) { // boulders
    const s = freeSpot(14); if (!s) continue;
    const rr = srnd(0.9, 1.6), m = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 0), new THREE.MeshLambertMaterial({ color: 0x7a7a74 }));
    m.position.set(s.x, rr * 0.6, s.z); mapGroup.add(m);
    colliders.push({ min: new V3(s.x - rr * 0.8, 0, s.z - rr * 0.8), max: new V3(s.x + rr * 0.8, rr * 1.2, s.z + rr * 0.8) });
  }
  scatterLoot(24, 34, 16, 10);
}
function buildArena() {
  const R = 50;
  baseWorld(0x3f7d3a, 0x6b6256, R);
  addForest(26, R);
  for (let i = 0; i < 14; i++) {
    const s = freeSpot(12, 42); if (!s) continue;
    addBox(s.x, 0, s.z, srnd(3, 6), srnd(0.8, 3.6), srnd(3, 6), i % 2 ? 0x7d7468 : 0x8b6b43);
  }
  scatterLoot(10, 14, 8, 5);
}
function buildTown() {
  const R = 58;
  baseWorld(0x5c5f62, 0x77706a, R);
  hubPad(0x6a6d70);
  const gridX = [-42, -21, 21, 42], gridZ = [-42, -21, 21, 42];
  const doors = ['N', 'S', 'E', 'W'];
  for (const gx of gridX) for (const gz of gridZ) {
    if (Math.hypot(gx, gz) > R - 10 || inHub(gx, gz, 6)) continue;
    const w = srnd(7, 10), d = srnd(7, 10);
    const door = Math.abs(gx) > Math.abs(gz) ? (gx > 0 ? 'W' : 'E') : (gz > 0 ? 'N' : 'S');
    addHouse(gx, gz, w, d, srand() < 0.2 ? doors[Math.floor(srand() * 4)] : door, WALLS[Math.floor(srand() * WALLS.length)], ROOFS[Math.floor(srand() * ROOFS.length)]);
    addLoot(gx - w / 2 + 1.3, gz - d / 2 + 1.3);
    spawnPickup('gun', randGunIdx(), new V3(gx, 0.85, gz), 40);
  }
  const carColors = [0xb02a2a, 0x2a4ab0, 0xc0c0c0, 0x2a8a3a, 0xd0a020];
  for (let i = 0; i < 10; i++) { // parked cars
    const s = freeSpot(10); if (!s) continue;
    const alongX = srand() < 0.5, c = carColors[i % carColors.length];
    const bw = alongX ? 4.2 : 1.9, bd = alongX ? 1.9 : 4.2;
    addBox(s.x, 0.25, s.z, bw, 0.85, bd, c);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 2 : 1.7, 0.7, alongX ? 1.7 : 2), new THREE.MeshLambertMaterial({ color: 0x223344 }));
    cab.position.set(s.x, 1.45, s.z); mapGroup.add(cab);
  }
  for (let i = 0; i < 16; i++) { // barricades
    const s = freeSpot(10); if (!s) continue;
    addBox(s.x, 0, s.z, srand() < 0.5 ? 3 : 0.9, 1.2, srand() < 0.5 ? 0.9 : 3, 0x8a6a40);
  }
  scatterLoot(16, 20, 12, 8);
}

/* ---- loading maps and modes ---- */
function loadMap(id) {
  const def = MAPS.find((m) => m.id === id) || MAPS[0];
  curMapId = def.id;
  clearMap();
  colliders.length = 0; colliders.push(...hubColliders);
  lootBoxes.length = 0; pickups.length = 0; rivers.length = 0;
  for (const b of bullets) scene.remove(b.mesh);
  bullets.length = 0;
  for (const p of props) { scene.remove(p.mesh); if (p.held) p.held.held = null; }
  props.length = 0;
  for (const h of hands) h.held = null;
  ARENA = def.radius;
  scene.background.setHex(def.sky); scene.fog.color.setHex(def.sky); scene.fog.near = def.fog[0]; scene.fog.far = def.fog[1];
  curParent = mapGroup; seed = def.seed;
  def.build();
  curParent = scene;
  spawnStartProps();
  bots.forEach((b) => b.respawn());
  match.scores.clear(); match.over = false;
  scene.updateMatrixWorld(true);
  term.dirty = true;
}
function setMode(id) {
  mode = MODES.some((m) => m.id === id) ? id : 'free';
  match.scores.clear(); match.over = false;
  applyBotCount();
  bots.forEach((b) => b.respawn());
  term.dirty = true;
  note(mode === 'combat' ? 'COMBAT: first to ' + match.limit : 'Free play');
}

/* ---- combat match + scoreboard ---- */
function scoreOf(id, name) {
  let s = match.scores.get(id);
  if (!s) { s = { name: name || id, k: 0, d: 0 }; match.scores.set(id, s); }
  if (name) s.name = name;
  return s;
}
const nameOf = (id) => (id === profile.code ? profile.name : id === 'BOTS' ? 'BOTS' : (remotes.get(id) ? remotes.get(id).name : id));
function matchKill(killer, victim) {
  if (mode !== 'combat' || match.over) return;
  if (victim) scoreOf(victim, nameOf(victim)).d++;
  if (killer) {
    const s = scoreOf(killer, nameOf(killer));
    s.k++;
    if (s.k >= match.limit) { match.over = true; match.t = 8; match.winner = s.name; note(s.name + ' WINS!'); }
  }
}
function updateMatch(dt) {
  if (match.over) { match.t -= dt; if (match.t <= 0) { match.scores.clear(); match.over = false; note('New round!'); } }
}
const sbC = document.createElement('canvas'); sbC.width = 512; sbC.height = 320;
const sbX = sbC.getContext('2d');
const sbTex = new THREE.CanvasTexture(sbC); sbTex.colorSpace = THREE.SRGBColorSpace;
const sbMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.75), new THREE.MeshBasicMaterial({ map: sbTex }));
sbMesh.position.set(6.2, 3.4, -3.78);
scene.add(sbMesh);
let sbT = 0;
function updateScoreboard(dt) {
  sbT -= dt;
  if (sbT > 0) return;
  sbT = 0.5;
  sbX.fillStyle = '#0d1a0c'; sbX.fillRect(0, 0, 512, 320);
  sbX.strokeStyle = '#ffd23f'; sbX.lineWidth = 6; sbX.strokeRect(3, 3, 506, 314);
  sbX.textAlign = 'center'; sbX.fillStyle = '#ffd23f'; sbX.font = 'bold 38px sans-serif';
  const map = MAPS.find((m) => m.id === curMapId);
  sbX.fillText(mode === 'combat' ? 'COMBAT - FIRST TO ' + match.limit : 'FREE PLAY', 256, 50);
  sbX.fillStyle = '#8fd68a'; sbX.font = '22px sans-serif';
  sbX.fillText(map ? map.name : '', 256, 80);
  sbX.textAlign = 'left';
  if (match.over) {
    sbX.textAlign = 'center'; sbX.fillStyle = '#ffffff'; sbX.font = 'bold 44px sans-serif';
    sbX.fillText(match.winner + ' WINS!', 256, 190);
    sbX.font = '24px sans-serif'; sbX.fillStyle = '#8fd68a'; sbX.fillText('next round in ' + Math.ceil(match.t) + 's', 256, 235);
  } else if (mode === 'combat') {
    const rows = [...match.scores.values()].sort((a, b) => b.k - a.k || a.d - b.d).slice(0, 6);
    sbX.font = 'bold 24px sans-serif'; sbX.fillStyle = '#7fa07a';
    sbX.fillText('NAME', 30, 118); sbX.textAlign = 'right'; sbX.fillText('K', 420, 118); sbX.fillText('D', 480, 118); sbX.textAlign = 'left';
    rows.forEach((r, i) => {
      sbX.fillStyle = r.name === profile.name ? '#ffd23f' : '#ffffff';
      sbX.fillText(r.name.slice(0, 14), 30, 152 + i * 30);
      sbX.textAlign = 'right'; sbX.fillText(String(r.k), 420, 152 + i * 30); sbX.fillText(String(r.d), 480, 152 + i * 30); sbX.textAlign = 'left';
    });
    if (!rows.length) { sbX.fillStyle = '#7fa07a'; sbX.font = '24px sans-serif'; sbX.fillText('No kills yet. Go get some.', 30, 160); }
  } else {
    sbX.textAlign = 'center'; sbX.fillStyle = '#ffffff'; sbX.font = 'bold 34px sans-serif';
    sbX.fillText('Kills ' + player.kills + '    Deaths ' + player.deaths, 256, 180);
    sbX.fillStyle = '#7fa07a'; sbX.font = '22px sans-serif'; sbX.fillText('Pick COMBAT on the computer for a match', 256, 240);
  }
  sbTex.needsUpdate = true;
}
function pushOutPlayer() {
  const x = playerHead.x, z = playerHead.z, y0 = rig.position.y, hy = playerHead.y;
  for (const c of colliders) {
    if (y0 >= c.max.y - 0.3 || hy <= c.min.y) continue;
    const l = c.min.x - 0.3, r = c.max.x + 0.3, f = c.min.z - 0.3, b = c.max.z + 0.3;
    if (x > l && x < r && z > f && z < b) {
      const ox = Math.min(x - l, r - x), oz = Math.min(z - f, b - z);
      if (ox < oz) rig.position.x += (x - l < r - x) ? -ox : ox; else rig.position.z += (z - f < b - z) ? -oz : oz;
      player.vel.x *= 0.5; player.vel.z *= 0.5;
    }
  }
}

/* ================= avatars (you + mirror twin) ================= */
const me = makeMonkey(profile.fur);
me.headG.visible = false;
scene.add(me.root);
const twin = makeMonkey(profile.fur);
scene.add(twin.root);
const reflect = (v) => (v ? new V3(v.x, v.y, 2 * MIRROR_Z - v.z) : null);
function updateAvatars(dt) {
  const dir = new V3(); camera.getWorldDirection(dir);
  if (Math.hypot(dir.x, dir.z) > 0.25) myYaw = Math.atan2(dir.x, dir.z);
  myPitch = Math.asin(clamp(dir.y, -1, 1));
  const s = clamp((playerHead.y - rig.position.y) / 1.28, 0.55, 1.4);
  const base = new V3(playerHead.x - Math.sin(myYaw) * 0.1, playerHead.y - 1.28 * s, playerHead.z - Math.cos(myYaw) * 0.1);
  const swing = Math.sin(performance.now() * 0.01) * clamp(player.vel.length() * 0.08, 0, 0.7);
  const hl = hands[0].ctrl ? hands[0].wp.clone() : null, hr = hands[1].ctrl ? hands[1].wp.clone() : null;
  me.setTransform(base, myYaw, myPitch, s, 0, swing);
  me.setLimbs(hl, hr);
  const blood = 1 - player.hp / 100;
  me.setFace(voice.speak, voice.yell, 0.6, blood);
  const near = Math.abs(playerHead.x) < 8 && playerHead.z > MIRROR_Z - 0.2 && playerHead.z < 7;
  twin.root.visible = near;
  if (near) {
    twin.setTransform(reflect(base), Math.atan2(Math.sin(myYaw), -Math.cos(myYaw)), myPitch, s, 0, swing);
    twin.setLimbs(reflect(hl), reflect(hr));
    twin.setFace(voice.speak, voice.yell, 0.6, blood);
  }
}

/* ================= HUD ================= */
const hudC = document.createElement('canvas'); hudC.width = 256; hudC.height = 160;
const hudX = hudC.getContext('2d');
const hudTex = new THREE.CanvasTexture(hudC); hudTex.colorSpace = THREE.SRGBColorSpace;
const hudMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.0875), new THREE.MeshBasicMaterial({ map: hudTex }));
hudMesh.rotation.x = -Math.PI / 2; hudMesh.position.set(0, 0.04, 0.06);
hands[0].root.add(hudMesh);
const hurtMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0xaa0000, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
hurtMesh.position.z = -0.3; hurtMesh.renderOrder = 999; hurtMesh.frustumCulled = false;
camera.add(hurtMesh);
let hudT = 0;
function itemName(h) {
  const it = ITEMS[h.idx];
  if (!it) return '-';
  if (it.kind !== 'gun') return it.name;
  return `${it.name} ${h.mag}/${player.reserve[h.idx] || 0}${h.reloadT > 0 ? ' RELOAD' : ''}`;
}
function updateHud(dt) {
  player.inv = Math.max(0, player.inv - dt);
  hurtMesh.material.opacity = player.hurt * 0.55 + (player.hp < 30 ? 0.12 : 0);
  player.hurt = Math.max(0, player.hurt - dt * 0.6);
  player.hp = Math.min(100, player.hp + dt * 2);
  hudNoteT = Math.max(0, hudNoteT - dt);
  hudT -= dt;
  if (hudT > 0) return;
  hudT = 0.25;
  const line = `HP ${Math.round(player.hp)}   KILLS ${player.kills}   DEATHS ${player.deaths}`;
  hudX.fillStyle = '#0d1a0c'; hudX.fillRect(0, 0, 256, 160);
  hudX.fillStyle = '#ffd23f'; hudX.font = 'bold 22px sans-serif'; hudX.textAlign = 'left';
  hudX.fillText((online && net.room ? 'ROOM ' + net.room : 'SOLO') + (mode === 'combat' ? '  COMBAT' : ''), 8, 26);
  hudX.fillStyle = '#4a0'; hudX.fillRect(8, 38, 240 * clamp(player.hp / 100, 0, 1), 14);
  hudX.fillStyle = '#fff'; hudX.font = '18px sans-serif';
  const mine = match.scores.get(profile.code);
  hudX.fillText(mode === 'combat' ? `K ${mine ? mine.k : 0} / ${match.limit}   D ${mine ? mine.d : 0}` : `K ${player.kills}  D ${player.deaths}`, 8, 76);
  hudX.fillText('L: ' + itemName(hands[0]), 8, 102);
  hudX.fillText('R: ' + itemName(hands[1]), 8, 124);
  if (hudNoteT > 0) { hudX.fillStyle = '#ffd23f'; hudX.fillText(hudNote, 8, 148); }
  hudTex.needsUpdate = true;
  const el = $('hud');
  if (el) el.textContent = `${line}\nL: ${itemName(hands[0])}   R: ${itemName(hands[1])}${hudNoteT > 0 ? '\n' + hudNote : ''}`;
}

/* ================= main loop ================= */
const clock = new THREE.Clock();
let barrelT = 15, loopErr = false;
function loop() {
  try {
    const dt = Math.min(0.05, clock.getDelta());
    const xr = renderer.xr.isPresenting;
    if (!xr && desk.on) updateDesk(dt);
    rig.updateMatrixWorld(true);
    camera.getWorldPosition(playerHead);
    updateMic(dt);
    updateHands(dt);
    if (xr) { updateXRMove(dt); updateTerminalPoke(); }
    pushOutPlayer();
    refreshHands();
    camera.getWorldPosition(playerHead);
    updateProps(dt);
    updatePickups(dt);
    updateMatch(dt);
    updateSafeZone();
    updateBullets(dt);
    if (!online) for (const b of bots) if (!b.off) b.update(dt);
    updateRemotes(dt);
    updateParticles(dt);
    updateAvatars(dt);
    updateVoices();
    sendNetState(dt);
    spinner.rotation.y += dt * 0.8;
    updateScoreboard(dt);
    term.tick(dt);
    updateHud(dt);
    barrelT -= dt;
    if (barrelT < 0) {
      barrelT = 15;
      if (props.filter((p) => p.type === 'barrel' && !p.dead).length < 6) {
        let x, z;
        do { x = rnd(-40, 40); z = rnd(-40, 40); } while (Math.abs(x) < 13 && z > -17 && z < 9);
        spawnProp('barrel', new V3(x, 10, z), new V3());
      }
    }
  } catch (e) {
    if (!loopErr) { loopErr = true; console.error(e); setStatus('Game error: ' + e.message); }
  }
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(loop);

/* ================= desktop input & start UI ================= */
addEventListener('keydown', (e) => {
  desk.keys[e.code] = true;
  if (!desk.on) return;
  if (e.code === 'Digit0') setItem(hands[1], ITEMS.length);
  else if (/^Digit[1-9]$/.test(e.code)) setItem(hands[1], Number(e.code.slice(5)) - 1);
  if (e.code === 'KeyB' && !e.repeat) hands[1].hold = 0;
});
addEventListener('keyup', (e) => { desk.keys[e.code] = false; });
const raycaster = new THREE.Raycaster();
renderer.domElement.addEventListener('mousedown', (e) => {
  if (!desk.on || renderer.xr.isPresenting) return;
  if (!desk.locked) { renderer.domElement.requestPointerLock && renderer.domElement.requestPointerLock(); return; }
  if (e.button === 0) {
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const hit = raycaster.intersectObject(term.panel)[0];
    if (hit && hit.distance < 4 && hit.uv) { if (term.press(hit.uv.x, 1 - hit.uv.y)) sfx('click'); return; }
    desk.trig = true;
  }
});
addEventListener('mouseup', () => { desk.trig = false; });
addEventListener('mousemove', (e) => {
  if (!desk.locked) return;
  desk.yaw -= e.movementX * 0.0022;
  desk.pitch = clamp(desk.pitch - e.movementY * 0.0022, -1.5, 1.5);
});
document.addEventListener('pointerlockchange', () => { desk.locked = document.pointerLockElement === renderer.domElement; });
addEventListener('wheel', (e) => { if (desk.on && desk.locked) setItem(hands[1], (hands[1].idx + (e.deltaY > 0 ? 1 : ITEMS.length)) % (ITEMS.length + 1)); });

loadMap('jungle');
applyBotCount();
net.connect(SERVERS[0].url);
const ui = $('ui');
$('who').textContent = `You are ${profile.name}  |  friend code ${profile.code}`;
$('mic').onclick = async () => { getAC(); const ok = await startMic(); if (ok) $('mic').textContent = 'Microphone enabled'; };
$('desk').onclick = () => {
  getAC();
  desk.on = true; ui.hidden = true; $('hud').hidden = false;
  renderer.domElement.requestPointerLock && renderer.domElement.requestPointerLock();
};
$('enter').onclick = async () => {
  getAC();
  if (!navigator.xr) { setStatus('This browser has no WebXR. Open the page in the Quest Browser, or use Play on desktop.'); return; }
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
    await renderer.xr.setSession(session);
  } catch (e) { setStatus('Could not start VR: ' + e.message); }
};
renderer.xr.addEventListener('sessionstart', () => {
  desk.on = false; ui.hidden = true; $('hud').hidden = true;
  if (document.exitPointerLock) document.exitPointerLock();
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); player.vel.set(0, 0, 0);
  hands[1].desk = null;
});
renderer.xr.addEventListener('sessionend', () => {
  ui.hidden = false; $('hud').hidden = true;
  camera.position.set(0, 1.6, 0); camera.rotation.set(0, 0, 0);
  desk.yaw = 0; desk.pitch = 0;
  bindDesk();
});
if (!navigator.xr) $('enter').textContent = 'VR not supported here';
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
