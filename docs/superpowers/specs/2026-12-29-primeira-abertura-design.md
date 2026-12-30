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
- **Desgaste das folhas** (`js/years.js`): a conta cara está três vezes dentro de um laço de 22. O mesmo remédio; e os três programas
  do desgaste são preparados com os do livro, em segundo plano, antes do primeiro toque.
- **Estante nova** (`js/bookcase.js`): os programas são preparados só para a tela, mas no caminho ela é desenhada também em quadros
  desfocados (`js/haze.js`), que precisam dos seus. Preparam-se os dois; quem toca antes espera sem a página parar; e quem já a usou
  a encontra pronta.
- **Coisas da barra:** na estante e na troca de prateleira, são desenhadas de novo em cada passada, com a sombra somada.
  Passam a ser desenhadas uma vez, com a parede, como o título.

A imagem é a mesma de hoje. A única diferença esperada é a sombra das coisas da barra, que fica como na mesa.

### Caminhos

| Caminho | Troca | Decisão |
|---|---|---|
| Reescrever o programa da sombra com a conta uma vez só | Mesma imagem, mudança pequena; a primeira abertura ainda para uns 8 s | **Escolhido** |
| Dividir também o programa em dois | Para uns 4 s; em 2 de 6 reaberturas tudo foi traduzido de novo, sem causa conhecida | Fica para depois |
| Desenhar a mesa simples primeiro e a sombra depois | Abre logo; a sombra aparece com um salto, e é mais código para juntar com o original | Descartado |

## O que fica de fora

- Abrir mais rápido da segunda vez, livros grandes em partes e a sincronização de capas: são os passos seguintes.
- Uma política de segurança (CSP) no site: ajuda contra o mesmo tipo de falha, mas pede um teste próprio.
- A primeira troca de prateleira na mesa: medida, para 0,2 s.
- "Import failed" do app Android.
