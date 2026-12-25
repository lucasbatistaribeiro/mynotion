# Fase 0: resultados dos testes

Os testes no Windows e os de sincronização foram feitos em 24/12/2026. A fase 0 está concluída. O Android foi adiado para depois do MVP, então os testes dele não foram feitos.

**Conclusão no Windows:** a stack atende às metas. Não é preciso escrever a indexação em Rust.

**Conclusão na sincronização:** o CouchDB atende. O PouchDB saiu da stack, porque o aparelho só precisa da pasta e do SQLite ([motivos](arquitetura.md#por-que-não-o-pouchdb)).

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

## Sincronização

Testada com um CouchDB 3.5.4 de verdade no mesmo computador, com usuário sem permissão de administrador, como será na VPS. Cada "aparelho" é uma pasta com seu próprio estado e sua própria rede simulada. **Não foi testada pela internet nem num celular.**

O comando `npm run test:sync` confere:

- criar, editar, renomear, mover e apagar, com os arquivos iguais byte a byte, inclusive um de 20 MB;
- ficar sem internet, fechar o app e voltar depois;
- perder a resposta do servidor depois que ele já gravou;
- encerrar o processo à força no meio do trabalho;
- cada caso da [tabela de conflitos](arquitetura.md#conflitos) e as [proteções](arquitetura.md#proteções);
- o app aberto recebendo e enviando mudanças em tempo real;
- sequências aleatórias em 3 aparelhos com quedas de rede: no fim, todos ficam iguais e nenhum texto some;
- arquivos com o mesmo tamanho e a mesma data que trocam de nome;
- uma nota apagada em um aparelho enquanto o outro envia a edição dela;
- cópias de conflito que receberiam o nome de um arquivo que está chegando.

O teste aleatório encontrou uma perda de texto, já corrigida: um conflito numa nota que já era cópia de conflito podia sobrescrever a própria nota.

| Ação, com o cofre de 10 mil notas | Medido |
|---|---|
| Primeiro envio | 9 s |
| Primeira cópia em outro aparelho | 37 s |
| Conferir sem mudanças | 0,4 s |
| Enviar uma nota editada | 0,5 s |
| Enviar 100 notas editadas | 0,8 s |
| Espaço no servidor | 26 MB |
| Estado guardado no aparelho | 40 MB |

Num cofre pequeno, uma mudança chega ao outro aparelho em cerca de 50 ms, depois que a pasta avisa. Pela internet, some a latência e a velocidade da conexão.

### Preparar o CouchDB de teste

O teste não precisa de Docker nem instala nada no Windows. Só é preciso fazer uma vez:

1. Baixe o instalador para Windows em [couchdb.apache.org](https://couchdb.apache.org/#download) e confira a soma SHA-256.
2. Extraia sem instalar: `msiexec /a "C:\caminho\apache-couchdb.msi" /qn TARGETDIR="C:\caminho\extraido"`.
3. Mova a pasta `Apache CouchDB`, que fica em `Program Files` dentro da pasta extraída, para `.tmp/couchdb/servidor`.

Cada teste inicia um servidor com senha aleatória, acessível só neste computador, e apaga os dados no fim.

## Decisões

- **Observar a pasta:** o `fs.watch` do Node substitui o `chokidar`. No Windows, ele observa a pasta inteira de uma vez, sem outra dependência.
- **Arquivos que não são UTF-8** não são abertos, para não serem corrompidos.
- **Canvas:** rolar move o quadro, e `Ctrl` + rolar muda o zoom.

## Adiado: Android

| Teste | Do que precisa |
|---|---|
| Acesso a pastas, teclado e SQLite no Android | Android Studio e um celular ou emulador |

## Limites do protótipo

Esta era a situação no fim da fase 0. O que já mudou está em [Fase 1](fase-1.md).

Ainda não há abas, criar, renomear, mover ou excluir arquivos, painel de propriedades, menu `/`, paleta de comandos, tema claro nem instalador. No canvas, dá para mover cartões e editar textos, mas não criar cartões ou setas, desfazer ou mover um grupo com o que está dentro dele. Tudo isso é da fase 1.

Na sincronização, faltam as telas para conectar e confirmar uma exclusão grande, a senha protegida pelo sistema, sincronizar a lixeira e o `settings.json`, e juntar sozinho uma mudança que chega enquanto a mesma nota tem texto ainda não salvo. Hoje, nesse caso, o app pergunta qual versão manter. Tudo isso é da fase 2.
