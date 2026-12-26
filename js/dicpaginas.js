// As páginas do dicionário: verbetes compostos em linhas justificadas, um depois do outro, e desenhados numa tela para virar
// tinta no papel (dicionario3d.js). As medidas são em cm. Cada palavra guarda o seu lugar, para responder a um toque.
import { tr } from './i18n.js';
import { hyphensFor } from './type/hyphen.js';

const FAMILIA = "'Folio Serif', Georgia, serif";
const TINTA = '#1c1714';
const VERMELHO = '#7d1822';
const CINZA = '#5d5348';
const CORPO = 0.47; // cm
const LINHA = 1.42;
const MARGEM = { alto: 2.55, pe: 1.7, dentro: 2.1, fora: 1.95 };

const regua = document.createElement('canvas').getContext('2d');
const larguras = new Map();
/** A largura de um texto, em cm. */
function largura(s, fonte, corpo) {
  const k = `${fonte}|${s}`;
  let w = larguras.get(k);
  if (w === undefined) {
    if (larguras.size > 20000) larguras.clear();
    regua.font = `${fonte} 100px ${FAMILIA}`;
    larguras.set(k, (w = regua.measureText(s).width / 100));
  }
  return w * corpo;
}

let silabas = null;
let pronto = null;
/** As letras e a separação de sílabas; uma vez só. */
export function preparar() {
  return (pronto ||= Promise.all([
    ...['400', '600', 'italic 400', 'italic 600'].map((f) => document.fonts.load(`${f} 40px ${FAMILIA}`, 'aãçéô').catch(() => {})),
    hyphensFor('pt', async (l) => (await fetch(`assets/type/hyph-${l}.txt`)).text()).then((h) => (silabas = h), () => {}),
  ]));
}

/** Um parágrafo em linhas: trechos = [{ s, fonte, cor }]. Devolve [{ palavras: [{ s, x, w, fonte, cor, inteira }] }]. */
function quebrar(trechos, W, corpo, { recuo = 0, primeira = recuo } = {}) {
  const pals = [];
  let junto = false; // (o trecho anterior acabou no meio de uma palavra, e este continua-a: sem espaço)
  for (const t of trechos) {
    const texto = t.s.normalize('NFC');
    const l = texto.split(/\s+/);
    l.forEach((s, i) => {
      if (!s) return;
      const u = pals[pals.length - 1];
      const cola = !i && junto && u;
      if (cola && !/[\p{L}\p{N}]/u.test(s)) u.s = u.inteira = u.s + s; // (vírgulas e parênteses vão com a palavra)
      else if (cola && !/[\p{L}\p{N}]/u.test(u.s)) Object.assign(u, { s: u.s + s, inteira: u.s + s, fonte: t.fonte || '400', cor: t.cor || TINTA, liga: t.liga });
      else pals.push({ s, fonte: t.fonte || '400', cor: t.cor || TINTA, inteira: s, liga: t.liga, vai: t.vai, cola: !!cola });
    });
    junto = t.colado && !/\s$/.test(texto);
  }
  const linhas = [];
  let atual = [];
  let x = primeira;
  const fechar = (ultima) => {
    if (!atual.length) return;
    const ini = linhas.length ? recuo : primeira;
    const fim = atual[atual.length - 1];
    const sobra = W - (fim.x + fim.w);
    const vaos = atual.filter((p, i) => i && !p.cola).length;
    // (justificada, se não abrir demais)
    if (!ultima && vaos && sobra / vaos < 0.42 * corpo) {
      let k = 0;
      atual.forEach((p, i) => (p.x += (sobra * (k += i && !p.cola ? 1 : 0)) / vaos));
    }
    linhas.push({ palavras: atual, ini });
    atual = [];
    x = recuo;
  };
  for (let i = 0; i < pals.length; i++) {
    const p = pals[i];
    const esp = atual.length && !p.cola ? largura(' ', p.fonte, corpo) : 0;
    const w = largura(p.s, p.fonte, corpo);
    if (x + esp + w <= W) {
      atual.push({ ...p, x: x + esp, w });
      x += esp + w;
      continue;
    }
    // não cabe: parte dela, com hífen
    const m = /^([^\p{L}]*)(\p{L}{5,})/u.exec(p.s);
    const pts = m && silabas && !/\p{Lu}{2}/u.test(m[2]) ? silabas.points(m[2]) : [];
    let corte = 0;
    for (const k of pts) if (x + esp + largura(p.s.slice(0, m[1].length + k) + '-', p.fonte, corpo) <= W) corte = m[1].length + k;
    // (ou no hífen que ela já tem)
    for (const h of p.s.matchAll(/-/g)) if (h.index > 1 && h.index + 1 > corte && h.index < p.s.length - 2 && x + esp + largura(p.s.slice(0, h.index + 1), p.fonte, corpo) <= W) corte = h.index + 1;
    if (corte) {
      const a = p.s.slice(0, corte) + (p.s[corte - 1] === '-' ? '' : '-');
      atual.push({ ...p, s: a, x: x + esp, w: largura(a, p.fonte, corpo) });
      pals[i] = { ...p, s: p.s.slice(corte) };
      fechar(false);
      i--;
      continue;
    }
    if (atual.length) {
      // (o que está colado a ela desce com ela)
      while (pals[i].cola && atual.length > 1) {
        atual.pop();
        i--;
      }
      fechar(false);
      i--;
    } else {
      atual.push({ ...p, x, w });
      fechar(false);
    }
  }
  fechar(true);
  return linhas;
}

