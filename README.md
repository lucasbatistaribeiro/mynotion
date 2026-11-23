# mynotion

Um espaço de trabalho pessoal no estilo Notion: páginas com editor de blocos, organizadas em árvore, com busca rápida, lixeira e publicação na web.

> **Status:** em planejamento. A documentação do produto está pronta; o código ainda não começou.

## Funcionalidades planejadas (MVP)

- 📝 Editor de blocos com menu `/`: títulos, listas, checklists, tabelas, código, imagens e arquivos
- 📂 Páginas e subpáginas sem limite de profundidade
- 🖐️ Arrastar e soltar para reordenar páginas na sidebar
- ⭐ Favoritos e páginas recentes
- 🔍 Busca rápida com `Ctrl+K` no título e no texto
- 🎨 Ícone e imagem de capa por página, sumário automático
- 🗑️ Lixeira com restauração e exclusão definitiva, incluindo subpáginas
- 🌍 Publicar uma página com link público somente leitura
- 🌓 Tema claro e escuro, layout para celular
- 💾 Salvamento automático

Depois do MVP vêm databases (tabelas e kanban), colaboração em tempo real e templates. Veja o [roadmap](docs/visao-geral.md#roadmap).

## Stack proposta

| Camada | Tecnologia |
|---|---|
| Front-end | Next.js, React, TypeScript |
| UI | Tailwind CSS, shadcn/ui |
| Editor | BlockNote |
| Backend e banco em tempo real | Convex |
| Autenticação | Clerk |
| Arquivos | EdgeStore |

Os motivos e o modelo de dados estão em [docs/arquitetura.md](docs/arquitetura.md).

## Documentação

| Documento | Conteúdo |
|---|---|
| [Visão geral](docs/visao-geral.md) | Objetivo, funcionalidades e roadmap |
| [Arquitetura](docs/arquitetura.md) | Stack, componentes, modelo de dados, índices e regras de negócio |
| [Sitemap](docs/sitemap.md) | Rotas, sidebar, modais e menus |
| [Jornadas](docs/jornadas.md) | Fluxograma de cada jornada do usuário |

Os diagramas usam [Mermaid](https://mermaid.js.org/) e aparecem desenhados direto no GitHub.

## Mapa do app

```mermaid
flowchart LR
    LAND["/ Landing"] --> AUTH["/sign-in e /sign-up"]
    AUTH --> DOCS["/documents"]
    DOCS --> DOC["/documents/:id<br/>editor"]
    DOC -. "publicar" .-> PREVIEW["/preview/:id<br/>leitura pública"]
```

## Como rodar

O projeto ainda não tem código. Quando tiver, os passos serão:

1. Instalar as dependências com `npm install`
2. Copiar `.env.example` para `.env.local` e preencher as chaves do Convex, do Clerk e do EdgeStore
3. Rodar o backend com `npx convex dev`
4. Rodar o front-end com `npm run dev`

## Créditos

O planejamento partiu do estudo do [adityaphasu/notion-clone](https://github.com/adityaphasu/notion-clone) (licença MIT). Este repositório não copia o código dele.

## Licença

Domínio público, sob [The Unlicense](LICENSE).
