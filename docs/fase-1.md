# Fase 1: cofre local no Windows

A meta é usar o app no dia a dia, só com cofres locais. Cada parte entra num PR.

| Parte | Itens | Situação |
|---|---|---|
| 1. Arquivos | Criar, renomear, mover, duplicar, excluir, lixeira e links atualizados | Pronta |
| 2. Interface | Abas, painel direito, busca rápida, paleta de comandos e cofres recentes | Pronta |
| 3. Editor | Propriedades, menu `/`, sugestões ao digitar `[[` e colar imagens | Pronta |
| 4. Canvas | Criar cartões, setas e grupos, desfazer e refazer | Pronta |
| 5. Acabamento | Tema claro, configurações e instalador | Pronta |

## Arquivos

- **Criar:** botões acima da árvore, menu do botão direito ou `Ctrl+N`. A nota nova já pede o título. Clicar num link sem nota cria a nota.
- **Renomear:** com duplo clique na lista de arquivos, clicando no título, com `F2` ou pelo menu. Vale para páginas, canvas, timelines, bases, imagens e pastas.
- **Mover:** arrastando ou em "Mover para…".
- **Excluir:** com `Delete` ou pelo menu. O aviso traz "Desfazer", e a lixeira fica ao lado do nome do cofre.
- **Imagens:** PNG, JPG, GIF, WebP e SVG abrem numa aba, só para ver. A imagem aparece inteira. Dois cliques ou `1` mostram o tamanho real, e `0` volta. `Ctrl` + rolar muda o zoom, e arrastar move.
- **Pastas vazias** aparecem na árvore.

### Como os links são atualizados

- Um link só é reescrito se deixar de levar ao mesmo arquivo. Mover uma nota de pasta não mexe em `[[Nota]]`.
- Se o nome passar a existir em dois lugares, o link recebe o caminho completo.
- Apelidos, títulos (`#`), propriedades e textos de cartões são mantidos. Trechos de código não mudam.
- Nos canvas, só o caminho do cartão muda. A formatação do arquivo continua igual.
- **Links no formato `[texto](nota.md)` ainda não são atualizados.**

### Tempos

Com o cofre de 10 mil notas:

| Ação | Medido |
|---|---|
| Renomear uma nota citada em 6 outras | 0,1 a 0,9 s |
| Renomear uma pasta com mais de mil notas | 0,5 a 1,7 s |

O tempo maior aparece quando o índice ainda está ocupado com a mudança anterior.

## Interface

- **Abas:** um clique abre na aba atual. `Ctrl`+clique ou o botão do meio abrem em outra. Se o arquivo já estiver em uma aba, o app vai para ela, sem repetir. Dá para arrastar para mudar a ordem e reabrir a última fechada com `Ctrl+Shift+T`.
- **Histórico:** cada aba tem o seu, com `Alt+←`, `Alt+→` ou os botões laterais do mouse.
- **Ao voltar para uma aba,** o cursor, a rolagem e o desfazer continuam como estavam. No canvas, a posição do quadro também.
- **Texto não salvo:** a aba não fecha se a nota ainda tiver um conflito ou um erro ao gravar.
- **Tema:** o botão ao lado do painel direito alterna entre claro e escuro. Para seguir o Windows, use as configurações.
- **Painel direito:** links inversos, sumário e tags. Clicar numa tag busca as notas dela.
- **Busca rápida** (`Ctrl+O`): procura pelo nome, sem acentos nem maiúsculas. Sem texto, mostra as últimas notas abertas. Se nada tiver o nome digitado, oferece criar a nota.
- **Paleta de comandos** (`Ctrl+P`): todas as ações do app, com os atalhos.
- **Busca no cofre** (`Ctrl+Shift+F`): aceita palavras e `#tag`. `#projeto` também acha `#projeto/casa`. **O filtro por pasta ainda não existe.**
- **Cofres recentes:** o app abre no último cofre, com as abas de antes. Clicar no nome do cofre troca para outro. Tirar um cofre da lista não apaga nada.
- **Links inversos** agora distinguem notas com o mesmo nome em pastas diferentes.