/** O verbete em blocos: [{ linhas, corpo, passo, antes, junto }], junto: não se separa do seguinte. */
function blocos(v, W) {
  if (v.artigo) return blocosDoArtigo(v.artigo, W);
  const out = [];
  const por = (trechos, { corpo = CORPO, passo = LINHA, antes = 0, junto = false, toca = false, ...m } = {}) => {
    const linhas = quebrar(trechos, W, corpo, m);
    linhas.forEach((l) => l.palavras.forEach((p) => (p.toca = toca)));
    if (linhas.length) out.push({ linhas, corpo, passo, antes, junto });
    return out[out.length - 1];
  };
  por([{ s: v.palavra, fonte: '600' }], { corpo: 0.86, passo: 1.16, junto: true });
  const eco = (s) => s.texto.toLowerCase() === v.palavra.toLowerCase(); // (há verbetes que repetem a palavra como sentido)
  const arrumar = (l) =>
    (l || [])
      .map((c) => ({ ...c, sentidos: c.sentidos.filter((s) => !eco(s)) }))
      .filter((c) => c.sentidos.length)
      .map((c) => {
        const m = /^([\p{L}\-’']+(?:[.·][\p{L}\-’']+)*)\s*(?:,\s*(.*))?$/u.exec(c.cab || '');
        return { ...c, sil: m && /[.·]/.test(m[1]) ? m[1].replace(/\./g, '·') : '', resto: m ? m[2] || '' : c.cab || '' };
      });
  const classes = arrumar(v.classes);
  const sil = (classes.find((c) => c.sil) || {}).sil;
  if (sil) por([{ s: sil, fonte: 'italic 400', cor: CINZA }], { junto: true });
  if (v.aqui) {
    por([{ s: tr('in this passage'), fonte: 'italic 600', cor: VERMELHO }], { antes: 0.28, junto: true });
    if (v.aqui.espera) por([{ s: v.aqui.espera, fonte: 'italic 400', cor: CINZA }]);
    else {
      por([{ s: v.aqui.sentido }], { toca: true });
      if (v.aqui.sinonimos && v.aqui.sinonimos.length) por([{ s: tr('Similar:'), fonte: 'italic 400', cor: CINZA }, { s: v.aqui.sinonimos.join(', ') }], { toca: true });
      if (v.aqui.nota) por([{ s: v.aqui.nota, cor: CINZA }], { toca: true });
    }
  }
  if (v.aviso) por([{ s: v.aviso, fonte: 'italic 400', cor: CINZA }], { antes: 0.12 });
  // o que o próprio livro diz dela: uma nota do autor vale mais que um dicionário
  const noLivro = () => {
    if (!v.livro || !v.livro.length) return;
    por([{ s: tr('in this book'), fonte: 'italic 600', cor: VERMELHO }], { antes: 0.28, junto: true });
    v.livro.forEach((t, i) => por([{ s: `${t.antes} ` }, { s: t.palavra, fonte: '600', colado: true }, { s: t.depois }, { s: ' ' }, { s: tr('p. {0}', t.nome).replace(' ', '\u00a0'), fonte: 'italic 400', cor: VERMELHO, vai: t.n }], { antes: i ? 0.12 : 0, toca: true }));
  };
  if (v.livro && v.livro.some((t) => t.nota)) noLivro();
  const imprimeClasses = (l) => l.forEach((c) => {
    por([{ s: c.classe.toLowerCase(), fonte: 'italic 600', cor: VERMELHO }, { s: c.resto, fonte: 'italic 400', cor: VERMELHO }], { antes: 0.28, junto: true });
    c.sentidos.forEach((s, i) => {
      const so = c.sentidos.length < 2;
      const recuo = so ? 0 : 0.72;
      const b = por([{ s: s.texto }], { recuo, antes: i ? 0.08 : 0, toca: true });
      if (!so && b) b.linhas[0].palavras.unshift({ s: `${i + 1}.`, x: recuo - 0.2 - largura(`${i + 1}.`, '600', CORPO), w: 0, fonte: '600', cor: TINTA });
      if (s.exemplo) por([{ s: s.exemplo, fonte: 'italic 400', cor: CINZA }], { recuo, toca: true });
    });
  });
  imprimeClasses(classes);
  if (v.origem) por([{ s: tr('Origin'), fonte: '600' }, { s: v.origem }], { antes: 0.3, toca: true });
  const velhas = arrumar(v.aberto && v.aberto.classes);
  if (velhas.length) {
    por([{ s: tr('in the dictionary of 1913') + (v.aberto.palavra.toLowerCase() === v.palavra.toLowerCase() ? '' : `: ${v.aberto.palavra}`), fonte: '600' }], { antes: 0.5, junto: true });
    imprimeClasses(velhas);
    if (v.aberto.origem) por([{ s: tr('Origin'), fonte: '600' }, { s: v.aberto.origem }], { antes: 0.3, toca: true });
  }
  if (v.livro && !v.livro.some((t) => t.nota)) noLivro();
  return out;
}

