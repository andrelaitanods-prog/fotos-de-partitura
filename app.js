'use strict';
const $ = id => document.getElementById(id);
const el = (t, p, ...f) => { const e = Object.assign(document.createElement(t), p || {}); e.append(...f); return e; };
const espera = ms => new Promise(r => setTimeout(r, ms));
const LIMITE_NITIDEZ = .11; // medido com fotos reais: nítida ≈ .31, borrão de 5 px ≈ .13, de 9 px ≈ .08

// ---------- trabalhadores: um para o visor ao vivo, outro para as fotos
function trabalhador() {
  const w = new Worker('trabalhador.js'), fila = new Map(); let n = 0;
  w.onmessage = e => { const p = fila.get(e.data.id); fila.delete(e.data.id); if (p) e.data.erro ? p[1](new Error(e.data.erro)) : p[0](e.data.ok); };
  return (acao, dados) => new Promise((s, r) => { fila.set(++n, [s, r]); w.postMessage({ id: n, acao, dados }); });
}
const vivo = trabalhador(), oficina = trabalhador();

// ---------- banco no aparelho
let banco;
const pronto = new Promise((s, r) => {
  const p = indexedDB.open('fotos-partitura', 1);
  p.onupgradeneeded = () => { p.result.createObjectStore('obras', { keyPath: 'id' }); p.result.createObjectStore('fotos', { keyPath: 'id' }).createIndex('obra', 'obra'); };
  p.onsuccess = () => { banco = p.result; s(); }; p.onerror = () => r(p.error);
});
const bd = (loja, modo, f) => new Promise((s, r) => { const t = banco.transaction(loja, modo), q = f(t.objectStore(loja)); t.oncomplete = () => s(q && q.result); t.onerror = t.onabort = () => r(t.error); });
const salvar = (l, o) => bd(l, 'readwrite', x => x.put(o)), tirar = (l, id) => bd(l, 'readwrite', x => x.delete(id));
const obras = () => bd('obras', 'readonly', x => x.getAll());
const fotosDe = async o => (await bd('fotos', 'readonly', x => x.index('obra').getAll(o.id))).sort((a, b) => a.ordem - b.ordem);
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- geral
let obra = null, foto = null, urls = [];
const url = b => { const u = URL.createObjectURL(b); urls.push(u); return u; };
let tRec; function recado(t) { $('recado').textContent = t; clearTimeout(tRec); tRec = setTimeout(() => $('recado').textContent = '', 3500); }
function falha(e) { console.error(e); recado(e && e.name === 'QuotaExceededError' ? 'O celular está sem espaço para guardar mais fotos.' : 'Algo deu errado: ' + (e && e.message || e)); }
function tela(n) { for (const t of ['obras', 'obra', 'camera', 'ajuste']) $('t-' + t).hidden = t !== n; urls.forEach(URL.revokeObjectURL); urls = []; scrollTo(0, 0); }
function dialogo(d) { d.returnValue = ''; d.showModal(); return new Promise(s => d.addEventListener('close', () => s(d.returnValue === 'ok'), { once: true })); }
async function pedirNome(titulo, atual) {
  $('dn-t').textContent = titulo; $('dn-i').value = atual || '';
  const p = dialogo($('d-nome')); $('dn-i').select();
  return (await p) && $('dn-i').value.trim() || null;
}
$('dn-x').onclick = () => $('d-nome').close('');
function confirmar(t, p) { $('ds-t').textContent = t; $('ds-p').textContent = p; return dialogo($('d-sim')); }
const visiveis = f => f.paginas.filter((_, i) => !f.fora[i]);
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);

// ---------- lista de obras
async function verObras() {
  obra = null; tela('obras'); const L = $('lista'); L.textContent = '';
  const os = (await obras()).sort((a, b) => b.mexida - a.mexida); $('vazio').hidden = os.length > 0;
  for (const o of os) {
    const fs = await fotosDe(o), n = fs.reduce((s, f) => s + visiveis(f).length, 0), capa = fs.flatMap(visiveis)[0];
    const b = el('button', { onclick: () => verObra(o) }, capa ? el('img', { className: 'capa', src: url(capa.mini), alt: '' }) : el('span', { className: 'capa' }),
      el('span', {}, el('b', { textContent: o.nome }), el('small', { textContent: plural(n, 'página', 'páginas') })));
    L.append(el('li', {}, b));
  }
}
async function criarObra() {
  const nome = await pedirNome('Nova obra', ''); if (!nome) return;
  const o = { id: novoId(), nome, criada: Date.now(), mexida: Date.now(), giro: 0, duas: true }; await salvar('obras', o);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  verObra(o);
}
$('b-nova').onclick = () => criarObra().catch(falha);

