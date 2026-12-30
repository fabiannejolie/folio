# Consertos pequenos e a primeira abertura: plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** quatro defeitos pequenos do site corrigidos, e a primeira vez de cada coisa sem a página travar no Windows.

**Como:** os consertos pequenos são trocas de uma linha, cada um com seu teste. A travada sai de três lugares: a conta cara de cada
programa da placa de vídeo passa a estar escrita uma vez só, os programas são preparados em segundo plano, e para os dois lugares
onde desenham (a tela e os quadros desfocados).

**Tecnologia:** módulos ES sem compilação, three.js r170 (em `vendor/`), `node:test`.

**Projeto:** [2026-12-29-primeira-abertura-design.md](../specs/2026-12-29-primeira-abertura-design.md)

**Execução:** ramo local `primeira-abertura`. As tarefas 1 a 4 vão juntas para um modelo mais simples; as de 5 a 7 ficam nesta sessão.

## Global Constraints

- Commits: uma frase em português, sem `Co-Authored-By` nem outra menção ao Claude. Nada de `git push`, `npm run site` ou `wrangler`.
- Não abrir nem mudar `dados/`, `.env`, `android/`, `desktop/`, `vendor/`.
- Comentários novos em `js/` são em português e só quando dizem um porquê; os testes são em inglês, como os que já existem.
- Texto que a pessoa lê passa por `tr()`, com a entrada em `js/lang/pt.js`.
- A imagem é a de hoje: sombra da mesa sem nenhuma diferença; desgaste das folhas com no máximo 1/255.
- `npm test` passa inteiro no fim de cada tarefa. Nenhuma dependência nova.

## Review Focus

- Um nome de página com aspas ou `&` dentro de um atributo (`aria-label`, `title`): aparece igual, não corta o atributo. (tarefa 4)
- Quem toca em "Estante" e muda de ideia enquanto ela se prepara: um segundo toque a cancela, e um livro aberto no meio não é
  coberto por ela. (tarefa 6)
- Uma placa de vídeo que não avisa quando o programa está pronto: a estante abre mesmo assim, após no máximo 8 s. (tarefa 6)
- Livro sem desgaste nenhum: abre como hoje. (tarefa 5)
- Telefone com um EPUB na frente (um botão a mais, "Tipo"): todos os botões cabem. (tarefa 1)

---

### Task 1: a barra no telefone

**Files:**
- Modify: `css/app.css` (dentro de `@media (max-width: 900px)`, perto da linha 2840)
- Test: `test/interface.test.mjs` (novo)

- [x] **Step 1: o teste que falha.** Criar `test/interface.test.mjs`:

```js
// What the page shows: its bar on a phone, its words in Portuguese, and what a PDF says of itself, which is text and nothing more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('every button of the bar has its place on a phone', () => {
  const bar = /<header id="bar">([\s\S]*?)<\/header>/.exec(read('index.html'))[1];
  const kinds = [...bar.matchAll(/<button[^>]* class="ib([^"]*)" id="([^"]+)"/g)].filter(([, , id]) => id !== 'cheia-btn').map(([, kind]) => kind.trim()); // (that one is hidden there)
  const room = [...read('css/app.css').matchAll(/width: min\(\d+px, calc\(\(100vw - \d+px\) \/ (\d+)\)\);/g)].map((m) => +m[1]);
  assert.deepEqual(room, [kinds.filter((k) => k !== 's').length, kinds.filter((k) => k !== 'r').length]); // reading, on the shelf
});
```

- [x] **Step 2: ver falhar.** `node --import ./scripts/test-three.mjs --test test/interface.test.mjs` → falha com `[ 9 ]` em vez de `[ 10, 11 ]`.
- [x] **Step 3: a mudança.** Em `css/app.css`: `width: min(56px, calc((100vw - 20px) / 9));` passa a `width: min(56px, calc((100vw - 20px) / 10));`; e
  logo abaixo, em `body[data-mode='shelf'] #bar .ib`, `width: 46px;` passa a `width: min(46px, calc((100vw - 12px) / 11));`. Só esses dois:
  o `width: 46px;` de `#tray .ib` e de `.tray-tools button` fica.
