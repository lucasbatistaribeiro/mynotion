# Fase 1: cofre local no Windows

A meta é usar o app no dia a dia, só com cofres locais. Cada parte entra num PR.

| Parte | Itens | Situação |
|---|---|---|
| 1. Arquivos | Criar, renomear, mover, duplicar, excluir, lixeira e links atualizados | Pronta |
| 2. Interface | Abas, painel direito, busca rápida, paleta de comandos e cofres recentes | Pronta |
| 3. Editor | Propriedades, menu `/`, sugestões ao digitar `[[` e colar imagens | Pronta |
| 4. Canvas | Criar cartões, setas e grupos, desfazer e refazer | A fazer |
| 5. Acabamento | Tema claro, configurações e instalador | A fazer |

## Arquivos

- **Criar:** botões acima da árvore, menu do botão direito ou `Ctrl+N`. A nota nova já pede o título. Clicar num link sem nota cria a nota.
- **Renomear:** clicando no título, com `F2` ou pelo menu.
- **Mover:** arrastando ou em "Mover para…".
- **Excluir:** com `Delete` ou pelo menu. O aviso traz "Desfazer", e a lixeira fica ao lado do nome do cofre.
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

- **Abas:** um clique abre na aba atual. `Ctrl`+clique ou o botão do meio abrem em outra. Dá para arrastar para mudar a ordem e reabrir a última fechada com `Ctrl+Shift+T`.
- **Histórico:** cada aba tem o seu, com `Alt+←`, `Alt+→` ou os botões laterais do mouse.
- **Ao voltar para uma aba,** o cursor, a rolagem e o desfazer continuam como estavam. No canvas, a posição do quadro também.
- **Texto não salvo:** a aba não fecha se a nota ainda tiver um conflito ou um erro ao gravar.
- **Painel direito:** links inversos, sumário e tags. Clicar numa tag busca as notas dela.
- **Busca rápida** (`Ctrl+O`): procura pelo nome, sem acentos nem maiúsculas. Sem texto, mostra as últimas notas abertas. Se nada tiver o nome digitado, oferece criar a nota.
- **Paleta de comandos** (`Ctrl+P`): todas as ações do app, com os atalhos.
- **Busca no cofre** (`Ctrl+Shift+F`): aceita palavras e `#tag`. `#projeto` também acha `#projeto/casa`. **O filtro por pasta ainda não existe.**
- **Cofres recentes:** o app abre no último cofre, com as abas de antes. Clicar no nome do cofre troca para outro. Tirar um cofre da lista não apaga nada.
- **Links inversos** agora distinguem notas com o mesmo nome em pastas diferentes.

Para criar um cofre, por enquanto, crie uma pasta vazia na janela de "Abrir pasta".

## Editor

- **Propriedades:** aparecem num painel no topo da nota, que pode ser recolhido. Adicione com `Ctrl+;`, pelo menu `/` ou pelo menu da nota.
- **Tipos:** texto, lista, número, caixa de seleção e data. As tags são uma lista chamada `tags`, com sugestões das que já existem.
- **Menu `/`:** títulos, listas, tarefas, citação, tabela, código, linha divisória, link, imagem ou arquivo, propriedade e data de hoje.
- **Links:** `[[` sugere notas e canvas, e `![[` também sugere imagens. `[[Nota#` sugere os títulos dela. Clicar nesse link leva ao título.
- **Tags:** `#` e uma letra sugerem as tags do cofre.
- **Imagens e arquivos:** cole, arraste ou escolha pelo menu `/`. Uma cópia vai para `Anexos/` e o link entra no texto. Nomes repetidos ganham um número. O limite é de 200 MB por arquivo.
- **Formatação:** `Ctrl+B` para negrito e `Ctrl+I` para itálico.
- **Rodapé:** palavras, caracteres e links inversos.

### Como as propriedades são gravadas

- Só a propriedade alterada é reescrita. O resto, com comentários e formatação, fica igual.
- Um objeto dentro de outro só pode ser editado como texto.
- Se o YAML tiver um erro, ele aparece como texto, com um aviso, e o app não o altera.
- Com o painel na tela, apagar todo o texto da nota não apaga as propriedades.

A pasta de anexos ainda é sempre `Anexos/`. A escolha dela entra na parte 5, com as configurações.
