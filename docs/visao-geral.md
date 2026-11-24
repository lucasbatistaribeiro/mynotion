# Visão geral do produto

**mynotion** é um espaço de trabalho pessoal no estilo Notion, com apps para **Windows** e **Android**. As páginas usam um editor de blocos, ficam organizadas em árvore e sincronizam em tempo real entre os aparelhos por um servidor próprio.

> **Status:** planejamento. Este documento descreve o produto que vamos construir. Nada aqui está implementado ainda.

## Objetivo

Ter um app de notas próprio, usado por uma única pessoa, que:

- funcione no PC com Windows e no celular Android;
- funcione sem internet e sincronize sozinho quando a conexão voltar;
- mostre em segundos, num aparelho, o que foi editado no outro;
- guarde os dados num servidor seu, numa VPS da Hostinger, sem depender de serviços de terceiros.

## Referência

O projeto foi planejado a partir do estudo do [adityaphasu/notion-clone](https://github.com/adityaphasu/notion-clone) (Zotion, licença MIT). Aproveitamos as ideias de produto e de interface, mas a arquitetura é outra: sem login, sem Convex e com sincronização offline. As diferenças estão em [arquitetura.md](arquitetura.md).

## Público

Uma pessoa só. Não existem contas, cadastro nem tela de login. Cada aparelho é configurado uma vez com o endereço do servidor e uma credencial.

## Funcionalidades do MVP

### Apps e sincronização
- App para Windows e app para Android, gerados do mesmo código
- Tudo funciona sem internet, com os dados guardados no aparelho
- Sincronização contínua com o servidor quando há conexão
- Indicador de sincronização: sincronizado, sincronizando, sem internet ou erro
- Conflitos resolvidos sem perder texto (a versão descartada vai para a lixeira)
- Exportar todos os dados num arquivo de backup

### Páginas e organização
- Criar páginas e subpáginas sem limite de profundidade
- Sidebar com a árvore de páginas, que abre e fecha em cada nível
- Arrastar e soltar para reordenar páginas
- Favoritos e páginas recentes
- Duplicar página
- Lixeira: arquivar (com as subpáginas), restaurar e excluir definitivamente

### Editor
- Editor de blocos com menu `/`: títulos, listas, checklists, toggles, citações, tabelas, código, imagens e arquivos
- Título, ícone (emoji) e imagem de capa por página
- Sumário automático e contagem de palavras
- Preferências por página: fonte, largura total, texto pequeno, mostrar sumário
- Salvamento automático depois de uma pausa na digitação

### Busca e navegação
- Busca rápida com `Ctrl+K` no Windows e pelo botão de busca no Android
- Busca no título e no texto das páginas, feita no próprio aparelho

### Preferências
- Tema claro, escuro ou do sistema, escolhido em cada aparelho
- Fonte padrão do editor e modo foco, sincronizados entre os aparelhos
- No Android, a sidebar vira uma gaveta

## Fora do MVP

- Tela de login e várias contas
- Publicar páginas na web (está no roadmap)
- App para iOS, macOS e Linux. O Tauri suporta essas plataformas, mas elas não são prioridade

## Roadmap

| Fase | Entrega | Principais itens |
|---|---|---|
| 1 | MVP | Tudo da seção acima, mais o servidor na VPS |
| 2 | Databases | Tabelas com propriedades (texto, número, data, seleção, checkbox), visualização em kanban e em lista, filtros e ordenação |
| 3 | Edição sem conflitos | Trocar a sincronização do conteúdo por Yjs com um servidor Hocuspocus na mesma VPS, que junta edições feitas ao mesmo tempo dentro do mesmo parágrafo. Histórico de versões |
| 4 | Compartilhar e produtividade | Publicar uma página na web com link só leitura, templates, exportar para Markdown e PDF, importar Markdown |

## Custos

| Item | Valor |
|---|---|
| VPS Hostinger KVM 1 | US$ 6,49/mês no contrato de 24 meses, renovando a US$ 11,99/mês (preços de novembro de 2026; confirmar em reais no site) |
| Domínio | Opcional, se você já tiver um. Basta um subdomínio apontando para a VPS |
| Apps | Sem custo. Os apps de Windows e Android são instalados direto, sem loja. Publicar na Google Play custa uma taxa única de cadastro de desenvolvedor |

## Documentos relacionados

- [Arquitetura](arquitetura.md): stack, sincronização, modelo de dados, servidor e segurança
- [Sitemap](sitemap.md): telas, sidebar, modais e menus
- [Jornadas](jornadas.md): fluxograma de cada jornada