/** Um artigo da enciclopédia (servidor/wikipedia.mjs), ou os que falam de uma coisa que não tem o seu. */
function blocosDoArtigo(a, W) {
  const out = [];
  const por = (trechos, { corpo = CORPO, passo = LINHA, antes = 0, junto = false, toca = false, ...m } = {}) => {
    const linhas = quebrar(trechos, W, corpo, m);
    linhas.forEach((l) => l.palavras.forEach((p) => (p.toca = toca)));
    if (linhas.length) out.push({ linhas, corpo, passo, antes, junto });
    return out[out.length - 1];
  };
  por([{ s: a.titulo, fonte: '600' }], { corpo: 0.86, passo: 1.16, junto: true });
  if (a.aviso) por([{ s: a.aviso, fonte: 'italic 400', cor: CINZA }], { antes: 0.12 });
  for (const p of a.parecidas || []) {
    por([{ s: p.titulo, fonte: '600', liga: p.titulo }], { antes: 0.34, junto: true, toca: true });
    if (p.trecho) por([{ s: `${p.trecho} …`, cor: CINZA }], { toca: true });
  }
  const trecho = (t, nota) => ({ s: t.s, liga: t.l, fonte: `${t.i || nota ? 'italic ' : ''}${t.b ? 600 : 400}`, cor: nota ? CINZA : TINTA, colado: true });
  let seguido = false;
  let figura = a.figura;
  (a.partes || []).forEach((p) => {
    if (p.h) {
      por([{ s: p.s, fonte: p.h < 3 ? '600' : 'italic 600', cor: p.h < 3 ? TINTA : VERMELHO }], { corpo: p.h < 3 ? 0.58 : CORPO, passo: 1.3, antes: p.h < 3 ? 0.5 : 0.3, junto: true });
      seguido = false;
      return;
    }
    if (figura && !p.nota) {
      // (à altura do primeiro parágrafo, no meio, como uma gravura)
      const escala = Math.min((W * 0.72) / figura.w, 6.2 / figura.h);
      out.push({ linhas: [], corpo: 1, passo: 1, antes: 0.3, junto: true, figura: { ...figura, larga: figura.w * escala, alta: figura.h * escala } });
      figura = null;
    }
    const recuo = p.li ? 0.5 * Math.min(3, p.li) : 0;
    const b = por(p.r.map((t) => trecho(t, p.nota)), { recuo, primeira: p.li || !seguido || p.nota ? recuo : 0.55, antes: p.li && seguido === 'li' ? 0.05 : p.li ? 0.12 : 0, toca: true });
    if (p.li && b) b.linhas[0].palavras.unshift({ s: '•', x: recuo - 0.36, w: 0, fonte: '400', cor: CINZA });
    seguido = p.li ? 'li' : p.nota ? false : 'p';
  });
  if (a.cortado) por([{ s: tr('The article goes on at Wikipedia.'), fonte: 'italic 400', cor: CINZA }], { antes: 0.3 });
  return out;
}

