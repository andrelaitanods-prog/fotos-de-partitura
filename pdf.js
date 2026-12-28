/* PDF mínimo: uma imagem JPEG por folha, ou duas lado a lado. folhas = [[{blob,w,h}, ...], ...] */
async function criarPDF(folhas, titulo) {
  const enc = new TextEncoder(), partes = [], pos = []; let tam = 0, n = 2;
  const por = x => { const b = typeof x === 'string' ? enc.encode(x) : x; partes.push(b); tam += b.length; };
  const obj = (i, corpo, fluxo) => { pos[i] = tam; por(`${i} 0 obj\n${corpo}\n`); if (fluxo) { por('stream\n'); por(fluxo); por('\nendstream\n'); } por('endobj\n'); };
  por('%PDF-1.4\n%\u00e2\u00e3\n');
  const pags = [], LARG = 841.89;
  for (const f of folhas) {
    const imgs = []; let x = 0, alt = 0;
    for (const p of f) {
      const i = ++n, h = LARG * p.h / p.w;
      const b = new Uint8Array(await p.blob.arrayBuffer());
      obj(i, `<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${b.length}>>`, b);
      imgs.push({ i, x, h }); x += LARG; alt = Math.max(alt, h);
    }
    const c = enc.encode(imgs.map(m => `q ${LARG} 0 0 ${m.h.toFixed(2)} ${m.x.toFixed(2)} ${(alt - m.h).toFixed(2)} cm /I${m.i} Do Q`).join('\n'));
    const ic = ++n; obj(ic, `<</Length ${c.length}>>`, c);
    const ip = ++n; pags.push(ip);
    obj(ip, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${x.toFixed(2)} ${alt.toFixed(2)}]/Resources<</XObject<<${imgs.map(m => `/I${m.i} ${m.i} 0 R`).join('')}>>>>/Contents ${ic} 0 R>>`);
  }
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Count ${pags.length}/Kids[${pags.map(i => i + ' 0 R').join(' ')}]>>`);
  const hex = 'FEFF' + [...Array(titulo.length).keys()].map(i => titulo.charCodeAt(i).toString(16).padStart(4, '0')).join('');
  const info = ++n; obj(info, `<</Title<${hex}>>>`);
  const xref = tam;
  por(`xref\n0 ${n + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= n; i++) por(String(pos[i]).padStart(10, '0') + ' 00000 n \n');
  por(`trailer\n<</Size ${n + 1}/Root 1 0 R/Info ${info} 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(partes, { type: 'application/pdf' });
}