// ---------- uma obra
async function verObra(o) {
  obra = o; tela('obra'); $('o-nome').textContent = o.nome;
  const fs = await fotosDe(o), L = $('fotos'); L.textContent = ''; let n = 0;
  fs.forEach(f => {
    const v = visiveis(f), de = n + 1; n += v.length;
    const leg = !v.length ? 'Apagada do PDF. Toque para recuperar' : v.length === 1 ? 'Página ' + de : `Páginas ${de} e ${n}`;
    const b = el('button', { onclick: () => abrirAjuste(f) }, el('div', { className: 'par' + (v.length < 2 ? ' uma' : '') }, ...(v.length ? v : f.paginas).map(p => el('img', { src: url(p.mini), alt: '' }))),
      el('div', { className: 'leg' }, el('span', { textContent: leg }), f.aviso ? el('em', { textContent: f.aviso === 'tremida' ? 'Pode estar tremida' : 'Confira o recorte' }) : ''));
    L.append(el('li', {}, b));
  });
  $('o-info').textContent = fs.length ? `${plural(n, 'página', 'páginas')} na ordem em que foram tiradas. Toque numa foto para ajustar.` : 'Ainda sem fotos. Aponte o celular para o caderno aberto e o app dispara sozinho.';
  $('b-pdf').disabled = !n; $('b-ver').hidden = !n;
}
$('b-volta').onclick = () => verObras().catch(falha);
$('b-nome').onclick = async () => { const n = await pedirNome('Renomear obra', obra.nome); if (n) { obra.nome = n; delete obra.pdf; await salvar('obras', obra); verObra(obra); } };
$('b-apagaobra').onclick = async () => {
  const fs = await fotosDe(obra);
  if (!await confirmar(`Apagar “${obra.nome}”?`, fs.length ? `${plural(fs.length, 'foto será apagada', 'fotos serão apagadas')} do celular. Não dá para desfazer.` : 'A obra está vazia.')) return;
  for (const f of fs) await tirar('fotos', f.id); await tirar('obras', obra.id); verObras();
};
async function guardar(o, blob, r, extra) {
  const fs = await fotosDe(o), f = { id: novoId(), obra: o.id, ordem: (fs.length ? fs[fs.length - 1].ordem : 0) + 1, blob, duas: o.duas, filtro: 'limpo', fora: [false, false], ...extra };
  f.pontos = r.pontos; f.paginas = r.paginas; f.digital = r.digital; f.aviso = !r.achou ? 'recorte' : r.nitidez < LIMITE_NITIDEZ ? 'tremida' : '';
  await salvar('fotos', f); o.mexida = Date.now(); await salvar('obras', o); return f;
}
$('b-galeria').onclick = () => $('arq').click();
$('arq').onchange = async e => {
  const o = obra, as = [...e.target.files]; e.target.value = ''; let ruins = 0;
  for (let i = 0; i < as.length; i++) {
    $('o-info').textContent = `Preparando foto ${i + 1} de ${as.length}…`;
    try { await guardar(o, as[i], await oficina('processar', { blob: as[i], duas: o.duas, giro: o.giro })); } catch (er) { console.error(er); ruins++; }
  }
  if (obra === o && !$('t-obra').hidden) verObra(o);
  if (ruins) recado(plural(ruins, 'foto não pôde ser aberta', 'fotos não puderam ser abertas'));
};

// ---------- câmera
const cam = { ligada: false, auto: true };
const video = $('video');
function avisar(t, c) { if ($('aviso').textContent !== t) $('aviso').textContent = t; $('aviso').className = c || ''; }
let audio, comSom = true; try { comSom = localStorage.getItem('som') !== 'nao'; } catch (e) { }
function acordarSom() { // o celular só libera som e voz depois de um toque
  try { audio = audio || new AudioContext(); if (audio.state !== 'running') audio.resume().catch(() => { }); } catch (e) { }
}
function falar(t) {
  if (!comSom || !window.speechSynthesis) return;
  try { const f = new SpeechSynthesisUtterance(t), vs = speechSynthesis.getVoices(); f.lang = 'pt-BR'; f.voice = vs.find(v => /^pt[-_]BR/i.test(v.lang)) || null; f.rate = 1.1; speechSynthesis.cancel(); speechSynthesis.speak(f); } catch (e) { }
}
function som(bom, fala) {
  if (comSom) {
    acordarSom();
    try { const t = audio.currentTime + .02; (bom ? [784, 1175] : [300, 220]).forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), q = t + i * .14; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.55, q); g.gain.exponentialRampToValueAtTime(.001, q + .3); o.connect(g).connect(audio.destination); o.start(q); o.stop(q + .32); }); } catch (e) { }
    if (fala) setTimeout(() => cam.ligada && falar(fala), 420);
  }
  if (navigator.vibrate) navigator.vibrate(bom ? 80 : [60, 60, 60]);
}
function mostrarSom() { $('b-som').textContent = comSom ? 'Som ligado' : 'Som desligado'; $('b-som').setAttribute('aria-pressed', comSom); }
$('b-som').onclick = () => { comSom = !comSom; try { localStorage.setItem('som', comSom ? 'sim' : 'nao'); } catch (e) { } mostrarSom(); if (comSom) som(true, 'Som ligado'); else if (window.speechSynthesis) speechSynthesis.cancel(); };
mostrarSom();
// Giroscópio: aprende o tremor desta mão e espera os instantes mais calmos dela
const tremor = []; let tBarra = 0;
addEventListener('devicemotion', e => {
  const r = e.rotationRate; if (!cam.ligada || !r || r.alpha === null) return;
  const v = Math.hypot(r.alpha, r.beta, r.gamma), t = performance.now(); cam.giro = cam.giro === undefined ? v : cam.giro * .5 + v * .5;
  tremor.push([t, cam.giro]); while (tremor.length && t - tremor[0][0] > 3000) tremor.shift();
  if (t - tBarra > 90) { tBarra = t; $('firmeza').hidden = false; $('f-barra').style.transform = `scaleX(${Math.max(.03, 1 - cam.giro / 14)})`; $('firmeza').className = calma() ? 'boa' : ''; }
});
function calma() {
  if (cam.giro === undefined || tremor.length < 12) return true;
  const o = tremor.map(x => x[1]).sort((a, b) => a - b);
  return cam.giro <= Math.min(20, Math.max(1.2, o[Math.floor(o.length * .3)]));
}
async function esperarCalma(max) { const t = performance.now(); while (!calma() && performance.now() - t < max) await espera(12); }