/** Os verbetes em páginas: [{ itens: [{ y, corpo, palavras }], de, ate, fios }]. */
export function paginar(verbetes, Wp, Hp) {
  const W = Wp - MARGEM.dentro - MARGEM.fora;
  const H = Hp - MARGEM.alto - MARGEM.pe;
  const pags = [];
  let pag = null;
  let y = 0;
  const nova = () => {
    pag = { itens: [], fios: [], de: '', ate: '' };
    pags.push(pag);
    y = 0;
  };
  nova();
  verbetes.forEach((v, n) => {
    const bs = blocos(v, W);
    const alt = (b, k = b.linhas.length) => (b.figura ? b.figura.alta + 0.3 : k * b.corpo * b.passo);
    const nome = v.artigo ? v.artigo.titulo : v.palavra;
    bs.forEach((b, i) => {
      // o que tem de ficar junto: este bloco, os que ele puxa, e duas linhas do que vem depois
      let precisa = b.antes + alt(b, b.junto ? undefined : Math.min(2, b.linhas.length));
      for (let j = i; bs[j].junto && bs[j + 1]; j++) precisa += bs[j + 1].antes + alt(bs[j + 1], bs[j + 1].junto ? undefined : Math.min(2, bs[j + 1].linhas.length));
      let antes = b.antes;
      if (!i && n && pag.itens.length) {
        antes = 1.15;
        if (y + antes + precisa <= H) pag.fios.push(y + 0.62);
      }
      if (pag.itens.length && y + antes + precisa > H) nova();
      if (!pag.itens.length) antes = 0;
      y += antes;
      if (b.figura) {
        (pag.figuras ||= []).push({ ...b.figura, y });
        pag.de ||= nome;
        pag.ate = nome;
        y += alt(b);
      }
      b.linhas.forEach((l, k) => {
        const h = b.corpo * b.passo;
        // (nem viúva: a última linha não vai sozinha para a outra página)
        const so = k === b.linhas.length - 2 && b.linhas.length > 3 && y + 2 * h > H;
        if (y + h > H + 0.01 || so) nova();
        pag.itens.push({ y: y + b.corpo * (0.5 * b.passo + 0.32), corpo: b.corpo, palavras: l.palavras, topo: y, base: y + h });
        pag.de ||= nome;
        pag.ate = nome;
        y += h;
      });
    });
  });
  return pags;
}

