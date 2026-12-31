// O que a IA faz pela leitura: o mapa do livro (capítulos, episódios, temas, personagens), o dicionário, a explicação de
// um trecho e a conversa. Tudo passa por servidor.mjs; sem ele, ou sem a chave, o resto do Folio não sente falta.
import { LANG, number, tr, trMessage } from './i18n.js';
import { acervo, mapaDe, pedir, porMapa } from './acervo.js';
import { ICON } from './icons.js';
import { $, choose, esc, typing } from './ui-common.js';
import { Frases } from './voz.js';

const ALCANCES = [
  ['perto', tr('Near here')],
  ['lido', tr('Up to here')],
  ['livro', tr('Whole book')],
];
const novoId = () => `c-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const dolares = (v) => (v < 0.01 ? tr('less than US$ {0}', number(0.01, 2)) : `US$ ${number(v, 2)}`);

/** O pouco de markdown que as respostas usam, e as páginas citadas como botões. */
function texto(s, nome) {
  const linha = (l) =>
    esc(l)
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s.,;:!?)]|$)/g, '$1<i>$2</i>')
      .replace(/\[{1,2}pp?\.? ?(\d+)(?:\s?[-–a]\s?(?:p\. ?)?\d+)?((?:[,;] ?(?:pp?\. ?)?\d+)*)\]{1,2}/g, (_, a, r) => [a, ...(r.match(/\d+/g) || [])].map((n) => `<button type="button" class="pag" data-pag="${n}">p. ${esc(nome(+n))}</button>`).join(' '));
  let out = '';
  let ul = false;
  for (const l of s.split('\n')) {
    const it = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(l);
    if (it) {
      if (!ul) (out += '<ul>'), (ul = true);
      out += `<li>${linha(it[1])}</li>`;
      continue;
    }
    if (ul) (out += '</ul>'), (ul = false);
    if (l.trim()) out += `<p>${linha(l.replace(/^#+\s*/, ''))}</p>`;
  }
  return out + (ul ? '</ul>' : '');
}

export class IaUI {
  initIa() {
    $('rb-ia').addEventListener('click', () => this.openConversa());
  }

  // ------------------------------------------------------------------ a chave, em Ajustes
  fillIa(box) {
    if (!box) return;
    if (!acervo.ligado) {
      box.innerHTML = `<h3>${tr('Artificial intelligence')}</h3><p class="quiet">${tr('The Folio server is not answering. Your books and notes are still here, and go to the library when it is back.')}</p>`;
      return;
    }
    const { pronta, modelo, servico } = acervo.ia || {};
    box.innerHTML = `<h3>${tr('Artificial intelligence')}</h3>
      <form class="card with"><input id="ia-chave" type="password" placeholder="${pronta ? tr('Change the Gemini key') : tr('Gemini key')}" aria-label="${tr('Gemini key')}" autocomplete="off" spellcheck="false"><button type="submit" class="btn main">${tr('Save')}</button></form>
      <p class="quiet">${tr('{0} The key stays on the Folio server only. When you map a book or ask something, its text goes to {1}.', pronta ? tr('On: {0}, at {1}.', esc(modelo), esc(servico)) : tr('Create a key at aistudio.google.com and paste it here.'), esc(servico || 'Google'))}</p>
      ${pronta ? `<button type="button" class="btn" data-act="ia-tirar">${tr('Turn the AI off')}</button>` : ''}`;
    const por = async (chave) => {
      try {
        acervo.ia = await (await pedir('ia', { method: 'PUT', dados: { chave } })).json();
        this.toast(chave ? tr('Key saved') : tr('AI turned off'), 2000);
        this.fillIa(box);
      } catch (e) {
        this.toast(e.message, 5000);
      }
    };
    typing(box.querySelector('input'));
    box.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = box.querySelector('input').value.trim();
      if (v) por(v);
    });
    const t = box.querySelector('[data-act="ia-tirar"]');
    if (t) t.addEventListener('click', () => por(''));
  }
  /** Sem chave (ou sem servidor), o que dizer no lugar. */
  semIa() {
    if (!acervo.ligado) return `<p class="quiet">${tr('The Folio server is not answering.')}</p>`;
    return `<p class="quiet">${tr('To use the AI, put your Gemini key in Settings.')}</p><button type="button" class="btn" data-act="ajustes">${tr('Open Settings')}</button>`;
  }
  ligaAjustes(box) {
    const b = box.querySelector('[data-act="ajustes"]');
    if (b)
      b.addEventListener('click', () => {
        this.openSettings();
        const c = $('ia-chave');
        if (c) c.scrollIntoView({ block: 'center' }), c.focus();
      });
  }

  // ------------------------------------------------------------------ o mapa
  async fillMapa(box) {
    const r = this.app.reader;
    const { meta } = r;
    const vivo = () => this.panelMode === 'book' && document.contains(box) && r.meta === meta;
    clearTimeout(this.mapaT);
    const mapa = await mapaDe(meta.id).catch(() => null);
    let x = {};
    if (acervo.ligado) x = await pedir(`livros/${encodeURIComponent(meta.id)}/andamento`).then((y) => y.json()).catch(() => x);
    const a = x.andamento;
    if (!vivo()) return;
    if (a && !a.pronto && !a.erro) {
      box.innerHTML = `<p>${a.fase === 'organizando' ? tr('Sorting chapters, themes and characters') : tr('Reading the book')}</p><div class="meter"><i style="width:${Math.max(3, Math.round((100 * a.feito) / a.total))}%"></i></div><p class="quiet">${tr('You can keep reading meanwhile.')}</p>`;
      this.mapaT = setTimeout(() => vivo() && this.fillMapa(box), 1500);
      this.app.vigiarMapa(meta.id);
      return;
    }
    if (mapa) return this.desenharMapa(box, mapa);
    // (ficou pronto sem ninguém olhando)
    if (x.mapa && x.mapa.paginas === meta.pages) {
      await this.app.chegouMapa(meta.id, x.mapa);
      return vivo() && this.desenharMapa(box, x.mapa);
    }
    this.oferecerMapa(box, a && a.erro && trMessage(a.erro));
  }

  oferecerMapa(box, erro = null) {
    const r = this.app.reader;
    const { text } = r;
    if (!acervo.ligado || !(acervo.ia && acervo.ia.pronta)) {
      box.innerHTML = `<p>${tr('The map shows the chapters, episodes, themes and characters of the book, so you can go straight to any of them.')}</p>${this.semIa()}`;
      return this.ligaAjustes(box);
    }
    if (!text.ready) {
      box.innerHTML = `<p class="quiet">${tr('Still reading the pages of this book.')}</p>`;
      this.mapaT = setTimeout(() => document.contains(box) && this.oferecerMapa(box, erro), 700);
      return;
    }
    if (text.empty) {
      box.innerHTML = `<p class="quiet">${tr('This book is a scan without recognised text: there is nothing to map.')}</p>`;
      return;
    }
    const letras = text.pages.reduce((s, p) => s + (p || '').length, 0);
    const { entra, sai } = acervo.ia.preco;
    const custo = ((letras / 3.3 + 3000) * entra + (letras / 45 + 4000) * sai) / 1e6;
    box.innerHTML = `${erro ? `<p>${tr('The analysis did not finish: {0}.', esc(erro))}</p>` : `<p>${tr('The AI reads the book and draws a map of its chapters, episodes, themes and characters. Then it dresses the book in a paper and a cover that suit it.')}</p>`}
      <button type="button" class="btn main" data-act="mapear">${erro ? tr('Try again') : tr('Map this book')}</button>
      <p class="quiet">${tr('The text goes to {0}. Estimated cost: {1} on a paid key, nothing on a free one. With a free key, Google may use the text to train its models, and people may read it.', esc(acervo.ia.servico), dolares(custo))}</p>`;
    box.querySelector('[data-act="mapear"]').addEventListener('click', () => this.mapear(box));
  }

  async mapear(box) {
    const r = this.app.reader;
    const { meta, text } = r;
    box.innerHTML = `<p>${tr('Sending the text')}</p><div class="meter"><i style="width:2%"></i></div>`;
    try {
      const m = await this.app.medirMargem().catch(() => null);
      if (m) meta.margens = m;
      await pedir(`livros/${encodeURIComponent(meta.id)}/analisar`, { dados: { titulo: meta.title, autor: meta.author, paginas: text.pages, sumario: r.outline || meta.outline || [], lingua: LANG } });
      this.app.vigiarMapa(meta.id);
      this.fillMapa(box);
    } catch (e) {
      this.oferecerMapa(box, e.message);
    }
  }

  desenharMapa(box, m) {
    const app = this.app;
    const r = app.reader;
    const N = r.meta.pages;
    const aqui = r.pageHere();
    const eps = m.episodios;
    const fim = (i) => Math.max(eps[i].pagina + 1, i + 1 < eps.length ? eps[i + 1].pagina : N + 1);
    // cada episódio no seu capítulo
    const caps = (m.capitulos.length ? m.capitulos : [{ pagina: 1, titulo: tr('The book'), resumo: '' }]).map((c) => ({ ...c, eps: [] }));
    eps.forEach((e, i) => {
      let k = 0;
      caps.forEach((c, j) => c.pagina <= e.pagina && (k = j));
      caps[k].eps.push(i);
    });
    let atual = 0;
    eps.forEach((e, i) => e.pagina <= aqui && (atual = i));
    let onde = 0;
    caps.forEach((c, j) => c.pagina <= aqui && (onde = j));
    const ep = (i) => `<li data-ep="${i}"${i === atual && eps[i].pagina <= aqui ? ' class="agora"' : ''}><button type="button" class="ir" data-ir="${i}"><span class="w"><b>${esc(eps[i].titulo)}</b><small>${esc(eps[i].resumo)}</small></span><span class="n">${esc(r.pageName(eps[i].pagina))}</span></button><button type="button" class="ib" data-toca="${i}" aria-label="${tr('Listen to {0}', esc(eps[i].titulo))}" title="${tr('Listen from here')}">${ICON.play}</button></li>`;
    const filtros = (l, k, nome) => (l.length ? `<h3>${nome}</h3><div class="chips">${l.map((t, i) => `<button type="button" class="chip" data-${k}="${i}" aria-pressed="false">${esc(t.nome)}</button>`).join('')}</div>` : '');
    const vestido = !!r.meta.antes;
    box.innerHTML = `<div class="mapa">
      ${m.sinopse ? `<p>${esc(m.sinopse)}</p>` : ''}
      ${m.genero || m.epoca ? `<p class="quiet">${esc([m.genero, m.epoca].filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1)).join('. '))}</p>` : ''}
      <div class="fita" role="img" aria-label="${tr('The episodes along the book')}">${eps.map((e, i) => `<button type="button" tabindex="-1" data-ir="${i}" title="${esc(e.titulo)}" style="left:${((e.pagina - 1) / N) * 100}%;width:${((Math.min(N + 1, fim(i)) - e.pagina) / N) * 100}%"></button>`).join('')}<i style="left:${((aqui - 0.5) / N) * 100}%"></i></div>
      ${filtros(m.temas, 'tema', tr('Themes'))}
      ${filtros(m.personagens, 'gente', tr('Characters'))}
      <p class="sobre" hidden></p>
      <h3>${tr('Chapters')}</h3>
      ${caps.map((c, j) => `<details${j === onde ? ' open' : ''}><summary><span class="w"><b>${esc(c.titulo)}</b>${c.resumo ? `<small>${esc(c.resumo)}</small>` : ''}</span><button type="button" class="btn n" data-page="${c.pagina}" aria-label="${tr('Go to {0}', esc(c.titulo))}">${esc(r.pageName(c.pagina))}</button></summary><ul>${c.eps.map(ep).join('')}</ul></details>`).join('')}
      <h3>${tr('The material')}</h3>
      <p class="quiet">${esc(m.material.motivo || '')}</p>
      <div class="line"><button type="button" class="btn${vestido ? '' : ' main'}" data-act="vestir">${vestido ? tr('Back to how it was') : tr('Dress the book like this')}</button><button type="button" class="btn" data-act="refazer">${tr('Map again')}</button></div>
    </div>`;
    const ir = (i) => {
      this.closePanel();
      r.goToPage(eps[i].pagina);
    };
    let filtro = null;
    const filtrar = (k, i, b) => {
      const mesmo = filtro && filtro[0] === k && filtro[1] === i;
      filtro = mesmo ? null : [k, i];
      box.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(!mesmo && x === b)));
      const t = filtro && (k === 'tema' ? m.temas : m.personagens)[i];
      const s = box.querySelector('.sobre');
      s.hidden = !t;
      if (t) s.textContent = t.descricao || t.quem;
      const tem = t && new Set(t.episodios);
      box.querySelectorAll('li[data-ep]').forEach((x) => (x.hidden = !!tem && !tem.has(+x.dataset.ep)));
      box.querySelectorAll('.fita [data-ir]').forEach((x) => x.classList.toggle('fora', !!tem && !tem.has(+x.dataset.ir)));
      box.querySelectorAll('details').forEach((d, j) => {
        const n = tem ? caps[j].eps.some((e) => tem.has(e)) : true;
        d.hidden = !n;
        d.open = tem ? n : j === onde;
      });
    };
    box.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.ir) return ir(+b.dataset.ir);
      if (b.dataset.page) return void e.preventDefault(); // (o painel leva: ui-book.js)
      if (b.dataset.tema) return filtrar('tema', +b.dataset.tema, b);
      if (b.dataset.gente) return filtrar('gente', +b.dataset.gente, b);
      if (b.dataset.toca) {
        const x = eps[+b.dataset.toca];
        const h = x.inicio && r.text.find(x.inicio.slice(0, 60), 40).find((q) => q.n === x.pagina);
        this.closePanel();
        r.goToPage(x.pagina);
        return void app.voz.daqui(x.pagina, h ? h.a : 0);
      }
      if (b.dataset.act === 'vestir') {
        if (r.meta.antes) app.despir(r.meta);
        else app.vestir(r.meta, m.material);
        const v = !!r.meta.antes;
        b.textContent = v ? tr('Back to how it was') : tr('Dress the book like this');
        b.classList.toggle('main', !v);
      }
      if (b.dataset.act === 'refazer') this.oferecerMapa(box);
    };
  }

  // ------------------------------------------------------------------ o dicionário
  /** A frase em volta de umas letras. */
  fraseDe(page, a) {
    const t = this.app.reader.text;
    const fs = new Frases(t);
    const f = fs.frase(fs.em(page, a));
    return f ? f.texto : (t.pages[page - 1] || '').slice(Math.max(0, a - 160), a + 160).replace(/\s+/g, ' ');
  }

  // ------------------------------------------------------------------ a conversa
  /** trecho: do que se fala; pergunta: já vai; rascunho: fica escrita, à espera; id: uma conversa de antes. */
  async openConversa({ trecho = '', pagina = null, pergunta = null, rascunho = '', id = null } = {}) {
    const r = this.app.reader;
    if (!r.isOpen) return;
    const c = (this.conversa = { id: id || novoId(), trecho, pagina: pagina || r.pageHere(), nova: !id });
    const body = this.openPanel(
      'conversa',
      tr('Conversation'),
      `<div class="conversa"><div class="falas" aria-live="polite"></div>
        <form class="dizer"><div class="seg" role="radiogroup" aria-label="${tr('What the AI reads to answer')}">${ALCANCES.map(([k, n]) => `<button type="button" role="radio" data-alcance="${k}">${n}</button>`).join('')}</div>
        <div class="card with"><textarea rows="1" placeholder="${tr('Ask about the book')}" aria-label="${tr('Your question')}"></textarea><button type="submit" class="ib" aria-label="${tr('Send')}" title="${tr('Send')}">${ICON.up}</button></div></form></div>`,
      `<button type="button" class="ib" data-act="antigas" aria-label="${tr('Earlier conversations')}" title="${tr('Earlier conversations')}">${ICON.index}</button>`,
    );
    const falas = body.querySelector('.falas');
    const area = body.querySelector('textarea');
    const nome = (n) => r.pageName(n);
    const vivo = () => this.conversa === c && this.panelMode === 'conversa';
    this.alcance ||= 'perto';
    choose(body, 'alcance', this.alcance);
    body.querySelector('.seg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-alcance]');
      if (!b) return;
      this.alcance = b.dataset.alcance;
      choose(body, 'alcance', this.alcance);
    });
    this.panel.querySelector('[data-act="antigas"]').addEventListener('click', () => this.openConversas());
    const crescer = () => {
      area.style.height = 'auto';
      area.style.height = `${Math.min(160, area.scrollHeight)}px`;
    };
    const fala = (quem, s) => {
      const d = document.createElement('div');
      d.className = `fala ${quem}`;
      d.innerHTML = quem === 'voce' ? `<p>${esc(s)}</p>` : texto(s, nome);
      falas.append(d);
      return d;
    };
    const guardar = (d, s) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      b.textContent = tr('Keep it in the notes');
      b.addEventListener('click', async () => {
        const page = c.pagina;
        const p = r.text.pages[page - 1] || '';
        const h = c.trecho && r.text.find(c.trecho.slice(0, 80), 30).find((x) => x.n === page);
        await r.guardarNota({ id: `n-${novoId().slice(2)}`, livro: r.meta.id, page, a: h ? h.a : 0, b: h ? Math.min(p.length, h.a + c.trecho.length) : 0, trecho: c.trecho.slice(0, 400), texto: s.replace(/\*\*/g, ''), criada: Date.now() });
        b.textContent = tr('Kept');
        b.disabled = true;
      });
      d.append(b);
    };
    const mostrarTrecho = () => c.trecho && falas.insertAdjacentHTML('afterbegin', `<q>${esc(c.trecho)}</q>`);
    if (id) {
      const x = await pedir(`conversas/${id}`).then((q) => q.json()).catch(() => null);
      if (!vivo()) return;
      if (x) {
        c.trecho = x.trecho || '';
        c.pagina = x.pagina || c.pagina;
        mostrarTrecho();
        for (const m of x.mensagens) {
          const d = fala(m.quem, m.texto);
          if (m.quem === 'ia') guardar(d, m.texto);
        }
        falas.lastElementChild && falas.lastElementChild.scrollIntoView({ block: 'start' });
      }
    } else mostrarTrecho();
    if (!acervo.ligado || !(acervo.ia && acervo.ia.pronta)) {
      body.querySelector('.dizer').outerHTML = `<div class="dizer">${this.semIa()}</div>`;
      return this.ligaAjustes(body);
    }

    const perguntar = async (q) => {
      if (!q || c.ocupada) return;
      c.ocupada = true;
      falas.querySelectorAll('.ideias').forEach((x) => x.remove());
      fala('voce', q);
      const d = fala('ia', '');
      d.innerHTML = `<p class="quiet">${tr('Reading')}</p>`;
      d.scrollIntoView({ block: 'end' });
      let s = '';
      try {
        const resp = await pedir('conversa', { dados: { id: c.id, livro: r.meta.id, titulo: r.meta.title, autor: r.meta.author, trecho: c.trecho, pagina: c.pagina, pergunta: q, alcance: this.alcance, contexto: this.contexto(c.pagina), lingua: LANG } });
        const ler = resp.body.getReader();
        const dec = new TextDecoder();
        let resto = '';
        for (;;) {
          const { done, value } = await ler.read();
          if (done) break;
          resto += dec.decode(value, { stream: true });
          const ls = resto.split('\n\n');
          resto = ls.pop();
          for (const l of ls) {
            const m = JSON.parse(l.slice(5));
            if (m.erro) throw new Error(trMessage(m.erro));
            if (m.t) s += m.t;
          }
          if (!vivo()) continue; // (a resposta continua a ser guardada no servidor)
          const p = this.panelBody;
          const noFim = p.scrollHeight - p.scrollTop - p.clientHeight < 80;
          d.innerHTML = texto(s, nome);
          if (noFim) p.scrollTop = p.scrollHeight;
        }
        if (s) guardar(d, s);
      } catch (e) {
        d.innerHTML = `${texto(s, nome)}<p class="quiet">${esc(e.message || tr('No answer came'))}</p>`;
      }
      c.ocupada = false;
      if (vivo()) this.panelBody.scrollTop = this.panelBody.scrollHeight;
    };
    const enviar = () => {
      const q = area.value.trim();
      if (!q || c.ocupada) return;
      area.value = '';
      crescer();
      perguntar(q);
    };
    body.querySelector('.dizer').addEventListener('submit', (e) => {
      e.preventDefault();
      enviar();
    });
    area.addEventListener('input', crescer);
    area.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        enviar();
      }
    });
    body.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.pag) {
        if (window.innerWidth < 700) this.closePanel();
        r.goToPage(+b.dataset.pag);
      }
      if (b.dataset.ideia) perguntar(b.textContent);
    };
    if (!id && !pergunta && !rascunho) {
      const ideias = c.trecho ? [tr('Explain this passage'), tr('Explain it in a simpler way'), tr('Why does this matter in the book?')] : [tr('Sum up what I have read so far'), tr('Who appears on these pages?'), tr('What is the main idea of this chapter?')];
      falas.insertAdjacentHTML('beforeend', `<div class="ideias">${ideias.map((x) => `<button type="button" class="btn" data-ideia="1">${x}</button>`).join('')}</div>`);
    }
    area.value = rascunho;
    crescer();
    if (pergunta) perguntar(pergunta);
    else area.focus({ preventScroll: true });
  }

  /** O que a IA recebe do livro, conforme o alcance escolhido. */
  contexto(pagina) {
    const r = this.app.reader;
    const { pages } = r.text;
    const N = r.meta.pages;
    const aqui = Math.max(pagina || 1, r.pageHere() + (r.solo ? 0 : 1));
    const [a, b] = this.alcance === 'livro' ? [1, N] : this.alcance === 'lido' ? [1, Math.min(N, aqui)] : [Math.max(1, pagina - 5), Math.min(N, pagina + 3)];
    const out = [];
    for (let n = a; n <= b; n++) if (pages[n - 1]) out.push([n, pages[n - 1]]);
    return out;
  }

  async openConversas() {
    const r = this.app.reader;
    const body = this.openPanel('conversas', tr('Conversations'), `<p class="quiet">${tr('Looking')}</p>`, `<button type="button" class="ib" data-act="nova" aria-label="${tr('New conversation')}" title="${tr('New conversation')}">${ICON.plus}</button>`);
    this.panel.querySelector('[data-act="nova"]').addEventListener('click', () => this.openConversa());
    const l = await pedir(`conversas?livro=${encodeURIComponent(r.meta.id)}`).then((x) => x.json()).catch(() => null);
    if (this.panelMode !== 'conversas') return;
    if (!l) return void (body.innerHTML = `<p class="quiet">${tr('The Folio server is not answering.')}</p>`);
    body.innerHTML = l.length
      ? `<ul class="rows conversas">${l.map((c) => `<li><button type="button" class="escrita" data-c="${esc(c.id)}"><span class="w">${c.trecho ? `<q>${esc(c.trecho)}</q>` : ''}${esc(c.titulo)}</span><span class="n">${c.pagina ? esc(r.pageName(c.pagina)) : ''}</span></button><button type="button" class="ib" data-x="${esc(c.id)}" aria-label="${tr('Delete the conversation')}" title="${tr('Delete the conversation')}">${ICON.trash}</button></li>`).join('')}</ul>`
      : `<p class="quiet">${tr('No conversations about this book yet.')}</p>`;
    body.onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.c) return this.openConversa({ id: b.dataset.c });
      if (b.dataset.x) {
        await pedir(`conversas/${b.dataset.x}`, { method: 'DELETE' }).catch((err) => this.toast(err.message, 4000));
        this.openConversas();
      }
    };
  }
}

