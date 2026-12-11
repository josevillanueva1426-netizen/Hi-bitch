// The in-world "Monkey Net" computer: play online (room codes, friends, mic), style your monkey, pick maps and modes.
// Poke the screen with a fist (VR) or click it (desktop).
const W = 1024, H = 640;
const KEYS = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ', '23456789'];
const PRESETS = [0x6b4a2a, 0x2a2118, 0x1a1a1a, 0xb5651d, 0x8a8a8a, 0xf0f0f0, 0xc0392b, 0x2e6fd1, 0x3aa14a, 0xe86aa8];
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

export function createTerminal(THREE, api) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;

  const group = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshBasicMaterial({ map: tex }));
  panel.position.set(0, 1.5, 0.02);
  panel.rotation.x = -0.22;
  group.add(panel);
  const dark = new THREE.MeshLambertMaterial({ color: 0x2a2f2a });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.95, 0.5), dark);
  base.position.set(0, 0.475, 0);
  group.add(base);
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.1, 0.04), dark);
  bezel.position.set(0, 1.5, -0.02);
  bezel.rotation.x = -0.22;
  group.add(bezel);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.12), dark);
  post.position.set(0, 1.1, -0.05);
  group.add(post);

  const S = { page: 'net', mode: 'room', text: '', tab: 'friends', scroll: 0, msg: '', msgT: 0 };
  let buttons = [];
  const T = { group, panel, dirty: true };

  const round = (x, y, w, h, r) => {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  };
  const txt = (s, x, y, size, color, align = 'left', weight = 'bold') => {
    g.font = `${weight} ${size}px system-ui, sans-serif`;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(s, x, y);
  };
  const wrap = (s, n) => {
    const out = []; let cur = '';
    for (const w of String(s).split(' ')) {
      if ((cur + ' ' + w).trim().length > n) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
    }
    if (cur) out.push(cur);
    return out;
  };
  const btn = (x, y, w, h, label, act, o = {}) => {
    const dis = !!o.dis;
    if (!dis) buttons.push({ x, y, w, h, act });
    round(x, y, w, h, 10);
    g.fillStyle = dis ? '#1c241b' : (o.bg || '#2c5a2a');
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = dis ? '#2d3a2c' : (o.bd || '#6bdc6b');
    g.stroke();
    const fs = o.fs || 24;
    txt(label, x + w / 2, y + h / 2 + fs * 0.35, fs, dis ? '#4d5a4c' : (o.fg || '#ffffff'), 'center');
  };
  const sel = (on) => (on ? { bg: '#6b5a10', bd: '#ffd23f' } : {});
  const zone = (x, y, w, h, act) => buttons.push({ x, y, w, h, act });

  T.setMsg = (m) => { S.msg = m; S.msgT = 6; T.dirty = true; };

  function header(st, online) {
    g.fillStyle = '#1d3a1b';
    g.fillRect(0, 0, W, 56);
    txt('MONKEY NET', 16, 38, 30, '#ffd23f');
    btn(250, 8, 156, 40, 'PLAY', () => { S.page = 'net'; }, { fs: 22, ...sel(S.page === 'net') });
    btn(414, 8, 156, 40, 'STYLE', () => { S.page = 'style'; }, { fs: 22, ...sel(S.page === 'style') });
    btn(578, 8, 156, 40, 'MAPS', () => { S.page = 'maps'; }, { fs: 22, ...sel(S.page === 'maps') });
    const sc = online ? '#6bdc6b' : st.status === 'connecting' ? '#ffd23f' : '#ff5a4a';
    txt(`${st.status.toUpperCase()} | ${st.server}`, W - 14, 24, 17, sc, 'right');
    txt(st.room ? `ROOM ${st.room}  ${st.peers.length + 1}/8` : 'NOT IN A ROOM', W - 14, 46, 17, sc, 'right');
  }

  function pageNet(st, online) {
    txt(`YOU: ${st.me.name}`, 16, 88, 26, '#ffffff');
    txt(`FRIEND CODE: ${st.me.code}`, 16, 120, 26, '#ffd23f');
    btn(380, 66, 180, 40, 'NEW NAME', () => api.newName(), { fs: 20 });

    btn(16, 134, 270, 40, 'ROOM CODE', () => { S.mode = 'room'; S.text = ''; }, { fs: 22, ...sel(S.mode === 'room') });
    btn(290, 134, 270, 40, 'FRIEND CODE', () => { S.mode = 'friend'; S.text = ''; }, { fs: 22, ...sel(S.mode === 'friend') });

    const len = S.mode === 'room' ? 4 : 6;
    round(16, 184, 544, 52, 10);
    g.fillStyle = '#050c05'; g.fill();
    g.strokeStyle = '#ffd23f'; g.lineWidth = 2; g.stroke();
    let shown = S.text;
    while (shown.length < len) shown += '_';
    txt(shown.split('').join(' '), 288, 224, 38, '#ffffff', 'center');

    for (let r = 0; r < KEYS.length; r++) {
      for (let c = 0; c < 8; c++) {
        const ch = KEYS[r][c];
        btn(16 + c * 68, 248 + r * 60, 62, 54, ch, () => { if (S.text.length < len) S.text += ch; }, { fs: 28 });
      }
    }
    btn(16, 494, 110, 54, 'DEL', () => { S.text = S.text.slice(0, -1); }, { bg: '#5a2a2a', bd: '#ff7a6a' });
    btn(132, 494, 110, 54, 'CLEAR', () => { S.text = ''; }, { bg: '#5a2a2a', bd: '#ff7a6a' });
    if (S.mode === 'room') {
      btn(248, 494, 312, 54, 'JOIN ROOM', () => { if (S.text.length === 4) api.join(S.text); else T.setMsg('Room codes have 4 characters'); }, { dis: !online, ...sel(true), fs: 26 });
    } else {
      btn(248, 494, 312, 54, 'ADD FRIEND', () => { if (S.text.length === 6) { api.addFriend(S.text); S.text = ''; } else T.setMsg('Friend codes have 6 characters'); }, { ...sel(true), fs: 26 });
    }
    btn(16, 560, 170, 56, 'HOST ROOM', () => api.host(), { dis: !online || !!st.room, fs: 24 });
    btn(192, 560, 170, 56, st.room ? 'LEAVE ROOM' : 'SOLO MODE', () => api.leave(), { fs: 22, bg: '#5a2a2a', bd: '#ff7a6a' });
    btn(368, 560, 192, 56, st.micAvail ? (st.micOn ? 'MIC: ON' : 'MIC: MUTED') : 'MIC: OFF', () => api.toggleMic(), { fs: 24, bg: st.micOn ? '#2c5a2a' : '#5a2a2a', bd: st.micOn ? '#6bdc6b' : '#ff7a6a' });

    g.fillStyle = '#132a12';
    round(580, 68, 428, 380, 12); g.fill();
    btn(588, 76, 205, 38, 'FRIENDS', () => { S.tab = 'friends'; S.scroll = 0; }, { fs: 20, ...sel(S.tab === 'friends') });
    btn(799, 76, 205, 38, 'IN ROOM', () => { S.tab = 'room'; S.scroll = 0; }, { fs: 20, ...sel(S.tab === 'room') });

    const rows = S.tab === 'friends'
      ? st.friends.map((f) => ({ ...f }))
      : st.peers.map((p) => ({ code: p.code || '', name: p.name, isPeer: true, id: p.id }));
    const per = 5;
    S.scroll = Math.max(0, Math.min(S.scroll, Math.max(0, rows.length - per)));
    if (!rows.length) {
      txt(S.tab === 'friends' ? 'No friends yet.' : (st.room ? 'You are alone here.' : 'Join a room first.'), 794, 230, 24, '#7fa07a', 'center', 'normal');
      if (S.tab === 'friends') txt('Type a friend code and press ADD FRIEND', 794, 262, 20, '#7fa07a', 'center', 'normal');
    }
    for (let i = 0; i < per; i++) {
      const row = rows[S.scroll + i];
      if (!row) break;
      const y = 124 + i * 64;
      round(588, y, 416, 58, 8); g.fillStyle = '#0d1a0c'; g.fill();
      if (row.isPeer) {
        txt(row.name, 600, y + 26, 24, '#ffffff');
        const isFriend = st.friends.some((f) => f.code === row.id);
        txt(row.id, 600, y + 50, 18, '#ffd23f', 'left', 'normal');
        btn(890, y + 8, 106, 42, isFriend ? 'FRIEND' : '+ ADD', () => { if (!isFriend) api.addFriend(row.id); }, { fs: 20, dis: isFriend });
      } else {
        txt(row.name || '?', 600, y + 26, 24, '#ffffff');
        const sub = row.online ? (row.room ? `in room ${row.room}` : 'online') : 'offline';
        txt(`${row.code}  -  ${sub}`, 600, y + 50, 18, row.online ? '#6bdc6b' : '#7a7a7a', 'left', 'normal');
        btn(790, y + 8, 120, 42, 'JOIN', () => api.joinFriend(row.code), { fs: 20, dis: !(row.online && row.room && online) });
        btn(918, y + 8, 78, 42, 'X', () => api.removeFriend(row.code), { fs: 20, bg: '#5a2a2a', bd: '#ff7a6a' });
      }
    }
    btn(588, 408, 200, 34, 'UP', () => { S.scroll = Math.max(0, S.scroll - 1); }, { fs: 18, dis: S.scroll === 0 });
    btn(800, 408, 200, 34, 'DOWN', () => { S.scroll++; }, { fs: 18, dis: S.scroll + per >= rows.length });

    round(580, 458, 428, 90, 12); g.fillStyle = '#132a12'; g.fill();
    const lines = wrap(S.msg || 'Poke the screen with your fist.', 40);
    lines.slice(0, 3).forEach((l, i) => txt(l, 596, 486 + i * 26, 20, S.msg ? '#ffd23f' : '#7fa07a', 'left', 'normal'));
    btn(580, 560, 428, 56, `SERVER: ${st.server}  >`, () => api.cycleServer(), { fs: 22 });
  }

  function pageStyle(st) {
    const fur = st.me.fur, hue = st.me.hue, lit = st.me.lit;
    txt('YOUR MONKEY', 16, 90, 26, '#ffffff');
    round(16, 106, 210, 210, 16);
    g.fillStyle = hex(fur); g.fill();
    g.lineWidth = 4; g.strokeStyle = '#ffd23f'; g.stroke();
    txt(hex(fur).toUpperCase(), 121, 356, 36, '#ffd23f', 'center');
    txt('COLOR CODE', 121, 384, 18, '#7fa07a', 'center', 'normal');

    // hue slider
    txt('COLOR', 260, 98, 22, '#ffffff');
    const gh = g.createLinearGradient(260, 0, 1000, 0);
    for (let i = 0; i <= 12; i++) gh.addColorStop(i / 12, `hsl(${i * 30}, 60%, 50%)`);
    round(260, 108, 740, 54, 10); g.fillStyle = gh; g.fill();
    g.lineWidth = 2; g.strokeStyle = '#ffffff'; g.stroke();
    zone(260, 108, 740, 54, (x) => api.setHue((x - 260) / 740));
    const hx = 260 + hue * 740;
    g.fillStyle = '#ffffff'; g.fillRect(hx - 4, 100, 8, 70);
    g.strokeStyle = '#000000'; g.lineWidth = 1; g.strokeRect(hx - 4, 100, 8, 70);

    // shade slider
    txt('SHADE', 260, 208, 22, '#ffffff');
    const gl = g.createLinearGradient(260, 0, 1000, 0);
    gl.addColorStop(0, '#000000'); gl.addColorStop(0.5, `hsl(${Math.round(hue * 360)}, 60%, 50%)`); gl.addColorStop(1, '#ffffff');
    round(260, 218, 740, 54, 10); g.fillStyle = gl; g.fill();
    g.lineWidth = 2; g.strokeStyle = '#ffffff'; g.stroke();
    zone(260, 218, 740, 54, (x) => api.setLit((x - 260) / 740));
    const lx = 260 + ((lit - 0.06) / 0.82) * 740;
    g.fillStyle = '#ffffff'; g.fillRect(lx - 4, 210, 8, 70);
    g.strokeStyle = '#000000'; g.lineWidth = 1; g.strokeRect(lx - 4, 210, 8, 70);

    txt('PRESETS', 260, 318, 22, '#ffffff');
    PRESETS.forEach((c, i) => {
      const x = 260 + i * 75;
      round(x, 328, 68, 68, 10);
      g.fillStyle = hex(c); g.fill();
      g.lineWidth = c === fur ? 5 : 2; g.strokeStyle = c === fur ? '#ffd23f' : '#6bdc6b'; g.stroke();
      zone(x, 328, 68, 68, () => api.setFur(c));
    });
    btn(260, 420, 240, 56, 'RANDOM COLOR', () => api.randomFur(), { fs: 22 });
    btn(510, 420, 240, 56, 'NEW NAME', () => api.newName(), { fs: 22 });
    txt(`Name: ${st.me.name}`, 770, 456, 22, '#ffffff');
    txt('Your color is saved on this headset and other players see it.', 16, 520, 20, '#7fa07a', 'left', 'normal');
    txt('Walk to the MONKEY MIRROR to see your monkey.', 16, 548, 20, '#7fa07a', 'left', 'normal');
  }

  function pageMaps(st) {
    const locked = !!st.room;
    txt('MAP', 16, 92, 26, '#ffffff');
    txt('GAME MODE', 540, 92, 26, '#ffffff');
    st.maps.forEach((m, i) => {
      const y = 104 + i * 118, on = m.id === st.mapId;
      btn(16, y, 500, 108, '', () => api.setMap(m.id), { dis: locked && !on, ...sel(on) });
      txt(m.name, 34, y + 36, 28, locked && !on ? '#4d5a4c' : '#ffffff');
      wrap(m.desc, 46).slice(0, 3).forEach((l, k) => txt(l, 34, y + 62 + k * 22, 18, locked && !on ? '#3d4a3c' : '#c8e0c4', 'left', 'normal'));
    });
    st.modes.forEach((m, i) => {
      const y = 104 + i * 118, on = m.id === st.modeId;
      btn(540, y, 468, 108, '', () => api.setMode(m.id), { dis: locked && !on, ...sel(on) });
      txt(m.name, 558, y + 36, 28, locked && !on ? '#4d5a4c' : '#ffffff');
      wrap(m.desc, 42).slice(0, 3).forEach((l, k) => txt(l, 558, y + 62 + k * 22, 18, locked && !on ? '#3d4a3c' : '#c8e0c4', 'left', 'normal'));
    });
    const info = locked
      ? 'You are in a room. Leave the room to change the map or mode.'
      : 'Hosting a room uses the map and mode selected here. Joining a room uses the host\'s.';
    wrap(info, 80).forEach((l, k) => txt(l, 16, 478 + k * 24, 20, '#ffd23f', 'left', 'normal'));
    const cur = st.maps.find((m) => m.id === st.mapId), curM = st.modes.find((m) => m.id === st.modeId);
    txt(`NOW PLAYING: ${cur ? cur.name : ''}  -  ${curM ? curM.name : ''}`, 16, 548, 22, '#6bdc6b');
  }

  function draw() {
    const st = api.state();
    buttons = [];
    const online = st.status === 'online';
    g.fillStyle = '#0d1a0c';
    g.fillRect(0, 0, W, H);
    // page content first (so header buttons are checked last-added => first? keep order: header last-added wins overlap, none overlap)
    if (S.page === 'net') pageNet(st, online);
    else if (S.page === 'style') pageStyle(st);
    else pageMaps(st);
    header(st, online);
    if (S.page !== 'net') {
      round(16, 584, 992, 44, 10); g.fillStyle = '#132a12'; g.fill();
      txt(S.msg || 'Poke the screen with your fist.', 30, 614, 20, S.msg ? '#ffd23f' : '#7fa07a', 'left', 'normal');
    }
    tex.needsUpdate = true;
  }

  T.press = (u, v) => {
    const x = u * W, y = v * H;
    for (let i = buttons.length - 1; i >= 0; i--) {
      const b = buttons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        b.act(x, y);
        T.dirty = true;
        return true;
      }
    }
    return false;
  };
  T.tick = (dt) => {
    if (S.msgT > 0) { S.msgT -= dt; if (S.msgT <= 0) { S.msg = ''; T.dirty = true; } }
    if (T.dirty) { T.dirty = false; draw(); }
  };
  draw();
  return T;
}