/* Obturador rápido: é o que mais corta o borrão. Onde o Chrome deixa (Android), encurta a exposição
   e compensa no ISO. Se a imagem escurecer demais ou algo falhar, volta ao automático. */
const claridade = () => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(video, 0, 0, 64, 48); const d = x.getImageData(0, 0, 64, 48).data, l = []; for (let i = 0; i < d.length; i += 4) l.push(d[i + 1]); l.sort((a, b) => a - b); return l[Math.floor(l.length * .85)]; };
async function obturadorRapido() {
  const T = cam.trilha, cap = T && T.getCapabilities ? T.getCapabilities() : {}; cam.expo = 'auto';
  if (!cap.exposureTime || !cap.iso || !(cap.exposureMode || []).includes('manual')) return;
  cam.medindo = Date.now();
  const auto = () => T.applyConstraints({ advanced: [{ exposureMode: 'continuous' }] }).catch(() => { });
  try {
    await auto(); await espera(900); // deixa o automático medir a luz
    const s = T.getSettings(), t0 = s.exposureTime, i0 = s.iso; if (!t0 || !i0 || cam.trilha !== T) return;
    const ALVO = 60, isoMax = Math.min(cap.iso.max, Math.max(1600, i0)); // 60 = 6 ms, perto de 1/160 s
    if (t0 <= ALVO) { cam.expo = 'ja-rapida'; return; }
    const t = Math.max(ALVO, cap.exposureTime.min, t0 * i0 / (isoMax * 1.7)), iso = Math.min(isoMax, i0 * t0 / t); // aceita ficar um pouco escuro
    if (t > t0 * .85) return;
    const antes = claridade();
    await T.applyConstraints({ advanced: [{ exposureMode: 'manual', exposureTime: t, iso }] }); await espera(500);
    const depois = claridade(); cam.expo = 'rapida'; cam.claro = depois;
    if (depois < 55 || depois < antes * .4 || depois > 252 && antes < 245) { cam.expo = 'auto'; await auto(); }
  } catch (e) { console.warn('exposição automática', e); cam.expo = 'auto'; await auto(); }
  finally { cam.medindo = 0; }
}
async function contar() { const fs = await fotosDe(obra), n = fs.reduce((s, f) => s + visiveis(f).length, 0); $('c-conta').textContent = plural(n, 'página', 'páginas'); return fs; }
async function abrirCamera(refazer) {
  acordarSom(); falar(' ');
  if (window.DeviceMotionEvent && DeviceMotionEvent.requestPermission) DeviceMotionEvent.requestPermission().catch(() => { });
  tela('camera'); Object.assign(cam, { ligada: true, ocupada: false, refazer: refazer || null, ultima: null, virou: false, dica: 0, antes: null, firme: 0, desde: 0, perdida: 0 });
  $('c-obra').textContent = obra.nome; $('b-duas').textContent = obra.duas ? '2 páginas' : '1 página'; avisar('Abrindo a câmera…');
  const fs = await contar(); if (!refazer && fs.length) cam.ultima = fs[fs.length - 1].digital;
  try {
    if (!navigator.mediaDevices) throw Object.assign(new Error('sem câmera'), { name: 'NotFoundError' });
    const fluxo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 4000 }, height: { ideal: 3000 } } });
    if (!cam.ligada) return fluxo.getTracks().forEach(t => t.stop());
    cam.fluxo = fluxo; cam.trilha = fluxo.getVideoTracks()[0]; video.srcObject = fluxo; await video.play();
  } catch (e) {
    console.error(e); avisar(e.name === 'NotAllowedError' ? 'A câmera está bloqueada. Libere nas permissões do site e abra de novo.' : 'Não consegui abrir a câmera. Use “Trazer fotos da galeria”.', 'ruim'); return;
  }
  const cap = cam.trilha.getCapabilities ? cam.trilha.getCapabilities() : {};
  if (cap.focusMode && cap.focusMode.includes('continuous')) cam.trilha.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => { });
  $('b-luz').hidden = !cap.torch; $('b-luz').setAttribute('aria-pressed', 'false');
  cam.captura = null; // foto em resolução cheia, quando a câmera entrega mais que o vídeo
  if (window.ImageCapture) try {
    const ic = new ImageCapture(cam.trilha), pc = await ic.getPhotoCapabilities(), m = pc.imageWidth && pc.imageWidth.max;
    if (m > Math.max(video.videoWidth, video.videoHeight) * 1.15) cam.captura = { ic, op: { imageWidth: m, imageHeight: pc.imageHeight.max } };
  } catch (e) { }
  try { cam.trava = await navigator.wakeLock.request('screen'); } catch (e) { }
  tremor.length = 0; cam.giro = undefined; $('firmeza').hidden = true;
  olhar(cam.vez = (cam.vez || 0) + 1); obturadorRapido();
}
function fecharCamera() { cam.ligada = false; if (cam.fluxo) cam.fluxo.getTracks().forEach(t => t.stop()); cam.fluxo = null; video.srcObject = null; if (cam.trava) cam.trava.release().catch(() => { }); cam.trava = null; }
function tracar(p, cor) {
  const c = $('traco'), W = c.width = c.clientWidth * devicePixelRatio, H = c.height = c.clientHeight * devicePixelRatio, x = c.getContext('2d'); if (!p) return;
  const e = Math.min(W / video.videoWidth, H / video.videoHeight), ox = (W - video.videoWidth * e) / 2, oy = (H - video.videoHeight * e) / 2;
  const q = p.map(a => [ox + a[0] * video.videoWidth * e, oy + a[1] * video.videoHeight * e]);
  x.lineWidth = 3 * devicePixelRatio; x.strokeStyle = cor; x.lineJoin = 'round'; x.beginPath(); q.forEach((a, i) => i ? x.lineTo(...a) : x.moveTo(...a)); x.closePath();
  if (obra.duas) { x.moveTo(...q[1]); x.lineTo(...q[4]); } x.stroke();
}
async function olhar(vez) {
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  while (cam.ligada && cam.vez === vez) {
    await espera(60);
    if (cam.ocupada || !video.videoWidth || document.hidden) continue;
    const e = 900 / Math.max(video.videoWidth, video.videoHeight); c.width = Math.round(video.videoWidth * e); c.height = Math.round(video.videoHeight * e);
    x.drawImage(video, 0, 0, c.width, c.height); let d = null;
    const peq = Visao.reduzir(x.getImageData(0, 0, c.width, c.height), 300); // média de verdade: pauta fina não cintila
    try { d = await vivo('detectar', { img: peq, duas: obra.duas, giro: obra.giro, dica: cam.dica }); } catch (er) { console.error(er); }
    if (!cam.ligada || cam.ocupada || cam.vez !== vez) continue;
    cam.dica = d ? d.dica : 0;
    if (!d) { cam.perdida++; cam.firme = 0; cam.desde = 0; cam.antes = null; if (cam.perdida > 3) { cam.virou = true; tracar(null); avisar('Mostre as páginas inteiras, com a mesa em volta'); } continue; }
    cam.perdida = 0;
    const p = d.pontos, mexeu = cam.antes ? Math.max(...p.map((a, i) => Math.hypot(a[0] - cam.antes[i][0], a[1] - cam.antes[i][1]))) : 1; cam.antes = p;
    const igual = cam.ultima ? Visao.parecidas(cam.ultima, d.digital) : 0;
    cam.outra = igual < .3 ? (cam.outra || 0) + 1 : 0; if (cam.outra > 2) cam.virou = true; // viu a página mudar
    const repetida = igual > (cam.virou ? .82 : .65);
    const dentro = p.every(a => a[0] > .008 && a[0] < .992 && a[1] > .008 && a[1] < .992);
    const larg = Math.max(Math.hypot((p[2][0] - p[0][0]) * c.width, (p[2][1] - p[0][1]) * c.height), Math.hypot((p[5][0] - p[0][0]) * c.width, (p[5][1] - p[0][1]) * c.height)) / Math.max(c.width, c.height);
    const parado = mexeu < .03; cam.firme = parado ? cam.firme + 1 : 0;
    cam.nova = repetida ? 0 : (cam.nova || 0) + 1;
    if (repetida || (cam.ultima && cam.nova < 4)) { tracar(p, '#8fd0ae'); avisar('Vire a página', 'bom'); cam.desde = 0; continue; }
    tracar(p, parado ? '#ffd76a' : '#ffffff');
    if (!dentro) { avisar('Afaste um pouco'); cam.desde = 0; continue; }
    if (larg < .42) { avisar('Chegue mais perto'); cam.desde = 0; continue; }
    if (!cam.auto) { avisar('Pode tirar'); continue; }
    if (!cam.desde) cam.desde = Date.now();
    avisar('Segure assim…');
    const s = (Date.now() - cam.desde) / 1000; // espera um instante calmo desta mão, mas não para sempre
    if (Date.now() - (cam.medindo || 0) > 3000 && cam.firme >= 3 && cam.nova >= 4 && (calma() || s > 4)) await fotografar(false);
    else if (cam.expo === 'rapida' && Date.now() - (cam.medida || 0) > 4000) { // a luz mudou: mede de novo
      cam.medida = Date.now(); const l = claridade(); if (l < cam.claro * .6 || l > 253 || l > cam.claro * 1.6) await obturadorRapido();
    }
  }
}
async function sequencia(porVideo) { // várias fotos seguidas; fica a que tem as duas páginas mais nítidas
  const pts = cam.antes || [[.08, .2], [.5, .2], [.92, .2], [.92, .8], [.5, .8], [.08, .8]], BOA = .27;
  if (cam.captura && !porVideo) {
    let melhor = null;
    for (let i = 0; i < 5 && cam.ligada; i++) try {
      await esperarCalma(700);
      const b = await cam.captura.ic.takePhoto(cam.captura.op), n = await oficina('nitidezFoto', { blob: b, pontos: pts, duas: obra.duas });
      if (!melhor || n > melhor.n) melhor = { b, n }; if (n >= BOA || i > 1 && melhor.n >= .17) break;
    } catch (e) { console.error(e); cam.captura = null; break; }
    if (melhor) return melhor.b;
  }
  const w = video.videoWidth, h = video.videoHeight, novo = (l, a) => { const c = document.createElement('canvas'); c.width = l; c.height = a; return c; };
  let a = novo(w, h), b = novo(w, h), nota = -1; const ms = Visao.miolos(pts, obra.duas, w, h).map(m => [m, novo(m[2], m[3]).getContext('2d', { willReadFrequently: true })]);
  const fim = performance.now() + 2200;
  for (let i = 0; i < 24 && cam.ligada && (i < 6 || performance.now() < fim); i++) {
    b.getContext('2d').drawImage(video, 0, 0); let n = 1;
    for (const [[x, y, l, al, k], c] of ms) { c.drawImage(b, x, y, l, al, 0, 0, l, al); n = Math.min(n, Visao.nitidez(c.getImageData(0, 0, l, al), k)); if (n <= nota) break; }
    if (n > nota) { nota = n;[a, b] = [b, a]; }
    if (nota >= BOA && i >= 3) break;
    await proximoQuadro();
  }
  return new Promise((s, f) => a.toBlob(x => x ? s(x) : f(new Error('foto vazia')), 'image/jpeg', .94));
}
const proximoQuadro = () => Promise.race([espera(80), new Promise(r => video.requestVideoFrameCallback ? video.requestVideoFrameCallback(r) : setTimeout(r, 34))]);
async function fotografar(manual) {
  if (cam.ocupada || !video.videoWidth) return; cam.ocupada = true;
  const o = obra;
  try {
    let melhor = null;
    for (let v = 0; v < 3 && cam.ligada; v++) {
      avisar(v ? 'Saiu tremida. Apoie os cotovelos, vou tirar de novo' : 'Fotografando… segure', v ? 'ruim' : '');
      if (v === 1) falar('Saiu tremida. Apoie os cotovelos, vou tirar de novo.');
      if (manual || v) { await espera(v ? 900 : 400); await esperarCalma(1500); } // o toque na tela balança o celular
      const blob = await sequencia(v === 1); if (!v) { $('clarao').classList.add('on'); setTimeout(() => $('clarao').classList.remove('on'), 60); }
      avisar('Conferindo a foto…');
      const r = await oficina('processar', { blob, duas: o.duas, giro: o.giro });
      if (!melhor || r.nitidez > melhor.r.nitidez) melhor = { blob, r };
      if (r.nitidez >= LIMITE_NITIDEZ) break;
    }
    if (!melhor || !cam.ligada) return;
    if (!melhor.r.achou && !manual) { avisar('Não achei as bordas. Tente de novo.', 'ruim'); som(false, 'Não achei as bordas. Tente de novo.'); await espera(900); return; }
    if (!manual && !cam.refazer && cam.ultima && Visao.parecidas(cam.ultima, melhor.r.digital) > .8) { cam.virou = false; avisar('Esta página já foi. Vire a página', 'bom'); await espera(900); return; }
    let f;
    if (cam.refazer) { const v = cam.refazer; f = await guardar(o, melhor.blob, melhor.r, { id: v.id, ordem: v.ordem, fora: v.fora }); fecharCamera(); som(true); return abrirAjuste(f); }
    f = await guardar(o, melhor.blob, melhor.r); cam.ultima = f.digital; cam.virou = false; await contar();
    som(!f.aviso, f.aviso === 'tremida' ? 'Guardei, mas pode estar tremida. Tente com mais luz.' : f.aviso ? 'Guardei. Confira o recorte depois.' : 'Foto certa. Vire a página.'); avisar(f.aviso === 'tremida' ? 'Guardada, mas pode estar tremida. Tente com mais luz' : f.aviso ? 'Guardada. Confira o recorte depois.' : 'Ficou nítida. Vire a página', f.aviso ? 'ruim' : 'bom');
    await espera(f.aviso ? 2200 : 1000);
  } catch (e) { falha(e); await espera(1000); }
  finally { cam.ocupada = false; cam.desde = 0; cam.firme = 0; }
}
$('b-camera').onclick = () => abrirCamera().catch(falha);
$('b-foto').onclick = () => fotografar(true);
$('b-auto').onclick = () => { cam.auto = !cam.auto; $('b-auto').setAttribute('aria-pressed', cam.auto); cam.desde = 0; };
$('b-duas').onclick = async () => { obra.duas = !obra.duas; obra.giro = 0; cam.ultima = null; $('b-duas').textContent = obra.duas ? '2 páginas' : '1 página'; await salvar('obras', obra); };
$('b-luz').onclick = async () => { const l = $('b-luz').getAttribute('aria-pressed') !== 'true'; try { await cam.trilha.applyConstraints({ advanced: [{ torch: l }] }); $('b-luz').setAttribute('aria-pressed', l); obturadorRapido(); } catch (e) { falha(e); } };
$('b-pronto').onclick = () => { fecharCamera(); verObra(obra).catch(falha); };
document.addEventListener('visibilitychange', () => { if (cam.ligada) { if (document.hidden) { fecharCamera(); cam.pausada = true; } } else if (cam.pausada && !document.hidden) { cam.pausada = false; if (!$('t-camera').hidden) abrirCamera(cam.refazer).catch(falha); } });

