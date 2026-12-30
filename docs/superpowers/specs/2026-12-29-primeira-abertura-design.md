# Consertos pequenos e a primeira abertura

## Objetivo

O site está no ar com a versão 1.0.5 do original. O teste de 2026-12-29 achou quatro defeitos pequenos e uma travada grande:
no Windows, num navegador que nunca abriu o Folio (ou depois de cada atualização), a página para por vários segundos na
primeira vez de cada coisa. Medido neste computador, com 60 livros:

| Primeira vez | Maior travada |
|---|---|
| Abrir o site | 16,5 s |
| Abrir um livro | 7,0 s |
| Ir à estante nova | 3,6 s |

Só o site. O app Android e o `desktop/` usam o mesmo código e ganham o mesmo, mas não são publicados aqui.

## 1. Consertos pequenos

- **Barra no telefone:** a barra ganhou botões e os últimos saem da tela em pé ("Adicionar livros" e "Ajustes"). Todos cabem,
  de 320 px em diante, na estante e lendo.
- **Textos em inglês:** nomes, avisos e erros que aparecem em inglês para quem usa o Folio em português passam pela tradução.
- **Dicionário e servidor:** abrir um dicionário pergunta ao servidor por um arquivo que nunca está lá (dois erros 404). Não pergunta mais.
- **Nomes de página:** os nomes que o PDF dá às páginas entram na tela sem tratamento em cinco lugares; um PDF feito para isso
  executaria código na página. Passam a ser só texto.

## 2. A primeira abertura

O Windows traduz cada programa da placa de vídeo para Direct3D. Nessa tradução, cada chamada de uma função é copiada por
inteiro, e um laço com número fixo de voltas também. O navegador guarda o resultado; ele se perde num navegador novo, quando o
navegador ou o driver muda, e quando o texto do programa muda, como na junção de hoje.

- **Sombra da mesa** (`js/stage.js`): a conta cara está escrita quatro vezes. Passa a estar uma vez, num laço cujo número de voltas
  vem de fora (`uniform`), para não ser desdobrado.
- **Um de cada vez** (`js/stage.js`, `js/main.js`): a página pede um programa, espera por ele e só então pede o seguinte. Passa a pedir a sombra,
  a mais demorada, assim que a mesa existe, e os outros todos juntos no primeiro quadro; o navegador os traduz ao mesmo tempo.
- **Desgaste das folhas** (`js/years.js`): a conta cara está três vezes dentro de um laço de 22. O mesmo remédio; e os três programas
  do desgaste são preparados com os do livro, em segundo plano, antes do primeiro toque.
- **Estante nova** (`js/bookcase.js`): os programas são preparados só para a tela, mas no caminho ela é desenhada também em quadros
  desfocados (`js/haze.js`), que precisam dos seus. Preparam-se os dois; quem toca antes espera sem a página parar; e quem já a usou
  a encontra pronta.
- **Coisas da barra:** na estante e na troca de prateleira, são desenhadas de novo em cada passada, com a sombra somada.
  Passam a ser desenhadas uma vez: na troca, com a parede, como o título; na estante, por último e por cima dela, que numa janela
  estreita passa por trás dos botões.

A imagem é a mesma de hoje. A única diferença esperada é a sombra das coisas da barra, que fica como na mesa.

### Caminhos

| Caminho | Troca | Decisão |
|---|---|---|
| Reescrever o programa da sombra com a conta uma vez só | Mesma imagem, mudança pequena; a estante ainda leva uns 8 s para aparecer | **Escolhido** |
| Pedir os programas todos juntos, a sombra antes de tudo | Mais cinco linhas; a estante aparece em 5 s | **Escolhido**, somado ao primeiro |
| Dividir também o programa em dois | Somado aos dois de cima, tiraria uns 0,2 s, e é mais código para juntar com o original | Descartado |
| Desenhar a mesa simples primeiro e a sombra depois | Abre logo; a sombra aparece com um salto, e é mais código para juntar com o original | Descartado |

## O que fica de fora

- Abrir mais rápido da segunda vez, livros grandes em partes e a sincronização de capas: são os passos seguintes.
- Uma política de segurança (CSP) no site: ajuda contra o mesmo tipo de falha, mas pede um teste próprio.
- A primeira troca de prateleira na mesa: medida, para 0,2 s.
- "Import failed" do app Android.

## Como ficou

Medido em 2026-12-29 e 30 neste computador, com 60 livros, num navegador sem nada guardado e com programas que a placa de vídeo
nunca tinha visto. Duas medições de cada, uma por vez; onde elas diferem, as duas. (A tabela do começo é a mesma medida de antes, com
o computador em outro momento.)

| Primeira vez | Antes | Depois | Maior parada antes | Maior parada depois |
|---|---|---|---|---|
| Abrir o site, até a estante aparecer | 12,7 s | 4,6 e 5,0 s | 10,4 s | 2,2 s |
| Abrir um livro | 8,4 s | 2,9 s | 5,8 s | 0,2 s |
| Ir à estante nova | 5,2 s | 3,3 e 3,5 s | 2,7 s | 0,2 s |
| Ir à estante com três prateleiras e pastas | 5,4 s | 4,2 e 4,4 s | 2,7 s, no meio do movimento | 0,4 s, antes dele |
| Ir de novo à estante, logo depois de ler | 1,4 s | 1,4 s | 0,2 s | nenhuma acima de 0,06 s |

- **Imagem:** sombra da mesa sem nenhuma diferença em seis cenas; desgaste das folhas com 1/255 num valor em milhões. Na estante nova só
  muda a sombra das coisas da barra, como previsto.
- **Barra no telefone:** antes, entre 320 e 430 px, de um a cinco botões fora da tela na estante, e um lendo um EPUB; agora nenhum. Em 320 px
  eles se encostam.
- **Estante nova:** ler um livro manda embora os programas dela, e por isso eles são pedidos a cada ida (1 ms quando já existem). A espera olha
  os próprios programas, por até 8 s: a do three.js nunca acabava se a janela mudasse de tamanho no meio, e há placas que nunca avisam. Quem
  desiste, toca de novo, abre um livro ou solta os dedos durante a espera é atendido.
- **Abrir de novo**, no mesmo navegador, também melhorou: 2,0 s em seis vezes, contra 2,4 s em quatro vezes antes.
- **O que sobra:** abrir o site pela primeira vez ainda para 2,2 s. É a sombra traduzida outra vez no primeiro desenho, porque ela escreve em duas
  imagens; os outros programas ficam prontos quase no mesmo instante, e por isso dividi-la adiantaria pouco.
- Publicar muda o texto dos programas: cada navegador passa por essa primeira vez mais uma vez.
