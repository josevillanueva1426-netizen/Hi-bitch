// Networking: WebSocket (rooms, presence, relay) + WebRTC mesh for voice chat.
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

export class Net {
  constructor(h) {
    this.h = h;
    this.ws = null;
    this.status = 'offline';
    this.room = null;
    this.peers = new Map(); // id -> { name, pc, q }
    this.want = false;
    this.stream = null;
    this.url = '';
    this.timer = 0;
  }
  static resolve(u) {
    if (u) return u;
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
  }
  setStatus(s) { this.status = s; this.h.onStatus && this.h.onStatus(s); }

  connect(url) {
    this.want = true;
    this.url = Net.resolve(url);
    clearTimeout(this.timer);
    this.open();
  }
  disconnect() {
    this.want = false;
    clearTimeout(this.timer);
    this.dropAll();
    if (this.ws) { const w = this.ws; this.ws = null; try { w.close(); } catch (e) {} }
    this.setStatus('offline');
  }
  open() {
    if (this.ws) { const old = this.ws; this.ws = null; try { old.close(); } catch (e) {} }
    this.setStatus('connecting');
    let ws;
    try { ws = new WebSocket(this.url); } catch (e) { this.setStatus('offline'); this.retry(); return; }
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.setStatus('online');
      const id = this.h.identity();
      this.send({ t: 'hello', id: id.id, name: id.name });
      this.h.onOpen && this.h.onOpen();
    };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      let m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      this.handle(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.dropAll();
      this.setStatus('offline');
      this.retry();
    };
    ws.onerror = () => {};
  }
  retry() {
    if (!this.want) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.open(), 4000);
  }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }

  host(map, mode) { this.send({ t: 'host', map, mode }); }
  join(room) { this.send({ t: 'join', room }); }
  leave() { this.send({ t: 'leave' }); this.dropAll(); }
  rename() { const id = this.h.identity(); this.send({ t: 'hello', id: id.id, name: id.name }); }
  sendState(o) { o.t = 'state'; this.send(o); }
  sendEv(o) { o.t = 'ev'; this.send(o); }
  queryFriends(codes) { this.send({ t: 'friends', codes }); }

  handle(m) {
    switch (m.t) {
      case 'joined':
        this.dropPeers();
        this.room = m.room;
        for (const p of m.peers) { this.peers.set(p.id, { name: p.name }); this.makePC(p.id, true); }
        this.h.onJoined && this.h.onJoined(m.room, m.peers, m.map, m.mode);
        break;
      case 'peer_join':
        this.peers.set(m.id, { name: m.name });
        this.h.onPeerJoin && this.h.onPeerJoin(m);
        break;
      case 'peer_leave':
        this.closePeer(m.id);
        this.peers.delete(m.id);
        this.h.onPeerLeave && this.h.onPeerLeave(m.id);
        break;
      case 'state': this.h.onState && this.h.onState(m.from, m); break;
      case 'ev': this.h.onEv && this.h.onEv(m.from, m); break;
      case 'sig': this.signal(m.from, m.d); break;
      case 'presence': this.h.onPresence && this.h.onPresence(m.list); break;
      case 'error': this.h.onError && this.h.onError(m.msg); break;
    }
  }

  /* ---------- voice (WebRTC) ---------- */
  setLocalStream(stream) {
    this.stream = stream;
    for (const [id, peer] of this.peers) {
      if (!peer.pc) continue;
      for (const t of stream.getAudioTracks()) peer.pc.addTrack(t, stream);
      this.offer(id);
    }
  }
  makePC(id, initiator) {
    const peer = this.peers.get(id) || {};
    this.peers.set(id, peer);
    if (peer.pc) return peer.pc;
    const pc = new RTCPeerConnection({ iceServers: ICE });
    peer.pc = pc;
    peer.q = [];
    if (this.stream) for (const t of this.stream.getAudioTracks()) pc.addTrack(t, this.stream);
    else pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.onicecandidate = (e) => { if (e.candidate) this.send({ t: 'sig', to: id, d: { c: e.candidate } }); };
    pc.ontrack = (e) => {
      const s = (e.streams && e.streams[0]) || new MediaStream([e.track]);
      this.h.onTrack && this.h.onTrack(id, s);
    };
    if (initiator) this.offer(id);
    return pc;
  }
  async offer(id) {
    const peer = this.peers.get(id);
    if (!peer || !peer.pc) return;
    try {
      const o = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(o);
      this.send({ t: 'sig', to: id, d: { s: peer.pc.localDescription } });
    } catch (e) { console.warn('offer failed', e); }
  }
  async signal(from, d) {
    if (!d) return;
    let peer = this.peers.get(from);
    if (!peer) { peer = {}; this.peers.set(from, peer); }
    if (!peer.pc) this.makePC(from, false);
    const pc = peer.pc;
    try {
      if (d.s) {
        await pc.setRemoteDescription(d.s);
        for (const c of peer.q || []) await pc.addIceCandidate(c);
        peer.q = [];
        if (d.s.type === 'offer') {
          const a = await pc.createAnswer();
          await pc.setLocalDescription(a);
          this.send({ t: 'sig', to: from, d: { s: pc.localDescription } });
        }
      } else if (d.c) {
        if (pc.remoteDescription) await pc.addIceCandidate(d.c);
        else (peer.q = peer.q || []).push(d.c);
      }
    } catch (e) { console.warn('signal error', e); }
  }
  closePeer(id) {
    const peer = this.peers.get(id);
    if (peer && peer.pc) { try { peer.pc.close(); } catch (e) {} peer.pc = null; }
    this.h.onTrackEnd && this.h.onTrackEnd(id);
  }
  dropPeers() {
    for (const id of [...this.peers.keys()]) this.closePeer(id);
    this.peers.clear();
  }
  dropAll() {
    const had = this.room;
    this.dropPeers();
    this.room = null;
    if (had) this.h.onLeft && this.h.onLeft();
  }
}