Para criar um cofre, por enquanto, crie uma pasta vazia na janela de "Abrir pasta".

## Editor

- **Título:** o nome da página aparece grande no topo. Escrever nele renomeia o arquivo e atualiza os links.
- **Propriedades:** aparecem abaixo do título. Passe o mouse ali para adicionar, esconder ou editar como texto. Também dá para adicionar com `Ctrl+;`, pelo menu `/` ou pelo menu da nota. O ícone de cada uma muda o tipo, e cada valor de lista tem uma cor.
- **Tipos:** texto, lista, número, caixa de seleção e data. As tags são uma lista chamada `tags`, com sugestões das que já existem.
- **Menu `/`:** cada bloco tem um ícone e o atalho à direita. Tem texto, títulos, listas, tarefas, citação, tabela, código, linha divisória, link, imagem ou arquivo, propriedade e data de hoje.
- **Links:** `[[` sugere notas e canvas, e `![[` também sugere imagens. `[[Nota#` sugere os títulos dela. Clicar nesse link leva ao título.
- **Tags:** `#` e uma letra sugerem as tags do cofre.
- **Botão `+`:** aparece à esquerda da linha com o mouse ou o cursor. Clique para adicionar um bloco abaixo, ou `Alt`+clique para adicionar acima. Abre a mesma lista do menu `/`. Se você desistir com `Esc`, sobra só a linha vazia. Tabelas, códigos, citações e itens de lista não são cortados ao meio. Nos cartões do canvas, use o `/`.
- **Arrastar blocos:** a alça ao lado do `+` leva a linha para outro lugar. Uma linha mostra onde ela vai ficar, e `Esc` cancela. Tabelas, códigos e citações vão inteiros, e um item de lista leva os filhos. Levar o mouse para a direita põe o item dentro do de cima. Listas numeradas são renumeradas. Com um trecho selecionado, ele vai junto. Um clique na alça seleciona o bloco. Pelo teclado, `Alt+↑` e `Alt+↓` movem a linha.
- **Capa da página:** adicione pelo menu `⋮` da nota, pelo menu `/` ou ao passar o mouse no título. A imagem vai para a pasta de anexos e o link fica na propriedade `capa`. Notas que já usam `cover` ou `banner` também funcionam. Imagens da internet não são carregadas. "Ocultar capas", na própria capa, no menu `⋮` ou na paleta de comandos, esconde a capa de todas as páginas abertas, sem mudar os arquivos. Os cartões do canvas e da timeline continuam com ela.
- **Imagens e arquivos:** cole, arraste ou escolha pelo menu `/`. Uma cópia vai para a pasta de anexos e o link entra no texto. Nomes repetidos ganham um número. O limite é de 200 MB por arquivo.
- **Texto sem códigos:** as marcas do Markdown, como `**` e o endereço dos links, ficam escondidas também ao editar. O arquivo continua em Markdown, e digitar as marcas ainda funciona. Só as pontas de um bloco de código aparecem, com o cursor na linha delas.
- **Tabelas:** clique numa célula para escrever nela, com a mesma formatação e os mesmos links do texto. `Tab` e as setas andam entre as células, `Enter` desce, `Shift+Enter` quebra a linha e `Esc` volta ao texto. `Tab` ou `Enter` no fim cria uma linha. O botão `⋮` da célula, ou o clique direito, insere, move e apaga linhas e colunas. Com o mouse na tabela, há um `+` à direita para colunas e um embaixo para linhas.
- **Formatação:** escolher um texto mostra uma barra com negrito (`Ctrl+B`), itálico (`Ctrl+I`), riscado (`Ctrl+Shift+S`), código (`Ctrl+E`) e link (`Ctrl+K`).
- **Mudar um link:** com o mouse em cima, aparecem o endereço e os botões Copiar, Editar e Remover. Colar um endereço sobre um texto escolhido também cria um link.
- **Rodapé:** palavras, caracteres e links inversos.

