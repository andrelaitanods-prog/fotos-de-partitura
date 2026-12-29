/* Visão: acha o caderno aberto na foto, separa as duas páginas, endireita e limpa.
   Funções puras: imagem = {data: RGBA, width, height}. Pontos sempre normalizados (0..1).
   Seis pontos por foto: [cantoSupEsq, dobraSup, cantoSupDir, cantoInfDir, dobraInf, cantoInfEsq] */
(function (raiz) {
'use strict';
const lim = (x, a, b) => x < a ? a : x > b ? b : x;

function reduzir(img, lado) {
  const e = Math.min(1, lado / Math.max(img.width, img.height));
  if (e === 1) return img;
  const w = Math.round(img.width * e), h = Math.round(img.height * e);
  const o = new Uint8ClampedArray(w * h * 4), s = img.data;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * img.height / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * img.height / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * img.width / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * img.width / w));
      let r = 0, g = 0, b = 0, n = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
        const k = (j * img.width + i) * 4; r += s[k]; g += s[k + 1]; b += s[k + 2]; n++;
      }
      const k = (y * w + x) * 4; o[k] = r / n; o[k + 1] = g / n; o[k + 2] = b / n; o[k + 3] = 255;
    }
  }
  return { data: o, width: w, height: h };
}
function brilho(img) { // maior canal: papel colorido também conta como claro
  const n = img.width * img.height, o = new Uint8Array(n), d = img.data;
  for (let i = 0, k = 0; i < n; i++, k += 4) o[i] = Math.max(d[k], d[k + 1], d[k + 2]);
  return o;
}
function extremo(src, w, h, r, maior) { // máximo/mínimo em janela (van Herk): tempo não depende do raio
  const t = new Uint8Array(w * h), o = new Uint8Array(w * h), J = 2 * r + 1, tam = Math.max(w, h) + 4 * J;
  const L = new Uint8Array(tam), F = new Uint8Array(tam), G = new Uint8Array(tam), neutro = maior ? 0 : 255;
  const passo = (a, b, n, m, sx, sy) => {
    const T = Math.ceil((n + 2 * r) / J) * J;
    for (let j = 0; j < m; j++) {
      const off = j * sy;
      for (let i = 0; i < T; i++) L[i] = i >= r && i < n + r ? a[off + (i - r) * sx] : neutro;
      for (let i = 0; i < T; i++) { const c = L[i]; F[i] = i % J === 0 ? c : maior ? (c > F[i - 1] ? c : F[i - 1]) : (c < F[i - 1] ? c : F[i - 1]); }
      for (let i = T - 1; i >= 0; i--) { const c = L[i]; G[i] = i % J === J - 1 ? c : maior ? (c > G[i + 1] ? c : G[i + 1]) : (c < G[i + 1] ? c : G[i + 1]); }
      for (let i = 0; i < n; i++) { const p = G[i], q = F[i + 2 * r]; b[off + i * sx] = maior ? (p > q ? p : q) : (p < q ? p : q); }
    }
  };
  passo(src, t, w, h, 1, w); passo(t, o, h, w, w, 1);
  return o;
}
function componente(bin, w, h) { // maior mancha que passa pela região central
  const rot = new Int32Array(w * h), pilha = new Int32Array(w * h);
  let melhor = null, id = 0;
  for (let y = Math.floor(h * .3); y < h * .7; y += 3) for (let x = Math.floor(w * .3); x < w * .7; x += 3) {
    const s = y * w + x;
    if (!bin[s] || rot[s]) continue;
    id++; let n = 1, area = 0, borda = 0; pilha[0] = s; rot[s] = id;
    while (n) {
      const p = pilha[--n], px = p % w, py = (p / w) | 0; area++;
      if (px === 0 || py === 0 || px === w - 1 || py === h - 1) borda++;
      if (px > 0 && bin[p - 1] && !rot[p - 1]) { rot[p - 1] = id; pilha[n++] = p - 1; }
      if (px < w - 1 && bin[p + 1] && !rot[p + 1]) { rot[p + 1] = id; pilha[n++] = p + 1; }
      if (py > 0 && bin[p - w] && !rot[p - w]) { rot[p - w] = id; pilha[n++] = p - w; }
      if (py < h - 1 && bin[p + w] && !rot[p + w]) { rot[p + w] = id; pilha[n++] = p + w; }
    }
    if (!melhor || area > melhor.area) melhor = { id, area, borda };
  }
  if (!melhor) return null;
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = rot[i] === melhor.id ? 1 : 0;
  return { mascara: m, area: melhor.area, borda: melhor.borda };
}
const cruz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function envoltoria(m, w, h) {
  const p = [];
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (m[y * w + x]) { if (a < 0) a = x; b = x; }
    if (a >= 0) { p.push([a, y]); if (b !== a) p.push([b, y]); }
  }
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const meia = pts => { const s = []; for (const q of pts) { while (s.length > 1 && cruz(s[s.length - 2], s[s.length - 1], q) <= 0) s.pop(); s.push(q); } s.pop(); return s; };
  return meia(p).concat(meia(p.slice().reverse()));
}
function maiorQuad(c) { // quadrilátero de maior área com vértices na envoltória (sentido horário na tela)
  const n = c.length; if (n < 4) return null;
  let best = 0, q = null;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    let a = 0, ia = -1, b = 0, ib = -1;
    for (let k = i + 1; k < j; k++) { const v = Math.abs(cruz(c[i], c[j], c[k])); if (v > a) { a = v; ia = k; } }
    for (let k = j + 1; k < n + i; k++) { const v = Math.abs(cruz(c[i], c[j], c[k % n])); if (v > b) { b = v; ib = k % n; } }
    if (ia >= 0 && ib >= 0 && a + b > best) { best = a + b; q = [c[i], c[ia], c[j], c[ib]]; }
  }
  return q && { q, area: best / 2 };
}
// ---- homografia: quadrado unitário -> quadrilátero
function homografia(p) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}
function aplicar(H, u, v) { const z = H[6] * u + H[7] * v + 1; return [(H[0] * u + H[1] * v + H[2]) / z, (H[3] * u + H[4] * v + H[5]) / z]; }

