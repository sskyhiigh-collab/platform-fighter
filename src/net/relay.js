// A stand-in for PeerJS that connects players through serve.py's WebSocket relay, then moves the unreliable channel
// to a direct WebRTC connection when the networks allow it (see 'Direct path' below). Used when the page was loaded from serve.py (it answers /relay-info): networks that block
// peer-to-peer connections (public / apartment Wi-Fi, some mobile data) still allow this ordinary web traffic.
// It mirrors the parts of the PeerJS API online.js uses: new RelayPeer(id?), on('open' | 'connection' | 'error'),
// connect(id, { label }), destroy(); connections: peer, label, open, send(), close(), on('open' | 'data' | 'close').
class Emitter {
  constructor() { this.h = {}; }
  on(e, f) { (this.h[e] = this.h[e] || []).push(f); return this; }
  emit(e, ...a) { for (const f of this.h[e] || []) f(...a); }
}
class RelayConn extends Emitter {
  constructor(p, peer, label) { super(); this.p = p; this.peer = peer; this.label = label; this.open = false; this.dc = null; }
  get direct() { return !!(this.dc && this.dc.readyState === 'open'); }
  send(d) {
    if (!this.open) return;
    if (this.direct) { try { this.dc.send(JSON.stringify(d)); return; } catch (e) {} }
    this.p.out({ t: 'data', to: this.peer, label: this.label, d });
  }
  close() { if (!this.open) return; this.open = false; this.p.out({ t: 'close', to: this.peer, label: this.label }); this.p.conns.delete(this.p.key(this.peer, this.label)); this.p.rtcClose(this.peer); this.emit('close'); }
}
// ---------- Direct path for the unreliable channel ----------
// Once a 'u' connection is open over the relay, the browsers try a direct WebRTC data channel for it (unordered, no
// resends: UDP-like, so a lost packet doesn't hold up the ones after it). Offers, answers and ICE candidates go through
// the relay ('rtc' messages; serve.py just passes them on). Until the channel opens, or if it never does (networks that
// block peer-to-peer), the 'u' traffic stays on the relay. Only 'u' moves: inputs and pings carry their own frame numbers
// and repeat until acknowledged, so order and loss don't matter; 'r' (lobby, start, corrections) stays on the relay, in order.
const RTC_CFG = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
export class RelayPeer extends Emitter {
  constructor(id) {
    super(); this.conns = new Map(); this.rtcs = new Map(); this.dead = false;
    const dir = location.pathname.replace(/[^/]*$/, '');
    this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + dir + 'relay');
    this.ws.onopen = () => this.out({ t: 'hello', id: typeof id === 'string' ? id : null });
    this.ws.onmessage = e => this.msg(JSON.parse(e.data));
    this.ws.onclose = () => {
      for (const c of this.conns.values()) if (c.open) { c.open = false; c.emit('close'); }
      this.conns.clear();
      if (!this.dead) this.emit('error', { type: 'network' });
    };
  }
  key(p, l) { return p + '|' + l; }
  out(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  msg(m) {
    const c = m.from != null ? this.conns.get(this.key(m.from, m.label)) : null;
    switch (m.t) {
      case 'welcome': this.id = m.id; this.emit('open', m.id); break;
      case 'error': this.emit('error', { type: m.type }); break;
      case 'connection': {   // someone connected to us: their side of it
        const n = new RelayConn(this, m.from, m.label); this.conns.set(this.key(m.from, m.label), n);
        this.emit('connection', n); n.open = true; setTimeout(() => n.emit('open'), 0);
        break;
      }
      case 'accepted': if (c) { c.open = true; c.emit('open'); if (m.label === 'u') this.rtcOffer(m.from); } break;
      case 'data': if (m.label === 'rtc') this.rtcMsg(m.from, m.d); else if (c) c.emit('data', m.d); break;
      case 'close': if (c) { c.open = false; this.conns.delete(this.key(m.from, m.label)); this.rtcClose(m.from); c.emit('close'); } break;
    }
  }
  connect(id, o) { const c = new RelayConn(this, id, o.label); this.conns.set(this.key(id, o.label), c); this.out({ t: 'connect', to: id, label: o.label }); return c; }
  destroy() { this.dead = true; for (const id of [...this.rtcs.keys()]) this.rtcClose(id); try { this.ws.close(); } catch (e) {} }
  // WebRTC: one RTCPeerConnection per other browser; the side that connected makes the offer
  rtcNew(id) {
    if (typeof RTCPeerConnection === 'undefined') return null;
    this.rtcClose(id);
    const pc = new RTCPeerConnection(RTC_CFG), r = { pc, ice: [], remote: false };
    this.rtcs.set(id, r);
    pc.onicecandidate = e => { if (e.candidate) this.out({ t: 'data', to: id, label: 'rtc', d: { c: e.candidate.toJSON() } }); };
    pc.ondatachannel = e => this.rtcAttach(id, e.channel);
    return r;
  }
  rtcAttach(id, dc) {
    dc.onopen = () => { const c = this.conns.get(this.key(id, 'u')); if (c) c.dc = dc; else dc.close(); };
    dc.onmessage = e => { const c = this.conns.get(this.key(id, 'u')); if (c && c.open) { let d; try { d = JSON.parse(e.data); } catch (x) { return; } c.emit('data', d); } };
    dc.onclose = () => { const c = this.conns.get(this.key(id, 'u')); if (c && c.dc === dc) c.dc = null; };   // back to the relay
  }
  async rtcOffer(id) {
    const r = this.rtcNew(id); if (!r) return;
    try {
      this.rtcAttach(id, r.pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
      await r.pc.setLocalDescription(await r.pc.createOffer());
      this.out({ t: 'data', to: id, label: 'rtc', d: { sdp: r.pc.localDescription.toJSON() } });
    } catch (e) { this.rtcClose(id); }
  }
  async rtcMsg(id, d) {
    if (!d) return;
    try {
      if (d.sdp && d.sdp.type === 'offer') {
        const r = this.rtcNew(id); if (!r) return;
        await r.pc.setRemoteDescription(d.sdp); r.remote = true;
        for (const c of r.ice.splice(0)) await r.pc.addIceCandidate(c);
        await r.pc.setLocalDescription(await r.pc.createAnswer());
        this.out({ t: 'data', to: id, label: 'rtc', d: { sdp: r.pc.localDescription.toJSON() } });
      } else if (d.sdp && d.sdp.type === 'answer') {
        const r = this.rtcs.get(id); if (!r) return;
        await r.pc.setRemoteDescription(d.sdp); r.remote = true;
        for (const c of r.ice.splice(0)) await r.pc.addIceCandidate(c);
      } else if (d.c) {
        const r = this.rtcs.get(id); if (!r) return;
        if (r.remote) await r.pc.addIceCandidate(d.c); else r.ice.push(d.c);
      }
    } catch (e) { /* a failed handshake just leaves this player on the relay */ }
  }
  rtcClose(id) {
    const r = this.rtcs.get(id); if (!r) return;
    this.rtcs.delete(id); try { r.pc.close(); } catch (e) {}
    const c = this.conns.get(this.key(id, 'u')); if (c) c.dc = null;
  }
}
// Whether this page came from serve.py (so online play can go through its relay)
export let RELAY = false;
fetch('relay-info', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => { RELAY = !!(j && j.relay); }).catch(() => {});
