// A stand-in for PeerJS that sends everything through serve.py's WebSocket relay instead of connecting the players'
// browsers directly. Used when the page was loaded from serve.py (it answers /relay-info): networks that block
// peer-to-peer connections (public / apartment Wi-Fi, some mobile data) still allow this ordinary web traffic.
// It mirrors the parts of the PeerJS API online.js uses: new RelayPeer(id?), on('open' | 'connection' | 'error'),
// connect(id, { label }), destroy(); connections: peer, label, open, send(), close(), on('open' | 'data' | 'close').
class Emitter {
  constructor() { this.h = {}; }
  on(e, f) { (this.h[e] = this.h[e] || []).push(f); return this; }
  emit(e, ...a) { for (const f of this.h[e] || []) f(...a); }
}
class RelayConn extends Emitter {
  constructor(p, peer, label) { super(); this.p = p; this.peer = peer; this.label = label; this.open = false; }
  send(d) { if (this.open) this.p.out({ t: 'data', to: this.peer, label: this.label, d }); }
  close() { if (!this.open) return; this.open = false; this.p.out({ t: 'close', to: this.peer, label: this.label }); this.p.conns.delete(this.p.key(this.peer, this.label)); this.emit('close'); }
}
export class RelayPeer extends Emitter {
  constructor(id) {
    super(); this.conns = new Map(); this.dead = false;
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
      case 'accepted': if (c) { c.open = true; c.emit('open'); } break;
      case 'data': if (c) c.emit('data', m.d); break;
      case 'close': if (c) { c.open = false; this.conns.delete(this.key(m.from, m.label)); c.emit('close'); } break;
    }
  }
  connect(id, o) { const c = new RelayConn(this, id, o.label); this.conns.set(this.key(id, o.label), c); this.out({ t: 'connect', to: id, label: o.label }); return c; }
  destroy() { this.dead = true; try { this.ws.close(); } catch (e) {} }
}
// Whether this page came from serve.py (so online play can go through its relay)
export let RELAY = false;
fetch('relay-info', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => { RELAY = !!(j && j.relay); }).catch(() => {});
