# Zoom, texto digitado e sincronização

## Objetivo

Ler e anotar os mesmos livros no site e no app Android, continuando de onde parou. Uso pessoal: uma pessoa, vários aparelhos.

Ordem: zoom, texto, sincronização. Cada parte vale para o site e para o app, que usam o mesmo código.

## 1. Zoom (feito)

Botões − e + na bandeja, com a porcentagem no meio; tocar nela volta a 100%. 100% é o tamanho de repouso da página.
Abaixo de 768 px de largura os botões somem por falta de espaço; ali o zoom continua sendo a pinça.

## 2. Texto digitado

- Ferramenta "Texto" na bandeja: tocar na página, digitar ali mesmo, com quebra de linha.
- Fonte **Caveat** (licença OFL), incluída no projeto para funcionar offline, com os acentos do português.
- Cores da caneta e tamanho ajustável. Uma inclinação leve, sorteada ao criar e guardada com o texto.
- Tocar num texto com a ferramenta: editar, mover, mudar cor e tamanho, apagar. Texto vazio some.
- Entra no desfazer/refazer, no backup, na lista de anotações e no PDF exportado.

### Caminhos

| Caminho | Troca | Decisão |
|---|---|---|
| Guardar junto dos traços da página, com um tipo próprio | Backup e desfazer já funcionam; todo código que lê traços precisa conhecer o tipo novo | **Escolhido** |
| Converter o texto em traços de caneta | Quase nada muda; não dá para editar depois | Descartado |
| Usar as notas adesivas do PR #8 do original | Pronto; mas é um papelzinho, não texto na página | Descartado |

No PDF, o texto vai como imagem em alta resolução: sai igual à tela em qualquer aparelho, mas não é pesquisável.

## 3. Sincronização

- "Entrar com Google" nos ajustes. Os dados ficam numa pasta "Folio" do Google Drive da própria pessoa.
- Sincroniza livros (PDF, capa e o arquivo de origem de um EPUB ou texto), posição de leitura, marcadores, anotações e prateleiras.
  Luz, papel e ferramentas continuam próprios de cada aparelho.
- O Folio funciona offline e sem conta, como hoje. Sincroniza ao abrir, depois de mudanças e ao voltar a internet.
- O mesmo arquivo importado em dois aparelhos é um livro só.

### Regras quando dois aparelhos mudaram

- Posição de leitura: vale a mais recente.
- Anotações: juntam-se uma a uma, não página a página. O identificador de cada uma vem do próprio conteúdo e a data fica no
  arquivo do Drive, então as anotações já guardadas não mudam de formato.
- O que foi apagado num aparelho some no outro. Mudar vence apagar, se as duas coisas aconteceram offline.
- Um livro apagado vai para a lixeira do Drive, não é destruído.
- Sair da conta não apaga nada do aparelho. A primeira sincronização só soma.

### Caminhos

| Caminho | Troca | Decisão |
|---|---|---|
| Google Drive | Sem servidor nem custo; depende da conta Google | **Escolhido** |
| Supabase ou servidor próprio | Contas do Folio; custo, manutenção e guarda de livros de terceiros | Descartado: é uma pessoa só |
| Pôr o arquivo de backup no Drive à mão | Já existe; reenvia tudo e não propaga exclusões | Descartado |

### Como ficou

- `js/syncstate.js` (puro, testado): o que se sabe de um livro é um conjunto de entradas com data; vence a mais recente, e juntar dá
  o mesmo resultado em qualquer ordem. Uma gravação perdida no Drive se refaz na rodada seguinte.
- `js/sync.js` faz a rodada; `js/drive.js` fala com o Drive (permissão `drive.file`: só os arquivos que o Folio criou).
- Cada livro na pasta "Folio": o PDF, a capa, a origem (EPUB ou texto) e um `.folio.json`. O que foi sincronizado por último fica no
  banco `folio-sync` do aparelho.
- App: `Drive.java`, com a conta do próprio Android. Site: `worker/index.js` troca o código do Google por uma permissão que fica num cookie
  que scripts não leem. Desvio do "sem servidor": sem ele o navegador pediria login a cada hora. Não guarda nada e os livros não passam por ele.
- Usa `properties`, não `appProperties`: estas só são lidas pelo mesmo client ID, e site e app têm um cada.
- Limite conhecido: abrir o livro num aparelho parado há dias e virar uma página antes de a rodada terminar faz valer a página dele.

### Confirmado com a conta de verdade (2026-12-24)

- `drive.file` mostra ao site os arquivos criados pelo app e vice-versa (mesmo projeto, client IDs diferentes): um livro do
  tablet chegou ao site e dois do site chegaram ao tablet, com as anotações, sem cópias repetidas no Drive.

### O que havia a confirmar antes de programar

- Login: no app precisa ser o nativo do Android, porque o Google o bloqueia dentro de WebView. No site, a autorização
  dura pouco; medir se renova sozinha ou se pede um toque.
- O mesmo projeto no Google Cloud para site e app, para os dois enxergarem os mesmos arquivos. Criá-lo depende da pessoa titular da conta.

## Onde o site fica

O endereço do autor (proclus381.github.io/folio) não pode ser alterado por nós, e o login do Google exige um endereço
próprio. Proposta: Cloudflare, com acesso restrito ao e-mail de quem usa. Não usar o GitHub Pages do fork: seria uma
republicação aberta de um projeto sem licença.

## Limites

- O original não tem licença: não publicar o site aberto, o APK nem em loja sem autorização do autor.
- Os livros já guardados no endereço do autor não passam sozinhos para o novo: usa-se o backup uma vez.

## Fora do escopo

Contas para outras pessoas, compartilhar livros, edição simultânea ao vivo, escolha de fontes.

## Pronto quando

- Um livro com traços e texto, anotado no tablet, abre igual no site, na mesma página, e vice-versa.
- Anotar a mesma página offline nos dois aparelhos não perde nada; apagar num deles apaga no outro.
- O texto sai no PDF exportado como aparece na tela, com acentos.