- [x] **Step 4: ver passar** (o mesmo comando) e `npm test`.
- [x] **Step 5: commit** `Todos os botões da barra cabem no telefone`

### Task 2: os textos em português

**Files:**
- Modify: `js/bookcase.js:186`, `js/reader.js:285`, `js/library.js:351`, `js/store.js:113`, `js/drive.js:38,47,48,54,68`, `js/sync.js:58,59`, `js/lang/pt.js`
- Test: `test/interface.test.mjs`

- [x] **Step 1: o teste que falha.** Acrescentar a `test/interface.test.mjs`:

```js
test('all that is said has its Portuguese', async () => {
  const { PT } = await import('../js/lang/pt.js');
  const alike = ['p. {0}'];
  const scripts = ['js/', 'js/dict/', 'js/type/'].flatMap((d) => readdirSync(new URL(`../${d}`, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => d + f));
  const bare = [], missing = [];
  for (const f of scripts)
    for (const line of read(f).split('\n').filter((l) => !l.startsWith('//'))) {
      if (/Error\(\s*['"`]\p{Lu}/u.test(line)) bare.push(`${f}: ${line.trim()}`); // (what begins with a capital is for people to read)
      for (const [, , text] of line.matchAll(/\btr\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) {
        const key = text.replace(/\\(.)/g, '$1');
        if (!(key in PT) && !alike.includes(key)) missing.push(`${f}: ${key}`);
      }
    }
  assert.deepEqual([bare, missing], [[], []]);
});
```

- [x] **Step 2: ver falhar**: a lista traz nove erros sem `tr` (drive, library, reader, store, sync) e `js/ui-dicts.js: Remove {0}`.
- [x] **Step 3: a mudança.** Cada texto abaixo passa por `tr()`; os três arquivos que ainda não têm `tr` (`bookcase.js`, `store.js`, `drive.js`)
  ganham `import { tr } from './i18n.js';` junto dos outros `import`. Em `js/lang/pt.js`, as entradas novas ficam ao lado das parecidas.

| Onde | Texto em `tr()` | Em `pt.js` |
|---|---|---|
| `bookcase.js` `nameOf` | `'Shelf'` e `'Library'` | já existe; `'Biblioteca'` |
| `reader.js` `bringDoc` | `'The PDF file for this book is missing.'` | já existe |
| `library.js:351` | `'A text could not be drawn for the PDF.'` | `'Não foi possível desenhar um dos textos no PDF.'` |
| `store.js:113` | `'No room left on this device'` | `'Não há espaço neste aparelho'` |
| `drive.js:38,54` | `'Offline'` | `'Sem conexão'` |
| `drive.js:47` | `'Sign in again'` | `'Entre de novo na sua conta Google'` |
| `drive.js:48` | `'Signing in failed ({0})', res.status` | `'Não foi possível entrar ({0})'` |
| `drive.js:68` | `'Google Drive is full'` | `'O Google Drive está cheio'` |
| `sync.js:58` | `'Drive was written by a newer Folio: update this one'` | `'O Drive foi gravado por um Folio mais novo: atualize este'` |
| `sync.js:59` | `'Can’t read {0}', name` | `'Não foi possível ler {0}'` |
| (já está em `ui-dicts.js`) | `'Remove {0}'` | `'Remover {0}'` |

- [x] **Step 4: ver passar** e `npm test`.
- [x] **Step 5: commit** `Os avisos e os nomes que ainda apareciam em inglês`

### Task 3: o dicionário não pergunta ao servidor

**Files:**
- Modify: `js/store.js` (`getMade`, linha 154)
- Test: `test/store.test.mjs` (novo)

- [x] **Step 1: o teste que falha.** Criar `test/store.test.mjs`:

```js
// What is kept in the browser, and when the server is asked for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getFile } from '../js/store.js';

