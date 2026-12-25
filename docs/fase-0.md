# Fase 0: resultados dos testes

Os testes no Windows foram feitos em 24/12/2026. Os de Android e de sincronização ainda não começaram.

**Conclusão no Windows:** a stack atende às metas. Não é preciso escrever a indexação em Rust.

## Como foi medido

- **Computador:** AMD Ryzen 5 5600, 32 GB de RAM, Windows 11, tela a 60 quadros por segundo.
- **Cofre:** fictício, com 10 mil notas, uma nota de 5 MB e um canvas de 500 cartões. Ocupa cerca de 50 MB.
- **App:** compilado, com Electron 45 e controlado por teclado e mouse simulados.

Um computador mais simples terá números piores. Notas reais, com mais texto ou imagens, também mudam o resultado.

## Resultados

| Ação | Meta | Medido |
|---|---|---|
| Abrir um cofre já indexado | Até 2 s | 0,5 s desde o início do app |
| Primeira abertura | Sem meta | Árvore em 0,5 s. Índice completo em 11 s, em segundo plano |
| Buscar no texto | Até 200 ms | Até 20 ms |
| Abrir a nota de 5 MB | Sem meta | 41 ms |
| Digitar na nota de 5 MB | Sem atraso perceptível | 9 a 12 ms por tecla; pior caso, 18 ms |
| Ir ao fim da nota de 5 MB | Sem meta | 30 ms. A formatação aparece 1,2 s depois |
| Mover o canvas de 500 cartões | Sem travar | 60 quadros por segundo; pior quadro, 33 ms |
| Mudar o zoom do canvas | Sem travar | 60 quadros por segundo; pior quadro, 50 ms |

| Memória e disco | Medido |
|---|---|
| Memória com o cofre aberto | Cerca de 300 MB |
| Memória depois da nota de 5 MB e do canvas | Cerca de 700 MB |
| Índice SQLite | 66 MB |

No canvas, os cartões mostram só o título abaixo de 30% de zoom. O resultado com os 500 cartões na tela já conta com isso.

## O que o protótipo garante

O comando `npm test` abre o app num cofre temporário e confere:

- abrir uma nota ou um canvas não altera o arquivo;
- editar muda só o trecho editado, mantendo BOM, quebras de linha e o resto do Markdown;
- uma mudança feita fora do app nunca é sobrescrita sem perguntar;
- fechar o app logo depois de digitar não perde texto;
- a busca ignora acentos e encontra arquivos criados fora do app;
- campos desconhecidos do canvas são mantidos;
- a interface não lê arquivos fora do cofre, e o HTML de uma nota não executa código.

## Decisões

- **Observar a pasta:** o `fs.watch` do Node substitui o `chokidar`. No Windows, ele observa a pasta inteira de uma vez, sem outra dependência.
- **Arquivos que não são UTF-8** não são abertos, para não serem corrompidos.
- **Canvas:** rolar move o quadro, e `Ctrl` + rolar muda o zoom.

## O que falta na fase 0

| Teste | Do que precisa |
|---|---|
| Acesso a pastas, teclado e SQLite no Android | Android Studio e um celular ou emulador |
| Ida e volta de um arquivo pela sincronização | CouchDB local em Docker. A VPS ainda não é necessária |

## Limites do protótipo

Ainda não há abas, criar, renomear, mover ou excluir arquivos, painel de propriedades, menu `/`, paleta de comandos, tema claro nem instalador. No canvas, dá para mover cartões e editar textos, mas não criar cartões ou setas, desfazer ou mover um grupo com o que está dentro dele. Tudo isso é da fase 1.