function encaixe(m, w, h, q) { // interseção / união entre a mancha e o quadrilátero
  let a = 0; for (let i = 0; i < 4; i++) a += q[i][0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * q[i][1];
  const s = a < 0 ? -1 : 1, E = q.map((p, i) => { const r = q[(i + 1) % 4]; return [-(r[1] - p[1]) * s, (r[0] - p[0]) * s, ((r[1] - p[1]) * p[0] - (r[0] - p[0]) * p[1]) * s]; });
  let ii = 0, uu = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const d = E[0][0] * x + E[0][1] * y + E[0][2] >= 0 && E[1][0] * x + E[1][1] * y + E[1][2] >= 0 && E[2][0] * x + E[2][1] * y + E[2][2] >= 0 && E[3][0] * x + E[3][1] * y + E[3][2] >= 0;
    const c = m[y * w + x]; if (d && c) ii++; if (d || c) uu++;
  }
  return ii / (uu || 1);
}
function segmentar(peq, dica) {
  const w = peq.width, h = peq.height, L = Math.max(w, h);
  const r = Math.max(2, Math.round(L * .011));
  let b = brilho(peq);
  b = extremo(extremo(b, w, h, r, true), w, h, r, false); // apaga pautas e notas
  // barreira: contornos fortes separam o papel do que estiver claro ao lado (chão, reflexo)
  const barra = new Uint8Array(w * h);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x;
    if (Math.abs(b[i + 2] - b[i - 2]) + Math.abs(b[i + 2 * w] - b[i - 2 * w]) > 60) barra[i] = 1;
  }
  let best = null;
  const lados = q => q.map((p, i) => Math.hypot(p[0] - q[(i + 1) % 4][0], p[1] - q[(i + 1) % 4][1]));
  for (let t = dica ? dica - 8 : 50; t <= (dica ? dica + 8 : 235); t += dica ? 8 : 10) for (const [fa, usa] of [[.008, 0], [.022, 0], [.012, 1]]) {
    let bin = new Uint8Array(w * h);
    for (let i = 0; i < bin.length; i++) bin[i] = b[i] > t && !(usa && barra[i]) ? 1 : 0;
    const ab = Math.max(2, Math.round(L * fa));
    const ero = extremo(bin, w, h, ab, false);
    const c = componente(ero, w, h); // separa manchas ligadas por pontes finas
    if (!c) continue;
    const cresc = extremo(c.mascara, w, h, ab, true);
    let area = 0; for (let i = 0; i < bin.length; i++) { cresc[i] = cresc[i] && bin[i]; area += cresc[i]; }
    const fr = area / (w * h);
    if (fr < .06 || fr > .93) continue;
    if (best && Math.sqrt(fr) < best.nota) continue; // nem perfeito ganharia
    const m = maiorQuad(envoltoria(cresc, w, h));
    if (!m) continue;
    const enc = encaixe(cresc, w, h, m.q), l = lados(m.q);
    const par = Math.min(l[0] / l[2], l[2] / l[0]) * Math.min(l[1] / l[3], l[3] / l[1]);
    const toca = c.borda / (w + h);
    const nota = Math.pow(enc, 6) * Math.sqrt(fr) * Math.sqrt(par) * (toca > .15 ? .15 : 1 - toca * 3);
    if (!best || nota > best.nota) best = { nota, enc, t, fa, mascara: cresc, quad: m.q, w, h, fr };
  }
  return best;
}
// Ordena para que o lado comprido fique na horizontal (caderno aberto) e o topo no topo da foto
function ordenar(q, larguraLonga) {
  let a = 0; for (let i = 0; i < 4; i++) { const p = q[i], s = q[(i + 1) % 4]; a += p[0] * s[1] - s[0] * p[1]; }
  if (a < 0) q = q.slice().reverse();
  let k = 0, m = 1e9; q.forEach((p, i) => { if (p[0] + p[1] < m) { m = p[0] + p[1]; k = i; } });
  q = [0, 1, 2, 3].map(i => q[(i + k) % 4]);
  const d = (i, j) => Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]);
  // foto em pé: o topo das páginas fica à direita (caderno girado no sentido horário)
  if (larguraLonga && d(0, 3) + d(1, 2) > d(0, 1) + d(3, 2)) q = [q[1], q[2], q[3], q[0]];
  return q;
}
function amostra(a, w, h, x, y) {
  x = lim(x, 0, w - 1.001); y = lim(y, 0, h - 1.001);
  const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * w + i;
  return (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + w] * (1 - fx) + a[k + w + 1] * fx) * fy;
}
// Distância entre a borda real do papel e a reta que liga os cantos
function perfil(seg, H, baixo) {
  const N = 80, o = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N; let v = .35, achou = null;
    while (v > -.25) {
      const [x, y] = aplicar(H, u, baixo ? 1 - v : v), xi = Math.round(x), yi = Math.round(y);
      if (xi < 0 || yi < 0 || xi >= seg.w || yi >= seg.h || !seg.mascara[yi * seg.w + xi]) { achou = v; break; }
      v -= .004;
    }
    o.push(achou === null || achou > .3 ? null : (baixo ? -achou : achou));
  }
  return o;
}
function acharDobra(peq, seg, q) {
  const H = homografia(q), W = 400, A = 100, w = peq.width, h = peq.height;
  const topo = perfil(seg, H, false), base = perfil(seg, H, true);
  const em = (p, u) => { const v = p[Math.round(u * 80)]; return v === null ? 0 : v; };
  const L = new Float32Array(w * h), d = peq.data;
  for (let i = 0; i < L.length; i++) L[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  const g = new Float32Array(W * A), lin = new Float32Array(W);
  for (let j = 0; j < A; j++) {
    const v = .04 + .92 * j / (A - 1);
    for (let i = 0; i < W; i++) { const p = aplicar(H, i / W, v); lin[i] = amostra(L, w, h, p[0], p[1]); }
    for (let i = 3; i < W - 3; i++) {
      const lado = Math.abs(lin[i + 2] - lin[i - 2]), vale = Math.max(0, (lin[i - 3] + lin[i + 3]) / 2 - lin[i]) * 1.5;
      g[j * W + i] = Math.min(10, Math.max(lado, vale));
    }
  }
  let best = null;
  for (let a = Math.round(W * .4); a <= W * .6; a++) for (let b = Math.max(Math.round(W * .4), a - 14); b <= Math.min(W * .6, a + 14); b++) {
    let s = 0; for (let j = 0; j < A; j++) s += g[j * W + Math.round(a + (b - a) * j / (A - 1))];
    const u = (a + b) / 2 / W, nota = s / A - Math.pow((u - .49) / .03, 2) * 1.2 - Math.abs(a - b) * .05;
    if (!best || nota > best.nota) best = { nota, a: a / W, b: b / W };
  }
  return [aplicar(H, best.a, em(topo, best.a)), aplicar(H, best.b, 1 + em(base, best.b))];
}
/* Acha o caderno. duas=true: caderno aberto, com dobra no meio. Devolve null se não achar. */
function detectar(img, duas, lado, dica) {
  const peq = reduzir(img, lado || 480);
  let seg = dica ? segmentar(peq, dica) : null;
  if (!seg || seg.enc < .9) seg = segmentar(peq);
  if (!seg || seg.enc < .8) return null;
  const q = ordenar(seg.quad, duas), n = p => [p[0] / (peq.width - 1), p[1] / (peq.height - 1)];
  const d = duas ? acharDobra(peq, seg, q) : [[(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2], [(q[3][0] + q[2][0]) / 2, (q[3][1] + q[2][1]) / 2]];
  return { pontos: [q[0], d[0], q[1], q[2], d[1], q[3]].map(n), confianca: seg.enc, area: seg.fr, seg };
}
function ajustarCurva(p) { // d(u) = u(1-u)(a + b u + c u²), por mínimos quadrados, em duas passadas
  let c = [0, 0, 0], corte = 1;
  for (let vez = 0; vez < 3; vez++) {
    const M = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]; let n = 0;
    p.forEach((y, i) => {
      const u = i / (p.length - 1); if (y === null || u < .03 || u > .97) return;
      const k = u * (1 - u), f = [k, k * u, k * u * u];
      if (vez && Math.abs(f[0] * c[0] + f[1] * c[1] + f[2] * c[2] - y) > corte) return;
      n++; for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) M[a][b] += f[a] * f[b]; M[a][3] += f[a] * y; }
    });
    if (n < 30) return [0, 0, 0];
    for (let a = 0; a < 3; a++) M[a][a] += 1e-6;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) { const f = M[b][a] / M[a][a]; for (let k = a; k < 4; k++) M[b][k] -= f * M[a][k]; }
    c = [0, 1, 2].map(a => M[a][3] / M[a][a]); corte = .015;
  }
  for (let u = 0; u <= 1; u += .1) if (Math.abs(u * (1 - u) * (c[0] + c[1] * u + c[2] * u * u)) > .15) return [0, 0, 0];
  return c;
}
/* Recorta e endireita. Devolve [página] ou [esquerda, direita], em RGBA. */
function recortar(img, pontos, duas, larguraMax) {
  const W = img.width, Hh = img.height, peq = reduzir(img, 560), seg = segmentar(peq);
  const P = pontos.map(p => [p[0] * (W - 1), p[1] * (Hh - 1)]);
  const quads = duas ? [[P[0], P[1], P[4], P[5]], [P[1], P[2], P[3], P[4]]] : [[P[0], P[2], P[3], P[5]]];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  return quads.map((q, lado) => {
    let ct = [0, 0, 0], cb = [0, 0, 0];
    if (seg) {
      const Hs = homografia(q.map(p => [p[0] * (peq.width - 1) / (W - 1), p[1] * (peq.height - 1) / (Hh - 1)]));
      ct = ajustarCurva(perfil(seg, Hs, false)); cb = ajustarCurva(perfil(seg, Hs, true));
    }
    const lw = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, lh = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
    const w = Math.round(lim(lw * 1.25, 600, larguraMax || 2400)), h = Math.round(w * lh / lw);
    const H = homografia(q), o = new Uint8ClampedArray(w * h * 4), s = img.data;
    const mx = .006, my = .008; // corta um fio da borda para não sobrar mesa
    const T = new Float32Array(w), B = new Float32Array(w), U = new Float32Array(w);
    const f = (c, u) => u * (1 - u) * (c[0] + c[1] * u + c[2] * u * u);
    for (let x = 0; x < w; x++) { const u = mx + (1 - 2 * mx) * x / (w - 1); U[x] = u; T[x] = f(ct, u); B[x] = f(cb, u); }
    for (let y = 0; y < h; y++) {
      const v0 = my + (1 - 2 * my) * y / (h - 1);
      for (let x = 0; x < w; x++) {
        const v = v0 + (1 - v0) * T[x] + v0 * B[x], u = U[x], z = H[6] * u + H[7] * v + 1;
        const px = lim((H[0] * u + H[1] * v + H[2]) / z, 0, W - 1.001), py = lim((H[3] * u + H[4] * v + H[5]) / z, 0, Hh - 1.001);
        const i = px | 0, j = py | 0, fx = px - i, fy = py - j, k = (j * W + i) * 4, k2 = k + W * 4, e = (y * w + x) * 4;
        const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
        o[e] = s[k] * a + s[k + 4] * b + s[k2] * c + s[k2 + 4] * d;
        o[e + 1] = s[k + 1] * a + s[k + 5] * b + s[k2 + 1] * c + s[k2 + 5] * d;
        o[e + 2] = s[k + 2] * a + s[k + 6] * b + s[k2 + 2] * c + s[k2 + 6] * d;
        o[e + 3] = 255;
      }
    }
    return { data: o, width: w, height: h };
  });
}
/* Deixa o papel branco e a tinta preta, tirando sombras e a cor do papel. */
function limpar(img) {
  const w = img.width, h = img.height, d = img.data, g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  const c = Math.max(12, Math.round(w / 45)), gw = Math.ceil(w / c), gh = Math.ceil(h / c);
  let f = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const hist = new Uint32Array(256); let n = 0;
    for (let j = y * c; j < Math.min(h, y * c + c); j += 2) for (let i = x * c; i < Math.min(w, x * c + c); i += 2) { hist[g[j * w + i] | 0]++; n++; }
    let s = 0, k = 255; while (k > 0 && (s += hist[k]) < n * .2) k--;
    f[y * gw + x] = k;
  }
  const viz = (a, fn) => { const o = new Float32Array(a.length); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const v = []; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) v.push(a[lim(y + j, 0, gh - 1) * gw + lim(x + i, 0, gw - 1)]); o[y * gw + x] = fn(v); } return o; };
  f = viz(f, v => v.sort((a, b) => a - b)[6]); f = viz(f, v => v.reduce((a, b) => a + b) / 9);
  const o = new Uint8ClampedArray(w * h * 4), hist = new Uint32Array(256), R = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let v = g[i];
    if (x > 1 && y > 1 && x < w - 2 && y < h - 2) v += 1.1 * (v - (g[i - 2] + g[i + 2] + g[i - 2 * w] + g[i + 2 * w]) / 4); // nitidez leve
    v /= Math.max(30, gw > 1 && gh > 1 ? amostra(f, gw, gh, (x + .5) / c - .5, (y + .5) / c - .5) : f[0]);
    R[i] = v; if (x > w * .03 && x < w * .97 && y > h * .04 && y < h * .96) hist[lim(v * 200, 0, 255) | 0]++;
  }
  // o preto se adapta à tinta da página: letra clara em papel colorido também fica legível
  let s = 0, k = 0; while (k < 255 && (s += hist[k]) < w * h * .01) k++;
  const lo = lim(k / 200, .2, .55), hi = .9;
  for (let i = 0; i < R.length; i++) {
    const t = lim((R[i] - lo) / (hi - lo), 0, 1);
    const e = i * 4; o[e] = o[e + 1] = o[e + 2] = t * 255; o[e + 3] = 255;
  }
  return { data: o, width: w, height: h };
}
/* Nitidez da página: quão abrupta é a passagem papel->tinta, no pior sentido
   (o tremor borra só numa direção). Medida como fração da largura da página. */
