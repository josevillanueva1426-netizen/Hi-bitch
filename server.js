// Monkey Mayhem VR server: serves ./public and runs room codes, presence (friends) and WebRTC voice signaling.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = process.env.PORT || 3000;
const MAX_ROOM = 8;
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.css': 'text/css',
};

const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (p === '/health') { res.writeHead(200).end('ok'); return; }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': p === '/sw.js' ? 'no-cache' : 'public, max-age=300',
    });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 8192 });
const clients = new Map(); // friend code -> { ws, id, name, room, tokens }
const rooms = new Map();   // room code -> { set: Set of friend codes, map, mode }
const okId = (v, d) => (/^[a-z]{1,12}$/.test(String(v || '')) ? String(v) : d);

const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
const cleanName = (s) => String(s || 'Monkey').replace(/[^\w \-]/g, '').trim().slice(0, 14) || 'Monkey';

function newRoomCode() {
  for (;;) {
    let s = '';
    for (let i = 0; i < 4; i++) s += ALPHA[randomInt(ALPHA.length)];
    if (!rooms.has(s)) return s;
  }
}
function toOthers(me, o) {
  const room = rooms.get(me.room);
  if (!room) return;
  const set = room.set;
  const msg = JSON.stringify(o);
  for (const id of set) {
    if (id === me.id) continue;
    const c = clients.get(id);
    if (c && c.ws.readyState === 1) c.ws.send(msg);
  }
}
function leaveRoom(me) {
  if (!me.room) return;
  const room = rooms.get(me.room);
  if (room) {
    const set = room.set;
    set.delete(me.id);
    toOthers(me, { t: 'peer_leave', id: me.id });
    if (set.size === 0) rooms.delete(me.room);
  }
  me.room = null;
}
function joinRoom(me, code) {
  const room = rooms.get(code);
  const set = room.set;
  set.add(me.id);
  me.room = code;
  const peers = [...set].filter((id) => id !== me.id).map((id) => ({ id, name: clients.get(id).name }));
  send(me.ws, { t: 'joined', room: code, peers, map: room.map, mode: room.mode });
  toOthers(me, { t: 'peer_join', id: me.id, name: me.name });
}

wss.on('connection', (ws) => {
  let me = null;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (buf) => {
    let m;
    try { m = JSON.parse(buf.toString()); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (me) { // simple rate limit: ~120 msgs/sec
      const now = Date.now();
      me.tokens = Math.min(120, me.tokens + (now - me.last) * 0.12);
      me.last = now;
      if (me.tokens < 1) return;
      me.tokens -= 1;
    }
    if (m.t === 'hello') {
      const id = String(m.id || '');
      if (!/^[A-Z2-9]{6}$/.test(id)) return;
      const old = clients.get(id);
      if (old && old.ws === ws) { old.name = cleanName(m.name); return; }
      if (old) { leaveRoom(old); clients.delete(id); try { old.ws.close(); } catch {} }
      me = { ws, id, name: cleanName(m.name), room: null, tokens: 120, last: Date.now() };
      clients.set(id, me);
      send(ws, { t: 'hi' });
      return;
    }
    if (!me) return;
    switch (m.t) {
      case 'host': {
        leaveRoom(me);
        const r = newRoomCode();
        rooms.set(r, { set: new Set(), map: okId(m.map, 'jungle'), mode: okId(m.mode, 'free') });
        joinRoom(me, r);
        break;
      }
      case 'join': {
        const r = String(m.room || '').toUpperCase();
        if (!rooms.has(r)) { send(ws, { t: 'error', msg: 'No room with code ' + r }); break; }
        if (me.room === r) break;
        if (rooms.get(r).set.size >= MAX_ROOM) { send(ws, { t: 'error', msg: 'Room ' + r + ' is full' }); break; }
        leaveRoom(me);
        joinRoom(me, r);
        break;
      }
      case 'leave': leaveRoom(me); break;
      case 'state':
      case 'ev':
        if (me.room) toOthers(me, { ...m, from: me.id });
        break;
      case 'sig': {
        const target = clients.get(String(m.to || ''));
        if (target && me.room && target.room === me.room) send(target.ws, { t: 'sig', from: me.id, d: m.d });
        break;
      }
      case 'friends': {
        const codes = Array.isArray(m.codes) ? m.codes.slice(0, 40) : [];
        const list = codes.map((c) => {
          const o = clients.get(String(c));
          return o ? { code: o.id, name: o.name, room: o.room } : { code: String(c), off: 1 };
        });
        send(ws, { t: 'presence', list });
        break;
      }
    }
  });
  ws.on('close', () => {
    if (me && clients.get(me.id) === me) { leaveRoom(me); clients.delete(me.id); }
  });
  ws.on('error', () => {});
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch {}
  }
}, 30000);

server.listen(PORT, () => console.log(`Monkey Mayhem VR server on http://localhost:${PORT}`));
