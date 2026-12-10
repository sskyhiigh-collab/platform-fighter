// Network readout for online matches (F9 shows / hides it; on by default). Once a second: ping to each other player
// (measured with ping/pong messages on the same channel as inputs, so it includes the relay and the receiving page's
// own delay), rollbacks per second with their average and deepest length, stalls (frames spent waiting for late
// inputs), frame advantage, simulation time per 60 Hz step (rollback re-runs included) and the longest gap between
// rendered frames. Numbers turn red past what the game can hide.
import { NET } from './net.js';
import { RB, DELAY, MAX_RB } from './session.js';
import { AU, SNAP_EVERY } from './authority.js';

const rtt = new Map();   // slot -> last round trip in ms
let el = null, shown = localStorage.getItem('netStats') !== '0';
let lastSec = 0, lastPing = 0, prev = { rb: 0, rs: 0, st: 0 };
let auPrev = { n: 0, r: 0, h: 0 };
let simSum = 0, simMax = 0, simN = 0, gapMax = 0, lastFrame = 0;

function box() {
  if (el) return el;
  el = document.createElement('div');
  el.id = 'netStats';
  el.style.cssText = 'position:fixed;top:8px;right:8px;z-index:50;pointer-events:none;font:12px/1.35 ui-monospace,Consolas,monospace;'
    + 'color:#dfe8ff;background:var(--hud-bg,rgba(6,10,34,.82));border:1px solid var(--hud-edge,#2f63ff);border-radius:6px;padding:5px 8px;white-space:pre';
  document.body.appendChild(el);
  return el;
}
addEventListener('keydown', e => {
  if (e.key !== 'F9' || !NET.on) return;
  e.preventDefault(); shown = !shown; localStorage.setItem('netStats', shown ? '1' : '0');
  if (el) el.hidden = !shown;
});

// Ping / pong (online.js handle())
export function nsPing(m) { NET.send({ t: 'pong', ts: m.ts, to: m.from }, true); }
export function nsPong(m) { if (m.to === NET.me) rtt.set(m.from, Math.round(performance.now() - m.ts)); }

// Time spent in one rbTick (online.js onlineTick)
export function nsSim(ms) { simSum += ms; simN++; if (ms > simMax) simMax = ms; }

// Once per rendered frame (online.js onlineFrame)
export function nsFrame(now) {
  if (lastFrame) gapMax = Math.max(gapMax, now - lastFrame);
  lastFrame = now;
  const live = NET.phase === 'match';
  if (!live) { if (el) el.hidden = true; return; }
  if (now - lastPing > 1000) {
    lastPing = now;
    if (NET.host) { for (let s = 1; s < NET.players.length; s++) if (NET.players[s]) NET.send({ t: 'ping', ts: now, to: s }, true); }
    else NET.send({ t: 'ping', ts: now, to: 0 }, true);
  }
  if (now - lastSec < 1000) return;
  const dt = lastSec ? (now - lastSec) / 1000 : 1; lastSec = now;
  if (RB.rollbacks < prev.rb || RB.stalls < prev.st) prev = { rb: 0, rs: 0, st: 0 };   // a new match reset the counters
  const rb = RB.rollbacks - prev.rb, rs = RB.resimmed - prev.rs, st = RB.stalls - prev.st;
  prev = { rb: RB.rollbacks, rs: RB.resimmed, st: RB.stalls };
  const deep = RB.maxRb; RB.maxRb = 0;
  const avg = simN ? simSum / simN : 0;
  const bad = (v, lim) => v > lim ? `<span style="color:var(--bad,#ff5a4a)">${v}</span>` : `${v}`;
  const link = s => NET.link ? NET.link(NET.host ? s : 0) : '?';
  const pings = [...rtt].filter(([s]) => NET.players[s]).map(([s, ms]) => `P${s + 1} ${bad(ms, 120)} ms ${link(s) === 'direct' ? 'direct' : '<span style="color:var(--gold,#ffe03a)">relay</span>'}`).join('  ') || '...';
  const b = box(); b.hidden = !shown;
  if (AU.on) {   // host-authoritative Arena (authority.js)
    if (AU.snaps < auPrev.n || AU.held < auPrev.h) auPrev = { n: 0, r: 0, h: 0 };
    const sn = AU.snaps - auPrev.n, rp = AU.replayed - auPrev.r, hl = AU.held - auPrev.h;
    auPrev = { n: AU.snaps, r: AU.replayed, h: AU.held };
    const deepR = AU.maxReplay, corr = AU.corr; AU.maxReplay = 0; AU.corr = 0;
    b.innerHTML = [
      `ping  ${pings}`,
      NET.host ? `host  snapshots ${60 / SNAP_EVERY}/s   ${(AU.bytes / 1024).toFixed(1)} KB each   input queue ${bad(AU.buf, 4)}   late ${bad(Math.round(hl / dt), 6)}/s   dropped ${AU.skip}`
        : `snapshots  ${Math.round(sn / dt)}/s   replay avg ${sn ? (rp / sn).toFixed(1) : '0'}   deepest ${bad(deepR, 20)} f   moved ${bad(+corr.toFixed(2), 0.5)} m`,
      `sim  ${avg.toFixed(2)} ms avg   ${bad(+simMax.toFixed(1), 8)} max   frame gap ${bad(Math.round(gapMax), 34)} ms`,
    ].join('\n');
    simSum = simMax = simN = 0; gapMax = 0;
    return;
  }
  b.innerHTML = [
    `ping  ${pings}`,
    `rollbacks  ${bad(Math.round(rb / dt), 30)}/s   avg ${rb ? (rs / rb).toFixed(1) : '0'}   deepest ${bad(deep, MAX_RB - 2)} / ${MAX_RB} f`,
    `stalls  ${bad(Math.round(st / dt), 2)}/s   advantage ${RB.adv} f   delay ${DELAY} f`,
    `sim  ${avg.toFixed(2)} ms avg   ${bad(+simMax.toFixed(1), 8)} max   frame gap ${bad(Math.round(gapMax), 34)} ms`,
    RB.desync >= 0 ? `<span style="color:var(--bad,#ff5a4a)">desync at frame ${RB.desync}${RB.syncs ? ` (host syncs ${RB.syncs})` : ''}</span>` : '',
  ].filter(Boolean).join('\n');
  simSum = simMax = simN = 0; gapMax = 0;
}
