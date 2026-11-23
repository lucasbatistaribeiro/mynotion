# Jornadas do usuário

Cada jornada tem um fluxograma e as regras que valem para ela. Os nomes entre crases (`create`, `archive`...) são as funções do backend no Convex.

1. [Acesso e autenticação](#1-acesso-e-autenticação)
2. [Criar página](#2-criar-página)
3. [Editar página](#3-editar-página)
4. [Organizar páginas](#4-organizar-páginas)
5. [Buscar e navegar](#5-buscar-e-navegar)
6. [Lixeira](#6-lixeira)
7. [Publicar e compartilhar](#7-publicar-e-compartilhar)
8. [Capa, ícone e arquivos](#8-capa-ícone-e-arquivos)
9. [Configurações](#9-configurações)

---

## 1. Acesso e autenticação

```mermaid
flowchart TD
    A(["Visitante abre o app"]) --> B{"Tem sessão ativa?"}
    B -- "Sim" --> L["Landing mostra 'Abrir mynotion'"]
    L --> DOCS
    B -- "Não" --> C["Landing page"]
    C --> D{"Já tem conta?"}
    D -- "Sim" --> E["/sign-in"]
    D -- "Não" --> F["/sign-up"]
    F --> G["Cria conta no Clerk"]
    G --> DOCS
    E --> H{"Credenciais corretas?"}
    H -- "Não" --> E
    H -- "Sim" --> DOCS["/documents"]
    DOCS --> I{"Tem páginas?"}
    I -- "Não" --> J["Tela de boas-vindas com 'Nova página'"]
    I -- "Sim" --> K["Sidebar com a árvore de páginas"]

    X(["Abre rota logada sem sessão"]) --> Y["Middleware bloqueia"] --> C
    S(["Clica em sair no menu do usuário"]) --> T["Clerk encerra a sessão"] --> C
```

- As rotas públicas são `/`, `/sign-in`, `/sign-up`, `/preview/*` e `/api/edgestore/*`. Todo o resto exige sessão.
- Enquanto o Convex confirma a sessão, a área logada mostra um indicador de carregamento.

## 2. Criar página

```mermaid
flowchart TD
    A(["Usuário quer uma página nova"]) --> B{"Onde?"}
    B -- "'Nova página' na sidebar ou no início" --> C["create sem página-mãe"]
    B -- "'+' ao lado de uma página" --> D["create com parentDocument"]
    D --> E["Abre o item da página-mãe na árvore"]
    C --> F["Página 'Sem título' criada"]
    E --> F
    F --> G["Aviso: 'Página criada'"]
    G --> H["Abre /documents/:id"]
    H --> I["Cursor no título"]

    C -. "falha" .-> Z["Aviso: 'Não foi possível criar a página'"]
    D -. "falha" .-> Z
```

- A página nasce com `isArchived = false`, `isPublished = false`, `fullWidth = true` e `showToc = true`.
- Uma página nova aparece no topo da lista de irmãos até ser reordenada.

## 3. Editar página

```mermaid
flowchart TD
    A(["Abre /documents/:id"]) --> B{"Página existe e é do usuário?"}
    B -- "Não" --> C["Tela 'Página não encontrada'"]
    B -- "Sim" --> D["markOpened atualiza Recentes"]
    D --> E["Mostra capa, ícone, título e editor"]
    E --> F{"O que o usuário edita?"}

    F -- "Título" --> G["update com title"]
    G --> G2["Sidebar, trilha e aba do navegador mudam na hora"]

    F -- "Conteúdo" --> H["Digita no editor"]
    H --> I{"Passaram 800 ms sem digitar?"}
    I -- "Não" --> H
    I -- "Sim" --> J["update com content e plainText"]
    J --> K["Atualiza contagem de palavras e sumário"]

    F -- "Bloco pelo menu /" --> M["Escolhe o tipo de bloco"]
    M --> N{"É mídia?"}
    N -- "Sim" --> O["Jornada 8: upload"]
    N -- "Não" --> H

    F -- "Preferências no menu …" --> P["Fonte, largura total, texto pequeno ou sumário"]
    P --> Q["update com a preferência"]
```

- Se a página estiver na lixeira, o editor fica só leitura e aparece o aviso com **Restaurar** e **Excluir definitivamente**.
- Ao sair da página com uma gravação pendente, ela é enviada antes de trocar de rota.

## 4. Organizar páginas

```mermaid
flowchart TD
    A(["Usuário na sidebar"]) --> B{"Ação"}

    B -- "Seta ao lado da página" --> C{"Está aberta?"}
    C -- "Não" --> D["Carrega e mostra as subpáginas"]
    C -- "Sim" --> E["Esconde as subpáginas"]
    D --> D2{"Tem subpáginas?"}
    D2 -- "Não" --> D3["Mostra 'Sem páginas dentro'"]

    B -- "Arrasta uma página" --> F["Solta em outra posição entre os irmãos"]
    F --> G["Interface reordena na hora"]
    G --> H["reorder renumera os irmãos"]
    H -. "falha" .-> H2["Volta à ordem anterior e mostra aviso"]

    B -- "Menu … da página" --> I{"Opção"}
    I -- "Favoritar" --> J["toggleFavorite"]
    J --> J2["Aparece ou some de Favoritos"]
    I -- "Duplicar" --> K["duplicate cria 'Título (cópia)' no mesmo nível"]
    I -- "Mover para a lixeira" --> L["Jornada 6"]
    I -- "Nova subpágina" --> M["Jornada 2"]
```

- No MVP só é possível reordenar entre irmãos. Mover uma página para dentro de outra fica para depois.
- Duplicar copia conteúdo, capa, ícone e preferências, mas não as subpáginas. A cópia não fica favoritada nem publicada.

## 5. Buscar e navegar

```mermaid
flowchart TD
    A(["Usuário quer achar uma página"]) --> B{"Como?"}

    B -- "Ctrl+K, Cmd+K ou 'Buscar'" --> C["Abre a busca"]
    C --> D["Digita o termo"]
    D --> E["Consulta o índice search_text"]
    E --> F{"Achou resultados?"}
    F -- "Não" --> G["'Nenhum resultado'"]
    G --> D
    F -- "Sim" --> H["Lista com ícone e título"]
    H --> I["Escolhe com clique ou Enter"]
    I --> OPEN

    B -- "Favoritos" --> J["Clica na página favorita"] --> OPEN
    B -- "Recentes" --> K["Clica numa das últimas abertas"] --> OPEN
    B -- "Árvore" --> L["Abre os níveis até achar"] --> OPEN
    B -- "Trilha no topo da página" --> M["Clica numa página-mãe"] --> OPEN

    OPEN["Abre /documents/:id"] --> N["Fecha a busca e a gaveta no celular"]
```

- A busca procura no título e no texto da página, e ignora páginas na lixeira.
- Sem termo digitado, a busca mostra as páginas recentes.

## 6. Lixeira

```mermaid
flowchart TD
    A(["Mover para a lixeira"]) --> B["archive marca a página e todas as subpáginas"]
    B --> C{"Era a página aberta?"}
    C -- "Sim" --> D["Volta para /documents"]
    C -- "Não" --> E["Página some da sidebar"]
    D --> E

    F(["Abre a Lixeira"]) --> G["Lista páginas arquivadas"]
    G --> H["Filtra pelo título"]
    G --> I{"Ação"}

    I -- "Abrir" --> I2["Página em só leitura com aviso"]
    I -- "Restaurar" --> J["restore desarquiva a página e as subpáginas"]
    J --> K{"Página-mãe ainda na lixeira?"}
    K -- "Sim" --> L["Página volta para a raiz"]
    K -- "Não" --> M["Página volta para o lugar de antes"]

    I -- "Excluir definitivamente" --> N["Confirmação: 'Não é possível desfazer'"]
    N --> O{"Confirma?"}
    O -- "Não" --> G
    O -- "Sim" --> P["remove apaga a página e todas as subpáginas"]
    P --> Q["Apaga os arquivos delas no EdgeStore"]

    I -- "Esvaziar lixeira" --> R["Confirmação"]
    R --> S{"Confirma?"}
    S -- "Não" --> G
    S -- "Sim" --> T["removeAll apaga tudo o que está na lixeira, com arquivos"]
```

- Páginas na lixeira não aparecem na sidebar, na busca, nos favoritos, nos recentes nem no link público.
- Exclusões grandes rodam em lotes no servidor. A interface já tira as páginas da lista e mostra um aviso ao terminar.

## 7. Publicar e compartilhar

```mermaid
flowchart TD
    A(["Clica em 'Publicar' na página"]) --> B{"Já está publicada?"}
    B -- "Não" --> C["Explica que a página ficará visível para quem tiver o link"]
    C --> D["Clica em 'Publicar'"]
    D --> E["update com isPublished = true"]
    E --> F["Mostra o link /preview/:id e o botão copiar"]
    B -- "Sim" --> F
    F --> G{"Ação"}
    G -- "Copiar" --> H["Link copiado e aviso"]
    G -- "Despublicar" --> I["update com isPublished = false"]
    I --> J["Link deixa de funcionar"]

    V(["Visitante abre /preview/:id"]) --> W{"Publicada e fora da lixeira?"}
    W -- "Sim" --> X["Mostra capa, ícone, título e conteúdo só leitura"]
    W -- "Não" --> Y["'Página não encontrada'"]
```

- O visitante não precisa de conta e não pode editar.
- Subpáginas não são publicadas junto com a página-mãe.

## 8. Capa, ícone e arquivos

```mermaid
flowchart TD
    A(["Na página"]) --> B{"O que adicionar?"}

    B -- "Ícone" --> C["Abre o seletor de emoji"]
    C --> D["Escolhe um emoji"]
    D --> E["update com icon"]
    E --> E2["Ícone aparece na sidebar e na aba do navegador"]
    C --> C2["Remover ícone"] --> C3["removeIcon"]

    B -- "Capa" --> F["Arrasta ou escolhe a imagem"]
    F --> G{"Imagem válida e dentro do limite?"}
    G -- "Não" --> G2["Mostra o erro"]
    G -- "Sim" --> H["Envia ao EdgeStore com barra de progresso"]
    H --> I{"Já tinha capa?"}
    I -- "Sim" --> J["Substitui o arquivo antigo"]
    I -- "Não" --> K["Cria arquivo novo"]
    J --> L["update com coverImage e registro em files"]
    K --> L
    L --> M{"Depois"}
    M -- "Trocar" --> F
    M -- "Remover" --> N["Apaga do EdgeStore e chama removeCoverImage"]

    B -- "Mídia no editor" --> O["Bloco de imagem, vídeo, áudio ou arquivo"]
    O --> P["Envia ao EdgeStore"]
    P --> Q["Bloco recebe a URL e registra em files"]
    Q --> R{"Bloco apagado depois?"}
    R -- "Sim" --> S["Arquivo é apagado do EdgeStore"]
```

## 9. Configurações

```mermaid
flowchart TD
    A(["Abre 'Configurações'"]) --> B{"O que muda?"}
    B -- "Tema" --> C{"Claro, escuro ou sistema"}
    C --> D["next-themes aplica e guarda no navegador"]
    B -- "Fonte padrão" --> E["Padrão, serifa ou mono"]
    E --> F["Salva em userSettings"]
    F --> G["Páginas novas usam essa fonte"]
    B -- "Modo foco" --> H["Liga ou desliga"]
    H --> I["Salva em userSettings"]
    I --> J["Sidebar e barras somem enquanto o usuário digita"]
```

- A fonte escolhida no menu de uma página vale só para ela e tem prioridade sobre a fonte padrão.