### Como as propriedades são gravadas

- Só a propriedade alterada é reescrita. O resto, com comentários e formatação, fica igual.
- Um objeto dentro de outro só pode ser editado como texto.
- Se o YAML tiver um erro, ele aparece como texto, com um aviso, e o app não o altera.
- Com o painel na tela, apagar todo o texto da nota não apaga as propriedades.

A pasta de anexos começa como `Anexos/` e muda nas [configurações](#configurações).

## Canvas

- **Cartões de nota:** mostram a capa, o nome, as propriedades e o começo do texto. O nome também fica acima do cartão.
- **Configurações do canvas:** pela barra da direita. Cada canvas tem as suas, guardadas no campo `mynotion` do próprio arquivo. **Editar páginas nos cartões** começa desligada. Ligada, `Enter` ou Editar no botão direito editam a nota ali mesmo, e dois cliques continuam abrindo a página. **Barra de status** também começa desligada, e nas páginas de texto ela sempre aparece.
- **Barra de ferramentas:** embaixo, no jeito do Figma. Grupo (`F`), texto livre (`T`), post-it (`S`), seta (`L`), página (`P`) e imagem ou arquivo (`I`). Grupo, texto e post-it aceitam um clique ou o desenho do tamanho. O texto livre fica sem fundo, com o tamanho do que foi escrito. Puxar a lateral fixa a largura, e o botão direito a devolve ao texto. Ele some se ficar vazio. Ao escrever ou escolher um deles, uma barra acima muda cor, fonte, tamanho e peso. O post-it tem doze cores, mais apagadas no tema escuro, e cresce se o texto não couber. No arquivo, os dois são cartões de texto com o campo `mynotion`, e em outros programas aparecem como cartões comuns. A seta vai de um cartão a outro, ou ao vazio, onde cria um cartão já ligado. Depois de usar, a ferramenta é solta. `Esc`, ou clicar nela de novo, também solta.
- **Cartões de texto:** dois cliques no quadro. Dois cliques no cartão, ou `Enter`, editam o texto, que usa o mesmo editor das notas, com menu `/` e sugestões.
- **Cartões de nota:** pela barra, pelo botão direito ou arrastando da árvore. Dois cliques abrem a nota em outra aba, ou vão para a aba em que ela já está. `Enter` faz o mesmo. O cartão só mostra a nota. Com o cartão escolhido, a roda do mouse rola o conteúdo.
- **Imagens e arquivos:** arraste do computador, cole ou escolha pela barra. Uma cópia vai para a pasta de anexos.
- **Setas:** arraste da borda de um cartão até outro. Se soltar no vazio, nasce um cartão já ligado. Com o botão direito, mude o texto, a cor e as pontas. Arraste uma ponta para religar.
- **Grupos:** `Ctrl+G` agrupa os escolhidos. Mover um grupo leva o que está inteiro dentro dele. Remover um grupo mantém os cartões. Com um grupo escolhido, uma barra acima dele muda a cor, com as mesmas doze do post-it, e o nome, alinha ou organiza o conteúdo em linha, coluna ou grade, põe uma imagem de fundo, aproxima e remove. Os mesmos comandos estão no botão direito. A imagem de fundo usa os campos `background` e `backgroundStyle` do formato.
- **Vários de uma vez:** arraste no vazio ou use `Shift`+clique. Dá para alinhar, colorir, duplicar, copiar e colar, também entre canvas.
- **Transformar em nota:** cria a nota na pasta do canvas, com a primeira linha como nome.
- **Arquivo que não existe mais:** o cartão mostra o caminho e deixa escolher outro.
- **Mover o quadro:** roda do mouse, botão do meio ou `Espaço`+arrastar. Arrastar com o botão esquerdo agora seleciona, como no Obsidian.
- O botão `?` lista todos os gestos e atalhos.

### Desfazer no canvas

- `Ctrl+Z` e `Ctrl+Y` valem para os últimos 200 passos, enquanto o canvas estiver aberto numa aba. O texto de um cartão vira um passo só.
- O texto de uma nota tem o histórico do próprio editor.
- Se o arquivo do canvas mudar por fora, o histórico recomeça, para desfazer não apagar essa mudança. Renomear uma nota que está no canvas também muda o arquivo.

### Tempos

Com 500 cartões:

| Ação | Medido |
|---|---|
| Mover o quadro, mudar o zoom ou arrastar um grupo | 60 quadros por segundo |
| Digitar num cartão | 7 ms por tecla; pior caso, 38 ms |

Um cartão de link mostra só o endereço.

## Timeline

Um arquivo `.timeline` põe páginas do cofre em ordem de data, numa pista em perspectiva. Crie pela barra da esquerda, pelos menus ou pela paleta de comandos.

- **Andar no tempo:** a roda do mouse para cima avança e para baixo volta. As setas, `Home` e `End` também. A faixa de baixo mostra todas as páginas, e clicar ou arrastar nela leva até o ponto.
- **Espaço:** as páginas ficam à mesma distância umas das outras, e o ano aparece ao lado. Séculos vazios não ocupam a tela.
- **Data:** vem das propriedades da página. O app procura nomes como `data`, `início`, `nascimento` e `ano`, e, para o fim, `fim` e `morte`. As configurações da timeline escolhem outras. Valem `1796`, `07/1796`, `02/07/1796`, `1796-07-02` e `44 a.C.`.
- **Data à mão:** pelo botão direito. Fica só na timeline e vale mais que a da página.
- **Adicionar:** uma página, uma página nova, ou todas as páginas com data de uma pasta. Também dá para arrastar da árvore. As que ficam sem data aparecem num botão, no alto.
- **Cartões:** um clique traz para a frente, e dois abrem a página em outra aba. `Delete` tira da timeline, sem apagar a página. `Ctrl+Z` desfaz.

O arquivo é um JSON com a lista `nodes`, como num canvas, sem posições. Renomear uma página atualiza a timeline. O Obsidian não abre esse tipo de arquivo.

## Bases

Um arquivo `.base` mostra páginas do cofre numa tabela: cada linha é uma página, e cada coluna é uma propriedade dela. O formato é o mesmo do Obsidian. Crie pela barra da esquerda, pelos menus ou pela paleta de comandos.

- **De onde vêm as páginas:** o cofre todo, uma pasta com tudo dentro dela, ou uma tag.
- **Editar:** clique na célula. O valor é gravado na própria página. `Enter` grava e desce, `Tab` grava e vai para o lado, `Esc` desiste, `Delete` esvazia. As setas andam pela tabela, e `Ctrl+Z` desfaz.
- **Abrir:** um clique no nome. Com `Ctrl`, abre em outra aba. O botão direito também renomeia (`F2`) e exclui.
- **Página nova:** o botão no alto cria a página na pasta da base, já com o que os filtros simples pedem, como a tag ou `status` igual a `ler`.
- **Nova propriedade:** o `+` no fim das colunas pede o tipo, como Data ou Texto, e o nome, que é livre. Se as páginas já têm uma propriedade com esse nome, a coluna mostra os valores dela.
- **Exibir:** mostra e oculta as propriedades da base e o que toda página tem, como tags, pasta e datas. Ocultar não apaga nada, e a propriedade continua na lista.
- **Colunas:** o duplo clique no alto da coluna muda o nome dela, só na base. O menu ordena, muda o nome, move, oculta e tira da base. Tirar da base também não muda as páginas. A largura muda arrastando a borda.
- **Filtrar e ordenar:** condições em campos, conforme o tipo da propriedade, e uma ordem com várias colunas.

O que ainda não dá para fazer no app:

| No arquivo | Como aparece |
|---|---|
| Fórmulas | São calculadas, mas só mudam no arquivo |
| Cartões, listas e mapas | Aparecem como tabela, com um aviso |
| Agrupamento e resumos | Um aviso. Nada sai do arquivo |
| Condições com funções que o app não conhece | Um aviso, e a condição não esconde nenhuma página |
| Base dentro de uma página | Ainda não |

Renomear uma pasta corrige os filtros que a citam. Uma página com erro nas propriedades aparece na tabela, mas não é editada. Os filtros são lidos pelo app, e nunca executados como código.

Com 10.000 páginas: abrir leva 0,3 s, e mudar uma célula, 0,1 s.

## Configurações

Abrem com `Ctrl+,`, pelo rodapé do painel esquerdo ou pela paleta. Tudo vale na hora.

| Configuração | Opções | Onde fica |
|---|---|---|
| **Tema** | Escuro, claro ou igual ao Windows | Neste computador |
| **Atualizar o app sozinho** | Ligado ou desligado | Neste computador |
| **Fonte das notas** | Padrão, com serifa ou monoespaçada | No cofre |
| **Largura do texto** | Estreita, normal, larga ou toda a janela | No cofre |
| **Pasta de anexos** | Qualquer pasta do cofre | No cofre |
| **Criar notas novas** | Na pasta em uso ou numa pasta fixa | No cofre |
| **Atualizar links** | Corrigir ou não os links ao renomear | No cofre |
| **Verificar a ortografia** | Desligada, português, inglês ou os dois | No cofre |

- As do cofre ficam em `.mynotion/settings.json`. Se esse arquivo tiver um erro, valem os valores padrão e o app não grava por cima.
- Se a pasta de anexos ou a de notas novas for renomeada no app, a configuração acompanha.
- **Ortografia:** o botão direito na palavra mostra as sugestões. O dicionário pode ser baixado da internet, do servidor do Chromium. Com os dois idiomas ligados, as sugestões vêm só em inglês.
- **Tamanho do texto:** muda com o zoom do app, `Ctrl` `+` e `Ctrl` `-`.

A janela não tem a barra do Windows. Minimizar, maximizar e fechar ficam na linha das abas, e a parte vazia dessa linha arrasta a janela. O app também lembra o tamanho e a posição dela. Abrir o app de novo traz a janela que já existe, para dois programas não gravarem no mesmo cofre.

## Instalador

`npm run instalador` cria `dist/mynotion-<versão>-instalador.exe`, com cerca de 115 MB.

- Instala só para o seu usuário do Windows, sem pedir senha de administrador, e cria os atalhos.
- **Aviso do Windows:** o instalador não tem assinatura digital, que é paga. Por isso o SmartScreen pode avisar na primeira vez. Clique em "Mais informações" e em "Executar assim mesmo".
- **Desinstalar:** não apaga os cofres nem as preferências.

`node scripts/testar-pacote.mjs` confere o programa empacotado.

## Atualização

A partir da versão 0.2.0, o app se atualiza sozinho.

- Ele procura versões ao abrir e a cada 4 horas, nas [releases do GitHub](https://github.com/lucasbatistaribeiro/mynotion/releases). Nenhuma nota é enviada.
- A versão nova é baixada em segundo plano e entra quando o app fecha. O rodapé também mostra um botão para reiniciar na hora. Antes de reiniciar, o app grava o que estiver aberto.
- O arquivo baixado só é instalado se a soma SHA-512 bater com a publicada. Como não há assinatura digital, a segurança depende da conta do GitHub: mantenha a verificação em duas etapas ligada.
- Nas configurações, dá para desligar a atualização ou procurar na hora.

`node scripts/testar-atualizacao.mjs` atualiza de verdade uma cópia chamada `mynotion-teste`, sem tocar no app instalado. Leva cerca de 2 minutos.
