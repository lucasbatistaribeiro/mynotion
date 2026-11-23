# Visão geral do produto

**mynotion** é um espaço de trabalho pessoal no estilo Notion: páginas com um editor de blocos, organizadas em árvore e com a opção de publicar uma página na web.

> **Status:** planejamento. Este documento descreve o produto que vamos construir. Nada aqui está implementado ainda.

## Objetivo

Ter um app de notas próprio, com as funções essenciais do Notion na primeira versão, e uma base que permita evoluir para databases (tabelas e kanban) e colaboração em tempo real.

## Referência

O projeto foi planejado a partir do estudo do [adityaphasu/notion-clone](https://github.com/adityaphasu/notion-clone) (Zotion, licença MIT). Usamos as ideias de arquitetura dele, mas não copiamos o código. Os problemas encontrados nesse projeto estão listados em [arquitetura.md](arquitetura.md#problemas-da-referência-que-evitamos), junto com o que fazemos de diferente.

## Público

Uso pessoal, um usuário por conta. Workspaces compartilhados ficam para uma fase posterior (veja o roadmap).

## Funcionalidades do MVP

### Páginas e organização
- Criar páginas e subpáginas sem limite de profundidade
- Sidebar com a árvore de páginas, que abre e fecha em cada nível
- Arrastar e soltar para reordenar páginas
- Favoritos e páginas recentes na sidebar
- Duplicar página
- Lixeira: arquivar (com as subpáginas), restaurar e excluir definitivamente

### Editor
- Editor de blocos com menu `/`: títulos, listas, checklists, toggles, citações, tabelas, código, imagens, vídeos e arquivos
- Título, ícone (emoji) e imagem de capa por página
- Sumário automático e contagem de palavras
- Preferências por página: fonte, largura total, texto pequeno, mostrar sumário
- Salvamento automático depois de uma pausa na digitação

### Busca e navegação
- Busca rápida com `Ctrl+K` / `Cmd+K`, usando índice de busca
- Navegação por favoritos, recentes e árvore

### Publicação
- Publicar uma página com link público somente leitura
- Despublicar a qualquer momento

### Conta e preferências
- Login e cadastro
- Tema claro, escuro ou do sistema
- Fonte padrão do editor e modo foco
- Layout que funciona no celular

## Roadmap

| Fase | Entrega | Principais itens |
|---|---|---|
| 1 | MVP | Tudo da seção acima |
| 2 | Databases | Tabelas com propriedades (texto, número, data, seleção, checkbox), visualização em kanban e em lista, filtros e ordenação |
| 3 | Colaboração | Edição simultânea em tempo real, workspaces, convite de membros com permissões (ler, comentar, editar) |
| 4 | Produtividade | Templates, histórico de versões, comentários, exportar para Markdown e PDF, importar Markdown |

## Documentos relacionados

- [Arquitetura](arquitetura.md): stack, modelo de dados e decisões técnicas
- [Sitemap](sitemap.md): rotas, telas e modais
- [Jornadas](jornadas.md): fluxograma de cada jornada do usuário
