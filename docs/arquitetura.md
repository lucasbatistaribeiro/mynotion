# Arquitetura

> **Status:** proposta. A stack abaixo segue a do projeto de referência, com os problemas dele corrigidos. Ela ainda pode mudar antes do primeiro código.

## Stack

| Camada | Tecnologia | Papel |
|---|---|---|
| Front-end | Next.js (App Router), React, TypeScript | Rotas, páginas e componentes |
| UI | Tailwind CSS, shadcn/ui, lucide-react | Componentes visuais e ícones |
| Editor | BlockNote | Editor de blocos com menu `/` |
| Backend e banco | Convex | Banco em tempo real, queries e mutations em TypeScript |
| Autenticação | Clerk | Login, cadastro e sessão (JWT validado pelo Convex) |
| Arquivos | EdgeStore | Upload de capas e de mídia do editor |
| Interações | dnd-kit, cmdk, zustand, sonner | Arrastar e soltar, busca `Ctrl+K`, estado de UI, avisos |
| Tema | next-themes | Claro, escuro e sistema |

## Visão de componentes

```mermaid
flowchart LR
    subgraph Navegador
        UI["Next.js + React<br/>sidebar, editor, modais"]
        BN["BlockNote<br/>editor de blocos"]
        UI --- BN
    end

    subgraph Serviços
        CLERK["Clerk<br/>autenticação"]
        CONVEX["Convex<br/>queries, mutations e banco"]
        EDGE["EdgeStore<br/>arquivos"]
    end

    UI -- "login e sessão" --> CLERK
    UI -- "queries reativas e mutations via WebSocket" --> CONVEX
    CONVEX -- "valida o JWT emitido pelo Clerk" --> CLERK
    BN -- "upload e exclusão de arquivos" --> EDGE
    UI -- "rota /api/edgestore" --> EDGE
```

## Modelo de dados

```mermaid
erDiagram
    USUARIO ||--o{ DOCUMENTO : "possui"
    DOCUMENTO |o--o{ DOCUMENTO : "é pai de"
    USUARIO ||--o| PREFERENCIAS : "tem"
    DOCUMENTO ||--o{ ARQUIVO : "usa"

    USUARIO {
        string id "vem do Clerk"
        string nome
        string email
    }

    DOCUMENTO {
        id _id
        string userId
        string title
        id parentDocument "opcional, vazio na raiz"
        string content "JSON dos blocos do BlockNote"
        string plainText "texto puro para a busca"
        string icon "emoji, opcional"
        string coverImage "URL, opcional"
        boolean isArchived
        boolean isPublished
        boolean isFavorite
        number order "posição entre irmãos"
        number updatedAt
        number lastOpenedAt
        string editorFont
        boolean fullWidth
        boolean smallText
        boolean showToc
    }

    PREFERENCIAS {
        string userId
        string editorFont "fonte padrão"
        boolean focusMode
    }

    ARQUIVO {
        id _id
        string userId
        id documentId
        string url
        string kind "capa ou mídia"
    }
```

O usuário não é uma tabela no Convex: os dados dele ficam no Clerk, e as tabelas guardam só o `userId`.

### Índices

| Tabela | Índice | Campos | Usado em |
|---|---|---|---|
| documents | `by_user_parent` | `userId`, `isArchived`, `parentDocument` | Filhos de uma página na sidebar |
| documents | `by_user_archived` | `userId`, `isArchived` | Lixeira e lista geral |
| documents | `by_user_favorite` | `userId`, `isFavorite`, `isArchived` | Favoritos |
| documents | `by_user_recent` | `userId`, `lastOpenedAt` | Recentes |
| documents | busca `search_text` | texto: `plainText` (com o título); filtros: `userId`, `isArchived` | Busca `Ctrl+K` |
| userSettings | `by_user` | `userId` | Preferências |
| files | `by_document` | `documentId` | Apagar arquivos junto com a página |

## Fluxo de salvamento automático

O conteúdo só é gravado depois de uma pausa na digitação, e não a cada tecla.

```mermaid
sequenceDiagram
    actor U as Usuário
    participant E as Editor
    participant D as Espera de 800 ms
    participant C as Convex
    participant O as Outras abas

    U->>E: digita
    E->>D: avisa que houve mudança
    Note over D: cada nova tecla reinicia a espera
    D->>C: update com content e plainText
    C-->>E: confirma e atualiza updatedAt
    C-->>O: query reativa envia a nova versão
```

## Regras de negócio

- **Dono da página:** toda query e mutation confere se `userId` da página é o usuário logado. A única exceção é a leitura de uma página publicada e não arquivada.
- **Arquivar:** arquiva a página e todas as subpáginas, esperando cada gravação terminar.
- **Restaurar:** restaura a página e as subpáginas. Se a página-mãe ainda estiver na lixeira, a página restaurada vai para a raiz.
- **Excluir definitivamente:** apaga a página, todas as subpáginas e os arquivos delas no EdgeStore. Árvores grandes são apagadas em lotes com `ctx.scheduler`, para não passar do limite de uma mutation.
- **Ordem:** `order` vale só entre irmãos. Ao arrastar, os irmãos são renumerados.
- **Publicar:** uma página publicada pode ser lida por qualquer pessoa em `/preview/[id]`, sem login e sem edição. Subpáginas não são publicadas junto.

## Problemas da referência que evitamos

| Problema no notion-clone | Consequência | O que fazemos |
|---|---|---|
| Arquivar e restaurar recursivos chamados sem `await` | Subpáginas podem não ir para a lixeira ou não voltar | Esperar todas as gravações antes de terminar a mutation |
| Excluir apaga só a página-mãe | Subpáginas ficam órfãs na lixeira | Exclusão recursiva, incluindo os arquivos |
| Salva o documento inteiro a cada tecla | Muitas gravações; duas abas sobrescrevem uma à outra | Espera de 800 ms antes de salvar; colaboração real fica para a fase 3 |
| Busca baixa todos os documentos | Fica lenta com muitas páginas | Índice de busca do Convex sobre `plainText` |
| Lixeira e favoritos filtram tudo em memória | Leitura desnecessária | Índices específicos (tabela acima) |
| Arquivos encontrados lendo o JSON do conteúdo | Difícil saber o que apagar | Tabela `files` ligando arquivo e página |

## Estrutura de pastas planejada

```text
mynotion/
├── app/
│   ├── (landing)/              # landing page pública
│   ├── (auth)/                 # sign-in e sign-up
│   ├── (main)/                 # área logada: sidebar + páginas
│   │   ├── _components/        # sidebar, item da árvore, lixeira, publicar...
│   │   └── documents/
│   │       ├── page.tsx        # início, sem página aberta
│   │       └── [documentId]/   # editor da página
│   ├── (public)/preview/[documentId]/  # página publicada
│   └── api/edgestore/          # rota de upload
├── components/                 # editor, capa, toolbar, modais, ui (shadcn)
├── convex/                     # schema e funções do backend
├── hooks/                      # stores zustand e hooks
├── lib/                        # utilidades
└── docs/                       # esta documentação
```
