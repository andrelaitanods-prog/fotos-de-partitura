importScripts('visao.js');
const V = self.Visao;
const tela = (w, h) => { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d', { willReadFrequently: true })]; };
async function abrir(blob) {
  const b = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const e = Math.min(1, 4600 / Math.max(b.width, b.height)), w = Math.round(b.width * e), h = Math.round(b.height * e);
  const [, x] = tela(w, h); x.drawImage(b, 0, 0, w, h); b.close();
  return x.getImageData(0, 0, w, h);
}
async function jpeg(img, q, larg) {
  let [c, x] = tela(img.width, img.height);
  x.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  if (larg && larg < img.width) { const [c2, x2] = tela(larg, Math.round(img.height * larg / img.width)); x2.imageSmoothingQuality = 'high'; x2.drawImage(c, 0, 0, c2.width, c2.height); c = c2; }
  return { blob: await c.convertToBlob({ type: 'image/jpeg', quality: q }), w: c.width, h: c.height };
}
// gira a leitura sem mexer na foto: só muda qual canto é o primeiro
function girar(p, duas, vezes) {
  for (let i = 0; i < (vezes || 0) % (duas ? 2 : 4); i++) {
    if (duas) p = [p[3], p[4], p[5], p[0], p[1], p[2]];
    else { const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], q = [p[5], p[0], p[2], p[3]]; p = [q[0], m(q[0], q[1]), q[1], q[2], m(q[2], q[3]), q[3]]; }
  }
  return p;
}
const PADRAO = [[.06, .1], [.5, .1], [.94, .1], [.94, .9], [.5, .9], [.06, .9]];
const acoes = {
  detectar({ img, duas, dica, giro }) {
    const d = V.detectar(img, duas, 300, dica);
    if (!d) return null;
    const p = girar(d.pontos, duas, giro);
    return { pontos: p, dica: d.seg.t, digital: V.digital(img, p) };
  },
  async nitidezFoto({ blob, pontos, duas }) { // compara fotos da mesma sequência: vale a página menos nítida
    const b = await createImageBitmap(blob, { imageOrientation: 'from-image' }); let pior = 1;
    for (const [x, y, w, h, k] of V.miolos(pontos, duas, b.width, b.height)) { const [, c] = tela(w, h); c.drawImage(b, x, y, w, h, 0, 0, w, h); pior = Math.min(pior, V.nitidez(c.getImageData(0, 0, w, h), k)); }
    b.close(); return pior;
  },
  async processar({ blob, pontos, duas, giro, filtro }) {
    const img = await abrir(blob); let achou = true, p = pontos;
    if (!p) { const d = V.detectar(img, duas); achou = !!d; p = girar(d ? d.pontos : PADRAO, duas, giro); }
    const pg = V.recortar(img, p, duas), paginas = [], ns = [];
    for (const g of pg) {
      const l = V.limpar(g), f = filtro === 'cor' ? g : l; ns.push([V.nitidez(g), V.tinta(l)]);
      paginas.push({ ...await jpeg(f, .86), mini: (await jpeg(f, .8, 420)).blob });
    }
    // as duas páginas precisam estar nítidas; página em branco não conta
    const com = ns.filter(n => n[1] > .002), nitidez = com.length ? Math.min(...com.map(n => n[0])) : Math.max(...ns.map(n => n[0]));
    return { pontos: p, achou, paginas, nitidez, digital: V.digital(V.reduzir(img, 300), p) };
  }
};
onmessage = async e => {
  const { id, acao, dados } = e.data;
  try { postMessage({ id, ok: await acoes[acao](dados) }); }
  catch (er) { postMessage({ id, erro: String(er && er.message || er) }); }
};
