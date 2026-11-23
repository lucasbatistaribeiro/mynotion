# Sitemap

O app tem poucas rotas. A maior parte das ações acontece em modais e menus dentro da área logada.

## Mapa

```mermaid
flowchart TD
    ROOT(["mynotion"])

    subgraph PUB["Público, sem login"]
        LAND["/<br/>Landing page"]
        SIGNIN["/sign-in<br/>Entrar"]
        SIGNUP["/sign-up<br/>Criar conta"]
        PREVIEW["/preview/:documentId<br/>Página publicada, só leitura"]
    end

    subgraph APP["Área logada"]
        DOCS["/documents<br/>Início"]
        DOC["/documents/:documentId<br/>Editor da página"]
    end

    subgraph SIDE["Sidebar, presente em toda a área logada"]
        S_SEARCH["Buscar"]
        S_SETTINGS["Configurações"]
        S_NEW["Nova página"]
        S_FAV["Favoritos"]
        S_RECENT["Recentes"]
        S_TREE["Árvore de páginas"]
        S_TRASH["Lixeira"]
        S_USER["Menu do usuário"]
    end

    subgraph OVER["Modais e menus"]
        M_SEARCH["Busca Ctrl+K"]
        M_SETTINGS["Configurações<br/>tema, fonte, modo foco"]
        M_TRASH["Lixeira<br/>restaurar, excluir, esvaziar"]
        M_COVER["Capa<br/>enviar, trocar, remover"]
        M_ICON["Seletor de emoji"]
        M_PUBLISH["Publicar<br/>ativar, copiar link, despublicar"]
        M_MENU["Menu da página<br/>favoritar, duplicar, preferências, lixeira"]
        M_CONFIRM["Confirmação de exclusão"]
    end

    API["/api/edgestore/*<br/>upload de arquivos"]

    ROOT --> LAND
    LAND --> SIGNIN
    LAND --> SIGNUP
    SIGNIN --> DOCS
    SIGNUP --> DOCS
    DOCS --> DOC
    DOC -. "link público" .-> PREVIEW

    DOCS --- SIDE
    DOC --- SIDE
    S_SEARCH --> M_SEARCH
    S_SETTINGS --> M_SETTINGS
    S_TRASH --> M_TRASH
    M_TRASH --> M_CONFIRM
    S_NEW --> DOC
    S_FAV --> DOC
    S_RECENT --> DOC
    S_TREE --> DOC
    M_SEARCH --> DOC

    DOC --> M_COVER
    DOC --> M_ICON
    DOC --> M_PUBLISH
    DOC --> M_MENU
    M_COVER --> API
    DOC -. "mídia do editor" .-> API
```

## Rotas

| Rota | Acesso | Conteúdo |
|---|---|---|
| `/` | Público | Landing page com apresentação e botões de entrar e criar conta. Se o usuário já estiver logado, o botão leva para `/documents` |
| `/sign-in` | Público | Login (Clerk) |
| `/sign-up` | Público | Cadastro (Clerk) |
| `/documents` | Logado | Início: boas-vindas e botão "Nova página" quando não há página aberta |
| `/documents/:documentId` | Logado, dono da página | Capa, ícone, título, editor, sumário e barra da página (publicar, menu) |
| `/preview/:documentId` | Público, se a página estiver publicada | Mesma página em modo leitura. Mostra "não encontrada" se não estiver publicada ou estiver na lixeira |
| `/api/edgestore/*` | Chamado pelo app | Upload, troca e exclusão de arquivos |

Qualquer rota da área logada acessada sem sessão redireciona para `/`.

## Sidebar

| Item | Ação |
|---|---|
| Menu do usuário | Nome, avatar e sair |
| Buscar | Abre a busca `Ctrl+K` |
| Configurações | Abre o modal de configurações |
| Nova página | Cria uma página na raiz e abre no editor |
| Favoritos | Lista as páginas favoritadas |
| Recentes | Lista as últimas páginas abertas |
| Árvore de páginas | Páginas da raiz; cada uma abre e fecha as subpáginas. Ao passar o mouse aparecem `+` (subpágina) e `…` (menu) |
| Lixeira | Abre a lista de páginas arquivadas |

No celular, a sidebar vira uma gaveta que abre por cima do conteúdo.

## Barra da página

Fica no topo de `/documents/:documentId`:

- Caminho até a página (trilha de páginas-mãe)
- Botão **Publicar**
- Menu **…**: favoritar, duplicar, fonte, largura total, texto pequeno, mostrar sumário, contagem de palavras, última edição, mover para a lixeira
- Quando a página está na lixeira, aparece um aviso com **Restaurar** e **Excluir definitivamente**