test('a book from another device is asked of the server; a dictionary, which is never there, is not', async () => {
  const later = (req) => (setTimeout(() => req.onsuccess()), req);
  const empty = () => {
    const t = { objectStore: () => ({ get: () => later({}) }) };
    setTimeout(() => t.oncomplete(), 5);
    return t;
  };
  globalThis.indexedDB = { open: () => later({ result: { transaction: empty } }) };
  const asked = [];
  globalThis.fetch = async (url) => (asked.push(url), new Response('{}', { status: 404 }));
  assert.equal(await getFile('~dict/index'), undefined);
  assert.equal(await getFile('a-book'), undefined);
  assert.deepEqual(asked, ['api/arquivos/a-book/pdf']);
});
```

- [x] **Step 2: ver falhar**: `node --import ./scripts/test-three.mjs --test test/store.test.mjs` → há também `api/arquivos/~dict%2Findex/pdf`.
- [x] **Step 3: a mudança.** Em `getMade`: `const veio = await trazerLivro(id);` passa a
  `const veio = id.startsWith('~dict/') ? null : await trazerLivro(id);` e o comentário acima dela ganha ` (os dicionários nunca estão lá)`.
- [x] **Step 4: ver passar** e `npm test`.
- [x] **Step 5: commit** `Um dicionário não é mais procurado no servidor`

### Task 4: os nomes de página são só texto

**Files:**
- Modify: `js/ui.js:459`, `js/ui-panel.js:476,482`, `js/ui-book.js:152`
- Test: `test/interface.test.mjs`

**Interfaces:** `esc(s)` de `js/ui-common.js`, já importado nos três arquivos.

- [x] **Step 1: o teste que falha.** Acrescentar a `test/interface.test.mjs`:

```js
// (a page that takes everything and shows nothing)
const nothing = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? [][k].bind([]) : k === 'length' ? 0 : k === 'then' ? undefined : nothing),
  set: () => true,
  apply: () => nothing,
  construct: () => nothing,
});
const stop = new Error('written');
/** The panel as it is written, before it is put on the page. */
async function written(run) {
  let html = '';
  await (async () => run((mode, title, body) => { html = body; throw stop; }))().catch((e) => { if (e !== stop) throw e; });
  return html;
}