// ------------------------------------------------------------------ o livro vestido como o que conta (misturado ao App)
const PAPEIS = { comum: 'wove', branco: 'bright', antigo: 'antique', linho: 'laid', biblia: 'bible', jornal: 'news', brilhante: 'coated', pergaminho: 'parchment', papiro: 'papyrus' };
export class Vestir {
  vestir(meta, m) {
    if (!meta.antes) meta.antes = { paper: meta.paper || null, look: { ...meta.look } };
    this.setLook(meta, {
      material: m.capa === 'couro' ? 'leather' : 'cloth',
      ...(m.cor && { cloth: m.cor }),
      ...((m.capa === 'couro' || m.idade > 0.45) && { coverMode: 'cloth' }), // (gravada: uma capa impressa não ficaria antiga)
    });
    this.setBookPaper(meta, { v: 2, type: PAPEIS[m.papel] || 'wove', age: m.idade, wear: m.uso, rasgos: m.rasgos, queimado: m.queimado });
  }
  despir(meta) {
    const a = meta.antes;
    if (!a) return;
    delete meta.antes;
    this.setLook(meta, a.look);
    this.setBookPaper(meta, a.paper);
  }

  /** Quanto as folhas podem perder sem perder palavras (cm): as margens de fora, do alto e do pé. */
  async medirMargem() {
    const r = this.reader;
    const { text, d, meta } = r;
    const N = meta.pages;
    const ns = [...new Set([0.1, 0.17, 0.25, 0.33, 0.42, 0.5, 0.58, 0.67, 0.75, 0.83, 0.9].map((k) => Math.max(1, Math.round(k * N))))];
    const l = [];
    for (const n of ns) {
      const t = await new Promise((ok) => {
        const x = text.words(n, ok);
        if (x) ok(x);
        setTimeout(() => ok(null), 3000);
      });
      if (!t || t.lines.length < 3) continue;
      const x0 = Math.min(...t.lines.map((q) => q.x0));
      const x1 = Math.max(...t.lines.map((q) => q.x1));
      const y0 = Math.min(...t.lines.map((q) => q.y0));
      const y1 = Math.max(...t.lines.map((q) => q.y1));
      const fora = (n - (d.from || 1)) % 2 === 0 ? 1 - x1 : x0;
      l.push([fora * d.Wp, y0 * d.Hp, (1 - y1) * d.Hp]);
    }
    if (!l.length) return [0.6, 0.6, 0.6];
    return [0, 1, 2].map((i) => {
      const v = l.map((x) => x[i]).sort((a, b) => a - b);
      return Math.round(Math.min(2.2, Math.max(0.2, 0.92 * v[Math.floor(v.length * 0.12)])) * 100) / 100;
    });
  }