function nitidez(img, passo) {
  const w = img.width, h = img.height, d = img.data, k = passo || Math.max(1, Math.round(w / 1000));
  const hx = new Uint32Array(1024), hy = new Uint32Array(1024); let n = 0;
  const L = (x, y) => { const i = (y * w + x) * 4; return d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; };
  for (let y = Math.round(h * .08); y < h * .92; y += 2) for (let x = Math.round(w * .06); x < w * .94; x++) {
    const c = L(x, y), base = Math.max(40, c, L(x + k, y), L(x, y + k));
    hx[Math.min(1023, Math.abs(L(x + k, y) - c) / base * 1023 | 0)]++;
    hy[Math.min(1023, Math.abs(L(x, y + k) - c) / base * 1023 | 0)]++; n++;
  }
  const q = H => { let s = 0, i = 1023; while (i > 0 && (s += H[i]) < n * .004) i--; return i / 1023; };
  return Math.min(q(hx), q(hy));
}
/* Quanto da página já limpa é tinta: página vazia não serve para julgar tremor */
function tinta(limpa) { let n = 0; const d = limpa.data; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++; return n / (d.length / 4); }
/* Miolo de cada página [x, y, largura, altura] em pixels, para medir nitidez sem recortar tudo */
function miolos(pontos, duas, w, h) {
  return (duas ? [[0, 1, 4, 5], [1, 2, 3, 4]] : [[0, 2, 3, 5]]).map(q => {
    const x = q.map(i => pontos[i][0] * w), y = q.map(i => pontos[i][1] * h), l = Math.max(...x) - Math.min(...x), a = Math.max(...y) - Math.min(...y);
    const cw = Math.max(40, Math.round(l * .5)), ch = Math.max(40, Math.round(a * .5));
    return [Math.round(lim((Math.max(...x) + Math.min(...x) - cw) / 2, 0, w - cw)), Math.round(lim((Math.max(...y) + Math.min(...y) - ch) / 2, 0, h - ch)), cw, ch, Math.max(1, Math.round(Math.max(l, a) / 1000))];
  });
}
/* Miniatura da área do caderno, para reconhecer página repetida */
function digital(img, pontos) {
  const w = img.width, h = img.height, H = homografia([0, 2, 3, 5].map(i => [pontos[i][0] * (w - 1), pontos[i][1] * (h - 1)]));
  const A = 96, B = 40, L = new Float32Array(w * h), o = new Float32Array(A * B);
  for (let i = 0; i < L.length; i++) L[i] = img.data[i * 4 + 1];
  for (let y = 0; y < B; y++) for (let x = 0; x < A; x++) { const p = aplicar(H, .03 + .94 * x / (A - 1), .05 + .9 * y / (B - 1)); o[y * A + x] = amostra(L, w, h, p[0], p[1]); }
  const r = new Float32Array(A * B); // tira a iluminação: guarda só o desenho local
  for (let y = 0; y < B; y++) for (let x = 0; x < A; x++) { let s = 0, n = 0; for (let j = -3; j < 4; j++) for (let i = -3; i < 4; i++) { const a = x + i, b = y + j; if (a >= 0 && b >= 0 && a < A && b < B) { s += o[b * A + a]; n++; } } r[y * A + x] = o[y * A + x] - s / n; }
  return r;
}
function parecidas(a, b) {
  const A = 96, B = 40; let best = -1;
  for (let dy = -2; dy < 3; dy++) for (let dx = -2; dx < 3; dx++) {
    let ab = 0, aa = 0, bb = 0;
    for (let y = 3; y < B - 3; y++) for (let x = 3; x < A - 3; x++) { const p = a[y * A + x], q = b[(y + dy) * A + x + dx]; ab += p * q; aa += p * p; bb += q * q; }
    best = Math.max(best, ab / Math.sqrt(aa * bb + 1e-6));
  }
  return best;
}
raiz.Visao = { reduzir, detectar, recortar, limpar, nitidez, tinta, miolos, digital, parecidas };
})(typeof self !== 'undefined' ? self : globalThis);
