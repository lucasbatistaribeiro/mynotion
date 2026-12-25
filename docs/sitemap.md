# Sitemap

O mynotion é um app instalado. Ele tem duas telas: a **escolha de cofre** e o **espaço de trabalho**. Dentro do espaço de trabalho, o conteúdo abre em abas, e as outras ações ficam em painéis, modais e menus.

## Mapa

```mermaid
flowchart TD
    OPEN(["Abre o app"]) --> LAST{"Há um último cofre aberto?"}
    LAST -- "Não" --> VAULTS["Escolha de cofre"]
    LAST -- "Sim" --> WORK["Espaço de trabalho"]
    VAULTS --> V_NEW["Criar cofre"]
    VAULTS --> V_OPEN["Abrir pasta"]
    VAULTS --> V_CLOUD["Conectar à nuvem"]
    V_NEW --> WORK
    V_OPEN --> WORK
    V_CLOUD --> WORK

    WORK --> RIBBON["Barra de ícones"]
    WORK --> LEFT["Painel esquerdo"]
    WORK --> TABS["Abas"]
    WORK --> RIGHT["Painel direito"]

    RIBBON --> R_QUICK["Busca rápida"]
    RIBBON --> R_CANVAS["Novo canvas"]
    RIBBON --> R_CMD["Paleta de comandos"]

    LEFT --> L_FILES["Arquivos"]
    LEFT --> L_SEARCH["Busca no cofre"]
    LEFT --> L_FOOT["Rodapé<br/>cofre, sincronização, configurações"]
    L_FILES --> L_TRASH["Lixeira"]
    L_FOOT --> VAULTS
    L_FOOT --> SETTINGS["Configurações"]
    L_FOOT --> SYNC["Detalhes da sincronização"]

    TABS --> T_NOTE["Nota"]
    TABS --> T_CANVAS["Canvas"]
    TABS --> T_FILE["Imagem ou arquivo"]
    TABS --> T_EMPTY["Nova aba"]

    RIGHT --> P_BACK["Links inversos"]
    RIGHT --> P_OUT["Sumário"]
    RIGHT --> P_TAGS["Tags do cofre"]
```

## Escolha de cofre

| Opção | O que pede |
|---|---|
| **Cofres recentes** | Nada. Cada cofre mostra nome, pasta e se é local ou na nuvem |
| **Criar cofre** | Nome, pasta e tipo: local ou na nuvem |
| **Abrir pasta** | Uma pasta existente, inclusive um cofre do Obsidian. Abre como cofre local |
| **Conectar à nuvem** | Endereço do servidor, usuário e senha na primeira vez; depois, só o cofre e a pasta |

## Espaço de trabalho no Windows

```text
┌────┬──────────────┬──────────────────────────────┬────────────┐
│    │ Arquivos  🔍  │ Aba 1 │ Aba 2 │ +            │            │
│ Í  ├──────────────┼──────────────────────────────┤  Links     │
│ c  │ ▾ 00 Inbox   │ ← →   Pasta / Nota        ⋮  │  inversos  │
│ o  │     Ideias   │                              │            │
│ n  │ ▸ 01 Biogr.  │                              │  Sumário   │
│ e  │              │       Nota ou canvas         │            │
│ s  │              │                              │  Tags      │
│    ├──────────────┤                              │            │
│    │ Cofre  ⟳  ⚙ │                              │            │
└────┴──────────────┴──────────────────────────────┴────────────┘
```

| Área | Itens |
|---|---|
| **Barra de ícones** | Mostrar ou esconder o painel, busca rápida, novo canvas, paleta de comandos. Na fase 3: grafo, nota do dia e modelos |
| **Painel esquerdo: arquivos** | Nova nota, nova pasta, ordenar, recolher tudo, árvore e lixeira. Canvas têm uma etiqueta ao lado do nome |
| **Painel esquerdo: busca** | Busca no texto, com filtro por pasta e tag |
| **Rodapé** | Cofre atual e troca de cofre, status da sincronização, configurações |
| **Abas** | Abrir, fechar, reordenar e reabrir a última fechada |
| **Cabeçalho da aba** | Voltar, avançar, caminho e menu `⋮` |
| **Painel direito** | Links inversos, sumário e tags. Começa fechado |

