# Visão geral do produto

**mynotion** é um app pessoal de notas para **Windows** que funciona como o Obsidian: as notas são arquivos Markdown dentro de **cofres**, que podem ficar só no aparelho ou sincronizar por um servidor próprio. Também tem **canvas**, um quadro infinito para organizar notas, textos e imagens. O app para **Android** fica para depois do MVP.

> **Status:** [fase 1](fase-1.md) concluída: o app funciona no Windows com cofres locais. Este documento descreve o produto completo, e a nuvem entra na fase 2.

## Objetivo

Ter um app de notas próprio, para uma única pessoa, que:

- guarde as notas em arquivos comuns, que abrem em qualquer editor mesmo sem o mynotion;
- deixe escolher, em cada cofre, entre ficar só no aparelho ou sincronizar;
- funcione sem internet, inclusive nos cofres na nuvem;
- permita pensar visualmente com canvas ligados às notas;
- continue rápido com milhares de notas, para servir de segundo cérebro.

## Conceitos

| Conceito | O que é |
|---|---|
| **Cofre** | Uma pasta com notas, canvas e anexos. Cada cofre tem sua própria busca, lixeira e configurações |
| **Cofre local** | Fica só no aparelho. Não usa o servidor |
| **Cofre na nuvem** | Fica completo em cada aparelho conectado e sincroniza pela VPS |
| **Nota** | Um arquivo `.md` |
| **Propriedades** | Dados no topo da nota: texto, número, data, lista, caixa de seleção e tags |
| **Link** | `[[Nome da nota]]`, que liga uma nota a outra |
| **Link inverso** | Lista das notas que apontam para a nota aberta |
| **Canvas** | Um arquivo `.canvas` no formato aberto [JSON Canvas](https://jsoncanvas.org/) |

## Funcionalidades do MVP

### Cofres
- Criar um cofre, abrir uma pasta existente ou conectar a um cofre na nuvem
- Trocar de cofre pelo rodapé do painel lateral
- Transformar cofre local em cofre na nuvem e desconectar um cofre da nuvem
- Abrir uma pasta de cofre do Obsidian, sem alterar a pasta `.obsidian`

### Interface
- Barra de ícones, painel lateral, abas e área central
- Árvore de pastas com criar, renomear, mover e excluir
- Histórico de voltar e avançar em cada aba
- Paleta de comandos e atalhos de teclado no Windows
- Tema claro, escuro ou do sistema, só com pretos, cinzas neutros e brancos. O destaque é branco no escuro e preto no claro

### Notas
- Editor Markdown que mostra a formatação enquanto você escreve
- Menu `/` para inserir títulos, listas, tabelas, código e imagens
- Painel de propriedades
- Links `[[ ]]` com sugestão de notas, links inversos e tags
- Renomear ou mover uma nota atualiza os links que apontam para ela
- Salvamento automático

### Canvas
- Quadro infinito com zoom, arrastar, ajustar à tela, desfazer e refazer
- Cartões de texto, de nota do cofre e de imagem ou arquivo
- Editar um cartão de nota altera o arquivo original
- Setas entre cartões, com texto e cor
- Grupos para organizar cartões

### Busca, lixeira e sincronização
- Busca rápida por nome e busca no texto do cofre
- Lixeira por cofre, com restauração
- Status de sincronização nos cofres na nuvem
- Conflitos resolvidos sem perder texto

## Fora do MVP

- App para Android, adiado para depois do MVP
- Login e várias contas
- Colaboração com outras pessoas
- Plugins, inclusive os da comunidade do Obsidian
- iOS, macOS e Linux

## Roadmap

| Fase | Entrega | Principais itens |
|---|---|---|
| 0 | Testes técnicos | Editor com formatação ao vivo, índice em SQLite com cofre grande, canvas e ida e volta de um arquivo pela sincronização. **Concluída** |
| 1 | MVP: cofre local no Windows | Cofres, interface, editor, propriedades, links, busca, lixeira e canvas |
| 2 | MVP: nuvem | Servidor na VPS, cofres na nuvem entre computadores e telas de conflito |
| 3 | Organização | Grafo de links, nota do dia, modelos, favoritos, bases em cartões e dentro das páginas |
| 4 | Extras | Histórico de versões, criptografia dos cofres na nuvem, exportar para PDF e publicar uma nota na web |
| Sem data | App Android | Testes de acesso a pastas, teclado e SQLite no celular. Depois, o app com as mesmas notas e um canvas simplificado |

A fase 0 vem antes porque o resultado dela pode mudar a [arquitetura](arquitetura.md#riscos-e-testes-da-fase-0).

## Custos

| Item | Valor |
|---|---|
| Cofres locais | Sem custo |
| Cofres na nuvem | VPS Hostinger KVM 1: US$ 6,49/mês no contrato de 24 meses, renovando a US$ 11,99/mês (preços de novembro de 2026; confirmar em reais no site) |
| Endereço do servidor | Um subdomínio de um domínio seu |
| Apps | Instalados direto, sem loja |

A VPS só é necessária a partir da fase 2.

## Referências

- **Obsidian:** referência de funcionamento e de organização da interface. O mynotion terá identidade, ícones e cores próprios e não tem ligação com o Obsidian, cujo código é fechado.
- **[obsidian-livesync](https://github.com/vrtmrz/obsidian-livesync)** (MIT): referência de sincronização de cofres com CouchDB.
- **[notion-clone](https://github.com/adityaphasu/notion-clone)** (MIT): ponto de partida do estudo inicial.

## Documentos relacionados

- [Arquitetura](arquitetura.md): stack, formato dos arquivos, sincronização e servidor
- [Fase 0](fase-0.md): resultados dos testes técnicos
- [Fase 1](fase-1.md): andamento do cofre local no Windows
- [Sitemap](sitemap.md): telas, painéis, modais e menus
- [Jornadas](jornadas.md): fluxograma de cada jornada
