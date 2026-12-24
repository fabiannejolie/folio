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
- Anotações: juntam-se uma a uma, não página a página. Cada uma ganha um identificador e uma data.
- O que foi apagado num aparelho some no outro. Mudar vence apagar, se as duas coisas aconteceram offline.
- Um livro apagado vai para a lixeira do Drive, não é destruído.
- Sair da conta não apaga nada do aparelho. A primeira sincronização só soma.

### Caminhos

| Caminho | Troca | Decisão |
|---|---|---|
| Google Drive | Sem servidor nem custo; depende da conta Google | **Escolhido** |
| Supabase ou servidor próprio | Contas do Folio; custo, manutenção e guarda de livros de terceiros | Descartado: é uma pessoa só |
| Pôr o arquivo de backup no Drive à mão | Já existe; reenvia tudo e não propaga exclusões | Descartado |

### A confirmar antes de programar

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