// ---------- ajuste de uma foto
const aj = {};
async function abrirAjuste(f) {
  foto = f; tela('ajuste'); $('a-titulo').textContent = 'Ajustar foto'; aj.img = null;
  mostrarPrevia(); const b = await createImageBitmap(f.blob, { imageOrientation: 'from-image' }); if (foto !== f) return;
  const c = $('a-canvas'), e = Math.min(1, 1400 / Math.max(b.width, b.height)); c.width = b.width * e; c.height = b.height * e;
  aj.img = document.createElement('canvas'); aj.img.width = c.width; aj.img.height = c.height; aj.img.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close(); desenhar();
}
const alcas = () => foto.duas ? [0, 1, 2, 3, 4, 5] : [0, 2, 3, 5];
function desenhar() {
  if (!aj.img) return; const c = $('a-canvas'), x = c.getContext('2d'), k = c.width / c.clientWidth, q = foto.pontos.map(p => [p[0] * c.width, p[1] * c.height]);
  x.drawImage(aj.img, 0, 0); x.strokeStyle = '#ffd76a'; x.lineWidth = 2 * k; x.beginPath(); alcas().forEach((i, n) => n ? x.lineTo(...q[i]) : x.moveTo(...q[i])); x.closePath();
  if (foto.duas) { x.moveTo(...q[1]); x.lineTo(...q[4]); } x.stroke();
  for (const i of alcas()) { x.beginPath(); x.arc(q[i][0], q[i][1], 11 * k, 0, 7); x.fillStyle = 'rgba(255,215,106,.35)'; x.fill(); x.stroke(); }
}
function mostrarPrevia() {
  const f = foto, P = $('a-previa'); P.textContent = '';
  P.append(el('div', { className: 'par' + (f.duas ? '' : ' uma') }, ...f.paginas.map((p, i) => el('img', { src: url(p.mini), alt: '', style: f.fora[i] ? 'opacity:.25' : '' }))));
  if (f.duas) P.append(el('div', { className: 'tirar' }, ...f.paginas.map((_, i) => { const c = el('input', { type: 'checkbox', checked: !f.fora[i], onchange: async () => { f.fora[i] = !c.checked; await salvar('fotos', f); mostrarPrevia(); } }); return el('label', {}, c, 'Usar no PDF'); })));
  $('a-filtro').textContent = f.filtro === 'cor' ? 'Deixar em preto e branco' : 'Manter as cores';
}
async function refazerRecorte() {
  const f = foto; aj.espera = (aj.espera || Promise.resolve()).then(async () => {
    const r = await oficina('processar', { blob: f.blob, pontos: f.pontos, duas: f.duas, filtro: f.filtro });
    f.paginas = r.paginas; f.digital = r.digital; if (f.aviso === 'recorte') f.aviso = ''; await salvar('fotos', f); if (foto === f && !$('t-ajuste').hidden) mostrarPrevia();
  }).catch(falha); return aj.espera;
}
{
  const c = $('a-canvas'); let pega = -1;
  const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, r]; };
  c.onpointerdown = e => { const [x, y, r] = pos(e); let m = 48; pega = -1; for (const i of alcas()) { const d = Math.hypot((foto.pontos[i][0] - x) * r.width, (foto.pontos[i][1] - y) * r.height); if (d < m) { m = d; pega = i; } } if (pega >= 0) { c.setPointerCapture(e.pointerId); e.preventDefault(); } };
  c.onpointermove = e => { if (pega < 0) return; const [x, y] = pos(e); foto.pontos[pega] = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]; desenhar(); };
  c.onpointerup = c.onpointercancel = () => { if (pega >= 0) { pega = -1; refazerRecorte(); } };
}
$('a-gira').onclick = async () => {
  const p = foto.pontos, m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  foto.pontos = foto.duas ? [p[3], p[4], p[5], p[0], p[1], p[2]] : [p[5], m(p[5], p[0]), p[0], p[2], m(p[2], p[3]), p[3]];
  if (foto.duas) foto.fora.reverse();
  obra.giro = (obra.giro + 1) % (foto.duas ? 2 : 4); await salvar('obras', obra); desenhar(); await refazerRecorte(); recado('As próximas fotos desta obra já sairão nesta posição.');
};
$('a-filtro').onclick = () => { foto.filtro = foto.filtro === 'cor' ? 'limpo' : 'cor'; refazerRecorte(); };
async function mover(d) { const fs = await fotosDe(obra), i = fs.findIndex(f => f.id === foto.id), v = fs[i + d]; if (!v) return recado(d < 0 ? 'Já é a primeira foto.' : 'Já é a última foto.');[foto.ordem, v.ordem] = [v.ordem, foto.ordem]; await salvar('fotos', v); await salvar('fotos', foto); recado('Foto ' + (i + d + 1) + ' de ' + fs.length); }
$('a-antes').onclick = () => mover(-1).catch(falha); $('a-depois').onclick = () => mover(1).catch(falha);
$('a-refaz').onclick = () => abrirCamera(foto).catch(falha);
$('a-apaga').onclick = async () => { if (await confirmar('Apagar esta foto?', 'As páginas dela saem da obra. Não dá para desfazer.')) { await tirar('fotos', foto.id); verObra(obra); } };
$('a-ok').onclick = $('a-volta').onclick = async () => { await aj.espera; verObra(obra); };

