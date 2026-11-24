# Sitemap

O mynotion é um app instalado, não um site. As "rotas" abaixo são telas internas do app, iguais no Windows e no Android. A maior parte das ações acontece em modais e menus.

## Mapa

```mermaid
flowchart TD
    OPEN(["Abre o app"]) --> FIRST{"Primeira vez neste aparelho?"}
    FIRST -- "Sim" --> SETUP["/setup<br/>Configurar servidor"]
    FIRST -- "Não" --> HOME
    SETUP --> HOME

    subgraph APP["Telas"]
        HOME["/<br/>Início"]
        PAGE["/page/:id<br/>Editor da página"]
    end

    subgraph SIDE["Sidebar, presente em todas as telas depois do setup"]
        S_SYNC["Status da sincronização"]
        S_SEARCH["Buscar"]
        S_SETTINGS["Configurações"]
        S_NEW["Nova página"]
        S_FAV["Favoritos"]
        S_RECENT["Recentes"]
        S_TREE["Árvore de páginas"]
        S_TRASH["Lixeira"]
    end

    subgraph OVER["Modais e menus"]
        M_SEARCH["Busca"]
        M_SETTINGS["Configurações<br/>aparência, editor, servidor, backup"]
        M_SYNC["Detalhes da sincronização"]
        M_TRASH["Lixeira<br/>restaurar, excluir, esvaziar"]
        M_COVER["Capa<br/>escolher, trocar, remover"]
        M_ICON["Seletor de emoji"]
        M_MENU["Menu da página<br/>favoritar, duplicar, preferências, lixeira"]
        M_CONFIRM["Confirmação de exclusão"]
    end

    HOME --> PAGE
    HOME --- SIDE
    PAGE --- SIDE

    S_SYNC --> M_SYNC
    S_SEARCH --> M_SEARCH
    S_SETTINGS --> M_SETTINGS
    S_TRASH --> M_TRASH
    M_TRASH --> M_CONFIRM
    S_NEW --> PAGE
    S_FAV --> PAGE
    S_RECENT --> PAGE
    S_TREE --> PAGE
    M_SEARCH --> PAGE
    M_SETTINGS -. "trocar servidor" .-> SETUP

    PAGE --> M_COVER
    PAGE --> M_ICON
    PAGE --> M_MENU
```

## Telas

| Tela | Quando aparece | Conteúdo |
|---|---|---|
| `/setup` | Na primeira vez em cada aparelho, ou ao trocar de servidor | Endereço do servidor, usuário e senha, botão "Testar conexão" e opção "Configurar depois" |
| `/` | Ao abrir o app sem página escolhida | Boas-vindas, botão "Nova página" e páginas recentes |
| `/page/:id` | Ao abrir uma página | Capa, ícone, título, editor, sumário e barra da página |

Ao abrir o app, ele volta para a última página aberta naquele aparelho.

## Sidebar

| Item | Ação |
|---|---|
| Status da sincronização | Ícone e texto: sincronizado, sincronizando, sem internet, erro ou não configurado. Clicar abre os detalhes |
| Buscar | Abre a busca (`Ctrl+K` no Windows) |
| Configurações | Abre o modal de configurações |
| Nova página | Cria uma página na raiz e abre no editor |
| Favoritos | Páginas favoritadas |
| Recentes | Últimas páginas abertas neste aparelho |
| Árvore de páginas | Páginas da raiz; cada uma abre e fecha as subpáginas. Mostra `+` (subpágina) e `…` (menu) ao passar o mouse no Windows ou ao tocar e segurar no Android |
| Lixeira | Abre a lista de páginas arquivadas |

### Diferenças entre Windows e Android

| | Windows | Android |
|---|---|---|
| Sidebar | Fixa à esquerda, pode ser recolhida e redimensionada | Gaveta que abre pelo botão de menu ou deslizando da borda |
| Busca | `Ctrl+K` ou item "Buscar" | Botão de busca na barra superior |
| Menu da página | Botão `…` | Botão `…` ou tocar e segurar na sidebar |
| Arrastar páginas | Com o mouse | Tocar, segurar e arrastar |

## Configurações

| Seção | Itens | Vale para |
|---|---|---|
| Aparência | Tema claro, escuro ou do sistema | Só este aparelho |
| Editor | Fonte padrão, modo foco | Todos os aparelhos |
| Servidor | Endereço, usuário, testar conexão, pausar ou retomar a sincronização, trocar senha salva | Só este aparelho |
| Dados | Exportar backup, ver espaço usado | Só este aparelho |
| Sobre | Versão do app | — |

## Barra da página

Fica no topo de `/page/:id`:

- Caminho até a página (trilha de páginas-mãe)
- Menu **…**: favoritar, duplicar, fonte, largura total, texto pequeno, mostrar sumário, contagem de palavras, última edição, mover para a lixeira
- Quando a página está na lixeira, aparece um aviso com **Restaurar** e **Excluir definitivamente**