  /** Espera o mapa de um livro ficar pronto; aí o livro se veste, se ainda está como veio. */
  vigiarMapa(id) {
    const v = (this.vigias ||= new Map());
    if (v.has(id)) return;
    const olhar = async () => {
      const x = await pedir(`livros/${encodeURIComponent(id)}/andamento`).then((r) => r.json()).catch(() => null);
      const a = x && x.andamento;
      if (!x || (a && !a.pronto && !a.erro)) return v.set(id, setTimeout(olhar, 2500));
      v.delete(id);
      if (!x.mapa) return;
      const meta = await this.chegouMapa(id, x.mapa);
      const r = this.reader;
      const p = this.ui.panelMode === 'book' && this.ui.panelBody.querySelector('[data-pane="mapa"]');
      if (p && !p.hidden && meta && r.meta === meta) this.ui.fillMapa(p);
    };
    v.set(id, setTimeout(olhar, 800));
  }

  /** Guarda o mapa que o servidor fez e veste o livro. → a ficha do livro, se ele ainda está aqui. */
  async chegouMapa(id, mapa) {
    await porMapa(mapa);
    const r = this.reader;
    const meta = r.isOpen && r.meta.id === id ? r.meta : this.metas.find((m) => m.id === id);
    if (!meta) return null;
    if (!meta.paper && !meta.antes) this.vestir(meta, mapa.material);
    this.ui.toast(tr('Map ready: {0}', meta.title), 4000);
    return meta;
  }
}