/** Desenha uma página. esquerda: a margem de dentro fica à direita. porCm: pontos da tela por cm. */
export function desenhar(pag, Wp, Hp, { esquerda, porCm, fonte = '' }) {
  const c = document.createElement('canvas');
  c.width = Math.round(Wp * porCm);
  c.height = Math.round(Hp * porCm);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.scale(porCm, porCm);
  const x0 = esquerda ? MARGEM.fora : MARGEM.dentro;
  const W = Wp - MARGEM.dentro - MARGEM.fora;
  const por = (s, x, y, f, corpo, cor) => {
    // (em pontos inteiros grandes: a letra de um cm não se mede bem)
    g.save();
    g.translate(x, y);
    g.scale(corpo / 100, corpo / 100);
    g.font = `${f} 100px ${FAMILIA}`;
    g.fillStyle = cor;
    g.fillText(s, 0, 0);
    g.restore();
  };
  // o alto: as palavras-guia
  let guia = pag.de === pag.ate ? pag.de : `${pag.de} – ${pag.ate}`;
  while (guia.length > 8 && largura(guia, '600', 0.42) > W) guia = guia.replace(/ ?…?$/, '').slice(0, -3).trimEnd() + ' …';
  por(guia, esquerda ? x0 : x0 + W - largura(guia, '600', 0.42), 1.62, '600', 0.42, TINTA);
  g.fillStyle = TINTA;
  g.fillRect(x0, 1.86, W, 0.022);
  for (const y of pag.fios) g.fillRect(x0 + W / 2 - 0.8, MARGEM.alto + y, 1.6, 0.022);
  for (const f of pag.figuras || []) {
    const x = x0 + (W - f.larga) / 2;
    const y = MARGEM.alto + f.y;
    if (f.tela) g.drawImage(f.tela, x, y, f.larga, f.alta);
    g.strokeStyle = CINZA;
    g.lineWidth = 0.02;
    g.strokeRect(x, y, f.larga, f.alta);
  }
  // o que leva a outro artigo: um fio vermelho por baixo
  g.fillStyle = 'rgba(125, 24, 34, 0.55)';
  for (const l of pag.itens)
    l.palavras.forEach((p, i) => {
      if (!p.liga) return;
      const q = l.palavras[i + 1];
      const ate = q && q.liga === p.liga ? q.x : p.x + p.w - (/[.,;:)]$/.test(p.s) ? largura(p.s.slice(-1), p.fonte, l.corpo) : 0);
      g.fillRect(x0 + p.x, MARGEM.alto + l.y + 0.085, ate - p.x, 0.018);
    });
  for (const l of pag.itens) for (const p of l.palavras) por(p.s, x0 + p.x, MARGEM.alto + l.y, p.fonte, l.corpo, p.cor);
  if (fonte) por(fonte, x0, Hp - 0.85, 'italic 400', 0.34, CINZA);
  // o índice de dedo: uma meia-lua preta na beira, na altura da letra
  const letra = inicial(pag.de);
  const y = 2.6 + lugarDa(letra) * (Hp - 5.2);
  const x = esquerda ? 0 : Wp;
  g.fillStyle = '#17110e';
  g.beginPath();
  g.arc(x, y, 0.62, 0, 2 * Math.PI);
  g.fill();
  const w = largura(letra, '600', 0.46);
  por(letra, esquerda ? 0.3 - w / 2 + 0.02 : Wp - 0.3 - w / 2 - 0.02, y + 0.155, '600', 0.46, '#fff');
  return c;
}

export const inicial = (w) => ((w || 'a').normalize('NFD').replace(/[^a-z]/gi, '')[0] || 'a').toUpperCase();
/** Onde a letra fica no alfabeto, 0 … 1. */
export const lugarDa = (letra) => (letra.charCodeAt(0) - 65) / 25;

/** A palavra impressa em (u, v) da página, ou null. */
export function palavraEm(...onde) {
  const p = impressaEm(...onde);
  const m = p && /\p{L}[\p{L}\p{M}]*(?:[-’'][\p{L}\p{M}]+)*/u.exec(p.inteira);
  return m && m[0].length > 1 ? m[0] : null;
}
/** … com tudo o que se sabe dela: { inteira, liga: um artigo, vai: uma página do livro }. */
export function impressaEm(pag, u, v, Wp, Hp, esquerda) {
  const x = u * Wp - (esquerda ? MARGEM.fora : MARGEM.dentro);
  const y = v * Hp - MARGEM.alto;
  const l = pag.itens.find((i) => y >= i.topo && y < i.base);
  return (l && l.palavras.find((q) => q.toca && x >= q.x - 0.06 && x <= q.x + q.w + 0.06)) || null;
}

/** A outra página e as que passam: as palavras do próprio livro, em ordem alfabética, a partir de uma letra. */
export function lista(palavras, letra, Wp, Hp, { esquerda, porCm }) {
  const c = document.createElement('canvas');
  c.width = Math.round(Wp * porCm);
  c.height = Math.round(Hp * porCm);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.scale(porCm / 100, porCm / 100);
  const x0 = (esquerda ? MARGEM.fora : MARGEM.dentro) * 100;
  const W = (Wp - MARGEM.dentro - MARGEM.fora) * 100;
  g.fillStyle = TINTA;
  g.fillRect(x0, 186, W, 2.2);
  g.font = `400 40px ${FAMILIA}`;
  let i = Math.max(0, palavras.findIndex((w) => inicial(w) >= letra));
  const col = W / 3;
  for (let k = 0; k < 3 && palavras.length; k++)
    for (let y = 290; y < (Hp - 1.7) * 100; y += 57, i++) g.fillText(palavras[i % palavras.length].slice(0, 17), x0 + k * col, y, col - 20);
  return c;
}