O status da sincronização só aparece em cofres na nuvem.

## Aba de nota

- Título, que é o nome do arquivo
- Propriedades: adicionar, editar, remover e recolher
- Editor, com menu `/` e sugestões ao digitar `[[` ou `#`
- Rodapé com links inversos, palavras e caracteres
- Menu `⋮`: renomear, mover, duplicar, mostrar na pasta (Windows), excluir

## Aba de canvas

| Área | Itens |
|---|---|
| **Quadro** | Fundo pontilhado, cartões, setas e grupos |
| **Barra inferior** | Grupo, texto livre, post-it, seta, página do cofre ou nova, imagem ou arquivo |
| **Barra direita** | Aproximar, afastar, voltar a 100%, ver tudo, desfazer, refazer e ajuda |
| **Menu do quadro** | Novo cartão, nota do cofre, imagem ou arquivo, novo grupo, ver tudo |
| **Menu do cartão** | Editar (textos, e notas se o canvas permitir), transformar em nota, abrir, abrir em outra aba, mostrar na pasta, trocar o arquivo, cor, agrupar, duplicar, remover do canvas |
| **Menu da seta** | Texto, cor, pontas e remover |
| **Menu da seleção** | Alinhar, cor, agrupar, duplicar e remover |

## Diferenças no Android

O app para Android fica para depois do MVP. Este é o plano.

| | Windows | Android |
|---|---|---|
| Painéis | Fixos, com largura ajustável | Gavetas abertas pelo botão ou pelo gesto a partir da borda |
| Abas | Lado a lado no topo | Botão com a contagem, que abre a lista |
| Barra de ícones | À esquerda | Barra inferior: voltar, avançar, busca rápida, nova nota, abas e menu |
| Formatação | Atalhos e menu `/` | Barra acima do teclado e menu `/` |
| Menu de um item | Botão direito | Tocar e segurar |
| Canvas | Completo | Ver, mover cartões e editar textos. Zoom com dois dedos |

## Configurações

| Seção | Itens | Onde vale |
|---|---|---|
| Aparência | Tema | Neste aparelho |
| App | Atualizar sozinho | Neste aparelho |
| Editor | Fonte, largura da linha, verificação ortográfica | No cofre |
| Arquivos | Pasta de anexos, pasta das notas novas, atualizar links ao renomear | No cofre |
| Cofre | Nome, pasta, tipo, colocar na nuvem, desconectar, excluir da nuvem | No cofre |
| Servidor | Endereço, usuário, trocar senha, testar conexão | Neste aparelho |
| Sobre | Versão, procurar atualização, novidades e licenças | — |

## Atalhos no Windows

| Atalho | Ação |
|---|---|
| `Ctrl+O` | Busca rápida |
| `Ctrl+P` | Paleta de comandos |
| `Ctrl+Shift+F` | Busca no cofre |
| `Ctrl+,` | Configurações |
| `Ctrl+N` | Nova nota |
| `Ctrl+T` / `Ctrl+W` | Nova aba / fechar aba |
| `Ctrl+Shift+T` | Reabrir aba fechada |
| `Alt+←` / `Alt+→` | Voltar / avançar |
| `Ctrl+Z` / `Ctrl+Y` | Desfazer / refazer |
| `Shift+1` / `Shift+2` no canvas | Ver tudo / ver só os escolhidos |
| `Ctrl+G` / `Ctrl+D` no canvas | Agrupar / duplicar |
| `Delete` no canvas | Remover do canvas, sem apagar o arquivo |
