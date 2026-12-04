// Melee's streamed music (.hps, " HALPST"), decoded in the browser: the files stay as the game has them.
// Layout: sample rate (+0x8) and channel count (+0xC), then 0x38 bytes a channel (its end address at +0x8, its 16 DSP ADPCM coefficients at
// +0x10, then gain, the first predictor / scale and history at +0x30). Blocks from 0x80: a 0x20 header (data bytes, last nibble, next block's offset, then for each channel its
// predictor / scale and two history samples), then channel 0's data, then channel 1's. The last block's "next" points
// back at the block the song loops from (or is -1: no loop), so the intro is everything before that block.
export function decodeHps(ab, ac) {
  const v = new DataView(ab), rate = v.getUint32(8), nch = v.getUint32(12);
  const coef = []; for (let c = 0; c < nch; c++) { const k = []; for (let i = 0; i < 16; i++) k.push(v.getInt16(0x10 + 0x38 * c + 0x10 + i * 2)); coef.push(k); }
  const blocks = [], seen = new Set(); let p = 0x80, loopAt = -1;
  while (p !== 0xffffffff && p < ab.byteLength) {
    if (seen.has(p)) { loopAt = p; break; }
    seen.add(p); blocks.push(p); p = v.getUint32(p + 8);
  }
  const nib = b => v.getUint32(b + 4) + 1, count = n => n - 2 * Math.ceil(n / 16);   // samples in n nibbles (each 16-nibble frame has a header byte)
  let total = 0, loopStart = -1;
  for (const b of blocks) { if (b === loopAt) loopStart = total; total += count(nib(b)); }
  const buf = ac.createBuffer(nch, total, rate), bytes = new Uint8Array(ab);
  for (let c = 0; c < nch; c++) {
    const out = buf.getChannelData(c), k = coef[c]; let o = 0;
    for (const b of blocks) {
      const size = v.getUint32(b), half = size / nch, d = b + 0x20 + half * c, n = nib(b);
      let h1 = v.getInt16(b + 0xC + 8 * c + 2), h2 = v.getInt16(b + 0xC + 8 * c + 4), sc = 1, c1 = 0, c2 = 0;
      for (let i = 0; i < n; i++) {
        if (i % 16 === 0) { const hd = bytes[d + (i >> 1)]; sc = 1 << (hd & 15); c1 = k[(hd >> 4) * 2]; c2 = k[(hd >> 4) * 2 + 1]; i++; continue; }
        let x = (bytes[d + (i >> 1)] >> (i & 1 ? 0 : 4)) & 15; if (x >= 8) x -= 16;
        let s = (x * sc * 2048 + c1 * h1 + c2 * h2 + 1024) >> 11; s = s < -32768 ? -32768 : s > 32767 ? 32767 : s;
        out[o++] = s / 32768; h2 = h1; h1 = s;
      }
    }
  }
  return { buffer: buf, loopStart: loopStart >= 0 ? loopStart / rate : null };
}
