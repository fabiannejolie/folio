# Texto digitado: plano

**Objetivo:** escrever na página pelo teclado, com a fonte Caveat, no site e no app.
**Projeto:** [2026-12-24-texto-e-sincronizacao-design.md](../specs/2026-12-24-texto-e-sincronizacao-design.md), seção 2.
**Execução:** nesta sessão, tarefa a tarefa.

## Como

Um texto é uma marca a mais na lista `strokes` da página: `{ tool: 'text', text, lines, wide, pts, w, c, a, tilt }`.
`pts` são os quatro cantos da caixa, em u, v (o primeiro é a origem) e `w` é o tamanho da letra, em larguras de página.
Assim, tudo que lê os pontos de uma marca (backup, lista, livro recomposto) funciona sem saber de textos.
`lines` guarda a quebra feita ao escrever, para que nenhum aparelho quebre de outro jeito.

No PDF o texto entra como imagem em alta resolução, não como contornos: só o navegador aplica as letras alternadas da
Caveat, e assim o PDF sai igual à tela.

## Tarefas

- [x] 1. `js/handtext.js` (sem dependências) e `test/handtext.test.mjs`: `wrap(text, width, measure)`, `corners(u, v, w, h, tilt, aspect)`, `hitText(s, u, v, r, aspect)`, `makeText(...)`, `drawText(ctx, s, W, H)`, `handReady()`.
- [x] 2. `js/ink.js`: desenhar, apagar com a borracha, `textAt`, `lift`/`carry`/`drop`, `swap` como um só passo de desfazer.
- [x] 3. `js/texting.js`: o campo sobre a página e a barra (cores, menor, maior, apagar, pronto); gestos em `js/gestures.js`; botão na bandeja, tecla T.
- [x] 4. `js/library.js`: o texto no PDF exportado, também em páginas giradas.
- [x] 5. No navegador, com mouse e toque: criar, reabrir, mover, editar, desfazer, apagar, exportar, backup.

## O que mais pode dar errado

- Colar um texto longo perto da borda: quebra dentro da página.
- Fechar o livro ou o app com o campo aberto: o texto é guardado.
- Virar a página com o campo aberto: o texto é guardado na página dele.
- Tocar com o dedo depois de usar a caneta: ainda abre o teclado.
- Uma segunda ponta de dedo (pinça) no meio de um arrasto: o texto volta ao lugar.
