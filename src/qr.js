const QR = (() => {
  const EC = [0, [7, 1, 19, 0, 0], [10, 1, 34, 0, 0], [15, 1, 55, 0, 0], [20, 1, 80, 0, 0], [26, 1, 108, 0, 0], [18, 2, 68, 0, 0], [20, 2, 78, 0, 0], [24, 2, 97, 0, 0], [30, 2, 116, 0, 0], [18, 2, 68, 2, 69]];
  const ALIGN = [0, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const EXP = new Array(512), LOG = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  const rsGen = (n) => { let g = [1]; for (let i = 0; i < n; i++) { const ng = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= mul(g[j], EXP[i]); } g = ng; } return g; };
  const rsEc = (data, n) => { const g = rsGen(n), r = new Array(n).fill(0); for (const d of data) { const k = d ^ r.shift(); r.push(0); for (let j = 0; j < n; j++) r[j] ^= mul(g[j + 1], k); } return r; };
  const MASKS = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];
  const fmt = (m) => { const d = (1 << 3) | m; let rem = d; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537); return ((d << 10) | rem) ^ 0x5412; };
  function encode(text, force) {
    const bytes = [...new TextEncoder().encode(text)];
    let v = 1; for (; v <= 10; v++) { const e = EC[v]; if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= (e[1] * e[2] + e[3] * e[4]) * 8) break; }
    if (v > 10) return null;
    const [ecn, b1, d1, b2, d2] = EC[v], cap = b1 * d1 + b2 * d2, bits = [];
    const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16); for (const b of bytes) put(b, 8);
    for (let i = 0; i < 4 && bits.length < cap * 8; i++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    for (let p = 0; data.length < cap; p++) data.push(p % 2 ? 0x11 : 0xec);
    const blocks = []; for (let i = 0, off = 0; i < b1 + b2; i++) { const n = i < b1 ? d1 : d2, d = data.slice(off, off + n); off += n; blocks.push({ d, e: rsEc(d, ecn) }); }
    const out = [];
    for (let i = 0; i < Math.max(d1, d2); i++) for (const b of blocks) if (i < b.d.length) out.push(b.d[i]);
    for (let i = 0; i < ecn; i++) for (const b of blocks) out.push(b.e[i]);
    const N = 17 + 4 * v, M = Array.from({ length: N }, () => new Array(N).fill(false)), F = Array.from({ length: N }, () => new Array(N).fill(false));
    const set = (r, c, val) => { M[r][c] = val; F[r][c] = true; };
    for (const [r0, c0] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) { const r = r0 + i, c = c0 + j; if (r < 0 || c < 0 || r >= N || c >= N) continue; set(r, c, i >= 0 && i <= 6 && j >= 0 && j <= 6 && (i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4))); }
    for (let i = 8; i < N - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const al = ALIGN[v], lastA = al[al.length - 1];
    for (const r of al) for (const c of al) { if ((r === 6 && (c === 6 || c === lastA)) || (r === lastA && c === 6)) continue; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1); }
    for (let i = 0; i < 9; i++) { if (!F[8][i]) set(8, i, false); if (!F[i][8]) set(i, 8, false); }
    for (let i = 0; i < 8; i++) { if (!F[8][N - 1 - i]) set(8, N - 1 - i, false); if (!F[N - 1 - i][8]) set(N - 1 - i, 8, false); }
    set(N - 8, 8, true);
    if (v >= 7) { let rem = v; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25); const vb = (v << 12) | rem; for (let i = 0; i < 18; i++) { const bit = ((vb >> i) & 1) === 1, a = N - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, bit); set(b, a, bit); } }
    for (let right = N - 1, k = 0; right >= 1; right -= 2) { if (right === 6) right = 5; for (let vert = 0; vert < N; vert++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? N - 1 - vert : vert; if (!F[y][x]) { M[y][x] = k < out.length * 8 && ((out[k >> 3] >> (7 - (k & 7))) & 1) === 1; k++; } } }
    const build = (m) => { const G = M.map((row, r) => row.map((x, c) => (F[r][c] ? x : x !== MASKS[m](r, c)))); const fb = fmt(m), bit = (i) => ((fb >> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) G[i][8] = bit(i); G[7][8] = bit(6); G[8][8] = bit(7); G[8][7] = bit(8); for (let i = 9; i < 15; i++) G[8][14 - i] = bit(i);
      for (let i = 0; i < 8; i++) G[8][N - 1 - i] = bit(i); for (let i = 8; i < 15; i++) G[N - 15 + i][8] = bit(i); G[N - 8][8] = true; return G; };
    const penalty = (G) => { let p = 0;
      for (let pass = 0; pass < 2; pass++) for (let a = 0; a < N; a++) { let run = 1; for (let b = 1; b <= N; b++) { const cur = b < N ? (pass ? G[b][a] : G[a][b]) : null; if (cur === (pass ? G[b - 1][a] : G[a][b - 1])) run++; else { if (run >= 5) p += run - 2; run = 1; } } }
      for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) { const x = G[r][c]; if (x === G[r][c + 1] && x === G[r + 1][c] && x === G[r + 1][c + 1]) p += 3; }
      const pat = [true, false, true, true, true, false, true];
      for (let a = 0; a < N; a++) for (let b = 0; b + 7 <= N; b++) for (const pass of [0, 1]) { const at = (i) => (pass ? G[i][a] : G[a][i]); let ok = true; for (let i = 0; i < 7 && ok; i++) ok = at(b + i) === pat[i]; if (!ok) continue;
        const light = (i0, i1) => { for (let i = i0; i < i1; i++) if (i >= 0 && i < N && at(i)) return false; return true; }; if (light(b - 4, b) || light(b + 7, b + 11)) p += 40; }
      let dark = 0; for (const row of G) for (const x of row) if (x) dark++; return p + Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N)) * 10; };
    let best = null; for (let m = 0; m < 8; m++) { if (force != null && m !== force) continue; const G = build(m), pen = force != null ? 0 : penalty(G); if (!best || pen < best.pen) best = { G, pen, m }; }
    return { size: N, version: v, mask: best.m, mod: best.G };
  }
  return { encode };
})();
// One QR code as an SVG: dark modules on white with a quiet zone, the same in dark and light themes so phones read it.
function qrSvg(text) {
  const q = QR.encode(text); if (!q) return null;
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), N = q.size;
  svg.setAttribute('viewBox', `-4 -4 ${N + 8} ${N + 8}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR code for this documentation page'); svg.setAttribute('shape-rendering', 'crispEdges');
  const bg = document.createElementNS(NS, 'rect'); for (const [k, v] of [['x', -4], ['y', -4], ['width', N + 8], ['height', N + 8], ['fill', '#ffffff']]) bg.setAttribute(k, v);
  let d = ''; q.mod.forEach((row, r) => row.forEach((on, c) => { if (on) d += `M${c} ${r}h1v1h-1z`; }));
  const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); path.setAttribute('fill', '#000000');
  svg.append(bg, path); return svg;
}