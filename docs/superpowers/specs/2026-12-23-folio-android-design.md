# Folio no Galaxy Tab S10 Lite

## Objetivo

Usar o Folio como app no tablet: tela cheia, PDFs limitados só pelo armazenamento, e virada de página fluida.
Uso pessoal. O Folio é de [proclus381](https://github.com/proclus381/folio), sem licença de código publicada:
não publicar em loja nem redistribuir sem autorização.

## Caminhos considerados

| Caminho | Troca | Decisão |
|---|---|---|
| Capacitor | APK próprio e offline; exige adaptar alguns recursos | **Escolhido** |
| Instalar pelo Chrome | Sem código; depende do site do autor | Descartado |
| Reescrever em Kotlin | Nativo de fato; meses de trabalho | Descartado |

## Etapa 1: o app

- APK com os arquivos do Folio dentro, instalado direto no tablet. O JavaScript continua sem build.
- Tela cheia imersiva: sem barra de status e de navegação (um gesto na borda as mostra).
- O service worker fica desligado no app, porque os arquivos já estão no APK.
- O botão/gesto Voltar fecha o painel, depois o livro, e só então o app.
- "Abrir com → Folio" e "Compartilhar → Folio" num PDF o colocam na estante.
- Exportar o PDF marcado e fazer backup abrem o compartilhamento do Android, também com bibliotecas grandes.
- Adicionar uma pasta continua criando uma estante. Se o seletor do Android não entregar pastas, ganha um seletor nativo.
- O APK é sempre assinado com a mesma chave, guardada fora do repositório: assim uma atualização não apaga a biblioteca.

### Armazenamento

Os PDFs continuam no IndexedDB, cujo limite acompanha o disco livre. Não há limite próprio do app.
Os ajustes mostram o espaço usado pelos livros e o disponível, e a falta de espaço ao importar gera aviso claro.
O cache de páginas prontas (hoje até 500 MB) é descartável e cede espaço primeiro.
Desinstalar o app ou "limpar dados" apaga a biblioteca; o backup é a proteção.

## Etapa 2: otimização

1. **Medir no tablet** (depuração USB, `chrome://inspect`), antes de mudar código: tempo por quadro na virada,
   em três livros (texto, escaneado pesado, muitas páginas), em pé e deitado. Guardar os números.
2. Atacar o maior custo medido, uma mudança por vez, e medir de novo. Suspeitas a confirmar: curvatura da folha,
   pilhas, sombra sobre as páginas, renderização do PDF e envio de textura durante a virada, resolução do canvas.
3. **Meta:** virada estável em 90 quadros por segundo (a tela do tablet); mínimo aceitável, 60 sem engasgos.
4. Parar quando a meta for atingida ou não houver mais ganho mensurável sem perda visual.

Primeiro só o que não muda a aparência. Se não bastar, apresentar comparação antes/depois e propor um
"modo desempenho" (sombra, luz ou resolução mais simples). A escolha é de quem usa.

## Fora do escopo

Reescrita nativa, loja de apps, sincronização entre aparelhos, iPad e recursos novos de leitura.

## Pronto quando

- O app abre em tela cheia, funciona em modo avião e mantém os livros depois de uma atualização.
- Importar, abrir com, exportar, backup e restauração funcionam no tablet.
- Os números de antes e depois da virada de página estão registrados.

## A cargo de quem implementa

Versões, estrutura do projeto Android, plugins e ferramentas de compilação (o PC ainda não tem o Android SDK).