test('the names a PDF gives its pages are text, wherever they stand', async () => {
  Object.assign(globalThis, { document: nothing, window: globalThis, location: new URL('https://folio.test/') });
  await import('../js/shelf.js'); // (first: the modules lean on one another)
  const { UI } = await import('../js/ui.js');
  const BAD = '"><img src=x onerror="alert(1)">';
  const meta = { id: 'b', title: 'A book', pages: 3, spread: 1, look: {}, nums: { labels: [BAD, BAD, BAD] }, outline: [{ title: 'One', page: 1, depth: 0 }] };
  const app = { shelves: [], metas: [] };
  const ui = { clothTiles: () => '', kinds: () => '' };
  const reader = { isOpen: true, meta, s: 1, d: { Wp: 1, Hp: 1 }, pageHere: () => 1, pageName: () => BAD };
  const back = { setAttribute() {} };
  globalThis.document = { getElementById: () => back };
  UI.prototype.setFinger.call(ui, BAD);
  const all = [
    back.innerHTML,
    await written((openPanel) => UI.prototype.openDetails.call({ ...ui, app: { ...app, reader: { isOpen: false } }, openPanel }, meta)),
    await written((openPanel) => UI.prototype.openDetails.call({ ...ui, app: { ...app, reader }, openPanel }, meta)),
    await written((openPanel) => UI.prototype.openBook.call({ ...ui, app: { ...app, reader }, searched: reader, openPanel })),
  ];
  for (const [i, html] of all.entries()) {
    assert.ok(html.includes('&quot;&gt;&lt;img'), `${i}: it is there`);
    assert.ok(!html.includes('"><img src=x'), `${i}: as text`);
  }
});
```

- [x] **Step 2: ver falhar**: `0: it is there`.
- [x] **Step 3: a mudança.** `esc()` em volta de cada nome:
  - `ui.js` `setFinger`: `<span>${esc(page)}</span>` (o `nameIt` da linha seguinte fica: ele escreve o atributo pelo DOM);
  - `ui-panel.js:476`: `tr('Go on reading at page {0}', esc(nums.name(page)))`;
  - `ui-panel.js:482`: o nome no botão, `${spread ? esc(nums.name(page)) : ''}`, e os dois da linha `quiet`,
    `${reading ? `${esc(nums.name(page))} / ${esc(nums.name(meta.pages))}` : meta.pages}`;
  - `ui-book.js:152`: `${o.page ? esc(r.pageName(o.page)) : ''}`.
- [x] **Step 4: ver passar** e `npm test`.
- [x] **Step 5: commit** `Os nomes que um PDF dá às páginas entram na tela só como texto`

### Task 5: a sombra e o desgaste com a conta escrita uma vez só

**Files:**
- Modify: `js/stage.js` (`PASS` e os `uniforms` dele), `js/years.js` (`FALTA`, construtor, `desenharFalta`), `js/reader.js` (`warm`)
- Test: `test/programas.test.mjs` (novo)

**Interfaces:** Produces: `Years.warm(): Promise<void>` (os programas `contorno`, `stain` e `shape`, feitos para um alvo que não é a tela).

- [x] **Step 1: o teste que falha.** Em `test/programas.test.mjs`, `the costly functions of a graphics program are called from one place each`:
  lê os textos de `PASS` e `FALTA` e conta as chamadas (sem a definição): `covers` 1, `hide` 1, `perda` 1. Hoje: 4, 2 e 3.
- [x] **Step 2: a sombra.** `uniform int luzes` (valor 4) limita um laço por caixa: janela, lâmpada 0, lâmpada 1, reflexo. Direção, altura, tamanho e
  distância de cada uma em vetores calculados antes; `tapa[0..2]` são `ok`, `of0`, `of1`; o reflexo soma em `mir`. `hide` recebe os quatro
  valores escolhidos pelo `if` que hoje a chama duas vezes.
- [x] **Step 3: o desgaste.** `uniform int lados` (valor 3) limita o laço das três margens em `FALTA`. `contorno` nasce no construtor. `Reader.warm()`
  chama `Years.warm()` antes de preparar o livro, sem esperar por ele.
- [x] **Step 4: conferir.** Teste, `npm test`; a sombra igual à de hoje em 3 luzes × estante e livro aberto; o desgaste igual (≤ 1/255); tempo por
  desenho não maior que o de hoje.
- [x] **Step 5: commit** `A primeira abertura trava menos: as contas caras da placa de vídeo estão escritas uma vez só`

### Task 6: a estante nova pronta antes de aparecer

**Files:**
- Modify: `js/haze.js`, `js/bookcase.js` (`stepBack`, `update`, `draw`), `js/shelf.js` (`drawParting`)
- Test: `test/programas.test.mjs`

**Interfaces:** Produces: `Haze.ready(what, cam, scene): Promise<void>`; `Bookcase.warmUp(): Promise<void>` (a cada ida: ler um livro manda os programas embora; no máximo 8 s).

- [x] **Step 1: o teste que falha.** `what is seen out of focus has its programs made for both places it is drawn to`: com um `renderer` de mentira, `Haze.ready`
  chama `compileAsync` com o alvo `null` e com `haze.rt[0]`, e no fim o alvo é `null`.
- [x] **Step 2: `Haze.ready`.** Pede para a tela e para `rt[0]`, espera os dois (o three.js só espera pelos pedidos por último).
- [x] **Step 3: `Bookcase`.** `stepBack` espera `warmUp()` e só depois confere se ainda é para ir (cancelado, livro aberto, sem estante). `update`, ao
  terminar de montar em segundo plano, chama `warmUp()`.
- [x] **Step 4: as coisas da barra.** `app.mesa.grupo` visível numa passada só: a primeira, junto da parede, em `Shelf.drawParting`; a última, por cima de tudo, em `Bookcase.draw`.
- [x] **Step 5: conferir** num navegador frio: maior parada da página na ida à estante abaixo de 0,3 s; segundo toque cancela; fotos antes e depois
  em três luzes.
- [x] **Step 6: commit** `A estante nova abre sem travar, e a barra é desenhada uma vez só`

### Task 6b: os programas pedidos todos juntos

Acrescentada ao medir a tarefa 7: com 60 livros, a primeira abertura ainda levava 8,5 s, com os programas feitos um de cada vez.

- [x] O teste que falha: `Stage` pede o programa da sombra ao ser criado, para `fine`, e deixa o alvo em `null`.
- [x] `Stage`: `renderer.compile(this.pass, this.cam)` no fim do construtor. `App.draw`: `renderer.compile(this.scene, cam)` antes do primeiro quadro.
- [x] Conferir: estante em 4,7 s; seis reaberturas do mesmo navegador sem tradução repetida; a mesma imagem.
- [x] Commit `Os programas da primeira abertura são pedidos todos juntos, e a sombra antes de tudo`

### Task 6c: nada para depois que a estante aparece

Acrescentada depois da revisão final. A primeira troca de prateleira parava 3,0 s, e não os 0,2 s medidos antes (o navegador do teste ainda guardava
os programas); e, com os programas do livro pedidos todos de uma vez, a tela parava 1,5 a 2,6 s logo depois de a estante aparecer, e 0,6 a 0,7 s num dia comum.

**Files:** `js/haze.js`, `js/loupe.js`, `js/reader.js`, `js/years.js`, `js/bookcase.js`, `test/programas.test.mjs`, `test/bookcase.test.mjs`

- [x] Os testes que falham: com o three.js de verdade sobre uma placa de mentira, o desfoque e a lupa não pedem nenhum programa que a tela já tenha; os
  programas do livro são pedidos dois de cada vez, e todos os que faltam quando alguém abre um livro; a estante espera a vez deles para se armar sozinha.
- [x] `quadro(w, h, options)` em `js/haze.js`: um `WebGLRenderTarget` com as cores da tela (`isXRRenderTarget`, `SRGBColorSpace`, `RGBA8`), usado por `Haze` e `Loupe`.
  `Haze` pede os dois programas do desfoque ao nascer; `Haze.ready` só espera pelos da tela.
- [x] `Years.asks()` no lugar de `Years.warm()`: três pedidos, cada um feito na sua vez. `Reader.warm()` faz os pedidos em duas filas; `Reader.hurry()`, em `open`, faz os que faltam.
- [x] `Bookcase.update` só arma a estante sozinha quando `reader.cold` está vazio.
- [x] Conferir: nada para mais de 0,3 s depois da estante, na primeira visita e num dia comum; reabrir continua em 2,0 s; as mesmas imagens.
- [x] Commit `Depois que a estante aparece, nada mais trava: …`
- [x] Depois da revisão: nenhum pedido segura a fila por mais de 8 s; testes para `open`, `warmPaper` e o formato do quadro. Commit `Uma placa de vídeo que nunca
  avisa não segura a fila dos programas do livro`

### Task 7: medir e fechar

- [x] Navegador frio, 60 livros, antes e depois: partida, primeiro livro, estante, e de novo. Uma medição por vez.
- [x] Telefone de 320 a 430 px: nenhum botão fora da tela, na estante e lendo, também com um EPUB.
- [x] Sem erros no console; `npm test`.
- [x] "Como ficou" no projeto, com os números medidos; commit.