// ---------- PDF
let arquivo = null;
const limparNome = n => n.replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
function pdfZerar() { arquivo = null; $('p-criar').hidden = false; $('p-criar').disabled = false; $('p-envia').hidden = $('p-baixa').hidden = true; $('p-info').textContent = ''; }
$('b-pdf').onclick = () => { pdfZerar(); $('p-nome').value = obra.pdf || obra.nome; $('d-pdf').showModal(); };
$('p-x').onclick = () => $('d-pdf').close();
$('p-nome').oninput = pdfZerar; document.querySelectorAll('[name=folha]').forEach(r => r.onchange = pdfZerar);
// prévia: as mesmas imagens e a mesma divisão que vão para o arquivo
const juntas = () => document.querySelector('[name=folha]:checked').value === 'jun';
async function itensDe(o) { // cada folha é uma lista de {f: foto, i: qual página, p: imagem}
  const fs = (await fotosDe(o)).map(f => f.paginas.map((p, i) => ({ f, i, p })).filter(x => !f.fora[x.i])).filter(v => v.length);
  return juntas() ? fs : fs.flat().map(x => [x]);
}
const folhasDe = async o => (await itensDe(o)).map(f => f.map(x => x.p));
let vUrls = [], vMudou = false, vUltima = null, tDesf;
async function verPDF(nome) { $('v-nome').textContent = nome + '.pdf'; vMudou = false; $('v-desfaz').hidden = true; await montarPrevia(); $('d-ver').showModal(); $('d-ver').scrollTo(0, 0); }
async function montarPrevia() {
  const fl = await itensDe(obra), V = $('v-folhas'), velhas = vUrls; vUrls = [];
  $('v-info').textContent = fl.length ? plural(fl.length, 'folha', 'folhas') + '. Toque numa folha para ampliar.' : 'Não sobrou nenhuma página neste PDF.';
  V.replaceChildren(...fl.map((f, i) => {
    const fig = el('figure', { className: 'folha' }), b = el('button', { className: 'img', ariaLabel: `Ampliar folha ${i + 1}` }, ...f.map(({ p }) => { const u = URL.createObjectURL(p.blob); vUrls.push(u); return el('img', { loading: 'lazy', width: p.w, height: p.h, style: 'height:auto', className: f.length < 2 ? 'so' : '', src: u, alt: '' }); }));
    b.onclick = e => {
      const r = b.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height, perto = fig.classList.toggle('perto');
      const n = b.getBoundingClientRect(), D = $('d-ver'); D.scrollTop += n.top + n.height * fy - D.clientHeight / 2; D.scrollLeft = perto ? D.scrollLeft + n.left + n.width * fx - D.clientWidth / 2 : 0;
    };
    const apagar = f.map((x, k) => el('button', { className: 'leve perigo', textContent: f.length < 2 ? 'Apagar página' : k ? 'Apagar a da direita' : 'Apagar a da esquerda', onclick: () => apagarPagina(x, i + 1).catch(falha) }));
    fig.append(b, el('figcaption', {}, el('span', { textContent: `Folha ${i + 1} de ${fl.length}` }), el('span', {}, ...apagar))); return fig;
  }));
  velhas.forEach(URL.revokeObjectURL);
}
async function trocarFora(x, valor) { x.f.fora[x.i] = valor; await salvar('fotos', x.f); vMudou = true; const t = $('d-ver').scrollTop; await montarPrevia(); $('d-ver').scrollTo(0, t); }
async function apagarPagina(x, n) {
  await trocarFora(x, true); vUltima = x; $('v-msg').textContent = 'Página apagada da folha ' + n; $('v-desfaz').hidden = false;
  clearTimeout(tDesf); tDesf = setTimeout(() => $('v-desfaz').hidden = true, 8000);
}
$('v-volta').onclick = () => { $('v-desfaz').hidden = true; if (vUltima) trocarFora(vUltima, false).catch(falha); vUltima = null; };
$('d-ver').addEventListener('close', () => { $('v-folhas').textContent = ''; vUrls.forEach(URL.revokeObjectURL); vUrls = [];
  if (vMudou) { // o arquivo pronto ficou velho
    if ($('d-pdf').open) pdfZerar(); verObra(obra).then(() => { if ($('b-pdf').disabled) $('d-pdf').close(); }).catch(falha);
  }
});
$('v-x').onclick = () => $('d-ver').close();
$('b-ver').onclick = () => verPDF(limparNome(obra.pdf || obra.nome)).catch(falha);
$('p-ver').onclick = () => verPDF(limparNome($('p-nome').value) || obra.nome).catch(falha);
$('p-criar').onclick = async () => {
  const nome = limparNome($('p-nome').value); if (!nome) { $('p-info').textContent = 'Escreva um nome para o arquivo.'; $('p-nome').focus(); return; }
  $('p-criar').disabled = true; $('p-info').textContent = 'Montando o PDF…';
  try {
    const fl = await folhasDe(obra), b = await criarPDF(fl, nome);
    arquivo = new File([b], nome + '.pdf', { type: 'application/pdf' }); obra.pdf = nome; await salvar('obras', obra);
    const pode = navigator.canShare && navigator.canShare({ files: [arquivo] });
    $('p-criar').hidden = true; $('p-envia').hidden = !pode; $('p-baixa').hidden = false;
    $('p-info').textContent = `${nome}.pdf pronto: ${plural(fl.flat().length, 'página', 'páginas')}, ${(b.size / 1048576).toFixed(1).replace('.', ',')} MB. ` + (pode ? 'Ao enviar, escolha “Drive”, depois a conta e a pasta.' : 'Este navegador não envia direto. Salve o arquivo e suba pelo app do Drive.');
  } catch (e) { pdfZerar(); $('p-info').textContent = 'Não consegui montar o PDF: ' + e.message; }
};
$('p-envia').onclick = async () => { try { await navigator.share({ files: [arquivo], title: arquivo.name }); } catch (e) { if (e.name !== 'AbortError') $('p-info').textContent = 'O envio não abriu. Use “Salvar no celular” e suba pelo app do Drive.'; } };
$('p-baixa').onclick = () => { const a = el('a', { href: URL.createObjectURL(arquivo), download: arquivo.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };

// ---------- instalar
let convite = null;
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const mostrarInstala = () => { $('b-instala').hidden = instalado(); };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); convite = e; mostrarInstala(); });
addEventListener('appinstalled', () => { convite = null; $('b-instala').hidden = true; recado('Instalado. Procure o ícone “Partitura”.'); });
function ensinarInstalar() {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const passos = ios ? ['Abra esta página no Safari.', 'Toque em Compartilhar (o quadrado com a seta para cima).', 'Toque em “Adicionar à Tela de Início” e confirme.']
    : ['Abra esta página no Chrome.', 'Toque no menu ⋮, no alto da tela.', 'Toque em “Adicionar à tela inicial” ou “Instalar app” e confirme.'];
  $('i-passos').replaceChildren(...passos.map(t => el('li', { textContent: t })));
  $('i-nota').textContent = ios ? 'O app instalado começa vazio: antes, crie o PDF das obras que já fotografou aqui.' : 'Se o ícone não aparecer num Xiaomi ou Redmi, libere “Atalhos na tela inicial” nas permissões do Chrome.';
  dialogo($('d-instala'));
}
$('b-instala').onclick = async () => {
  if (!convite) return ensinarInstalar();
  const c = convite; convite = null; // cada convite só pode ser usado uma vez
  try { c.prompt(); await c.userChoice; } catch (e) { console.error(e); ensinarInstalar(); }
};
mostrarInstala();

pronto.then(verObras).catch(falha);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('sem modo offline', e));
