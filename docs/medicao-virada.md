# Virada de página no Galaxy Tab S10 Lite (SM-X400, Mali-G68, 90 Hz) — antes de otimizar

Livro "O Programador Pragmático" (339 páginas, 1,1 MB, texto). APK de depuração, 6 páginas para frente e 6 para trás
com `reader.next()`/`prev()`, contando só os quadros com folha em movimento.

| Cenário | Quadros/s | Mediana | p95 | CPU por quadro |
|---|---|---|---|---|
| Em pé, 1320×2112 | 24–25 | 35–44 ms | 89–123 ms | 8 ms |
| Deitado, 2112×1320 | 35 | 32–33 ms | 45–56 ms | 7 ms |
| Em pé, metade da resolução linear | 58 | 17 ms | 22 ms | 6 ms |
| Deitado, metade da resolução linear | 67 | 11 ms | 23 ms | 5 ms |
| Em pé, sem a sombra da folha | 26 | 34 ms | 78 ms | 5 ms |

- O gargalo é o chip gráfico: menos pixels quase triplica os quadros; a CPU cabe nos 11 ms.
- Com o livro parado e a folha pintada em cor lisa, o desenho caiu de 36 para 12 ms (uma rodada).
- O custo por efeito do programa da folha (`js/bookmats.js`) não se reproduziu entre rodadas (36 ms na primeira,
  21–28 nas seguintes, provável variação de frequência). Para comparar, medir viradas inteiras, alternando A e B.

## Depois: metade da resolução só com folha em movimento (`turnPixels`, `js/native.js`)

Só no app. Mesmo livro e roteiro, alternando sem (A) e com (B), duas rodadas.

| Posição | A: quadros/s | B: quadros/s | Mediana A → B | p95 A → B |
|---|---|---|---|---|
| Em pé | 25–26 | 55–56 | 35 → 11 ms | 89 → 26–34 ms |
| Deitado | 29–31 | 59–64 | 33 → 11 ms | 45–67 → 22–39 ms |

Parada, a página volta a 1320×2112. Restam picos de 78–101 ms, não investigados. Livros escaneados não medidos.

## No site: só onde o aparelho não acompanha (`slowTurn`, `js/native.js`)

O navegador mede a mediana de 12 quadros com folha em movimento. Acima de 25 ms, passa a desenhar a virada com metade da
resolução (nunca menos de 0,75 por ponto de tela), e só continua assim se a mediana cair pelo menos 20 %.

Computador, Edge, janela de 1576×808 com 2 pixels por ponto, 3 viradas por medida, 2 rodadas alternadas:

| Situação | Sem | Com |
|---|---|---|
| Placa de vídeo do computador | 60 quadros/s | 60, sempre em resolução total |
| Navegador limitado a 30 quadros/s | 30 | 30: tenta uma vez, não ajuda, volta à resolução total |
| Aparelho lento simulado (cada quadro desenhado 10 vezes) | 22 | 43–44 |

O aparelho lento é simulado; um celular fraco de verdade não foi medido.
