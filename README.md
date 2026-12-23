# mynotion

Um app pessoal de notas para **Windows** e **Android** que funciona como o Obsidian: notas em arquivos Markdown, dentro de cofres **locais ou na nuvem**, com links entre notas e **canvas**.

> **Status:** em planejamento. A documentação do produto está pronta; o código ainda não começou.

## Funcionalidades planejadas (MVP)

- 🗄️ **Cofres:** pastas comuns, só no aparelho ou sincronizadas pelo seu próprio servidor
- 📝 **Notas em Markdown**, com a formatação aparecendo enquanto você escreve
- 🏷️ **Propriedades e tags** no topo da nota
- 🔗 **Links `[[ ]]`** entre notas e links inversos
- 🧩 **Canvas:** quadro infinito com textos, notas, imagens, setas e grupos
- 🗂️ **Abas, árvore de pastas** e paleta de comandos
- 🔍 **Busca** por nome e no texto
- 📴 **Funciona sem internet**, inclusive nos cofres na nuvem
- 🗑️ **Lixeira** em cada cofre
- 🌓 **Tema** claro e escuro

Sem tela de login: é um app para uma pessoa só. O servidor é protegido por usuário e senha, informados uma vez em cada aparelho.

Depois do MVP vêm grafo, nota do dia, modelos e tabelas a partir das propriedades. Veja o [roadmap](docs/visao-geral.md#roadmap).

## Como funciona

```mermaid
flowchart LR
    LOCAL["Cofre local<br/>pasta no aparelho"]
    PC["Cofre na nuvem<br/>pasta no Windows"] <-- "sincroniza" --> VPS[("CouchDB<br/>VPS Hostinger")]
    CEL["Cofre na nuvem<br/>pasta no Android"] <-- "sincroniza" --> VPS
```

As notas são arquivos `.md`, e os canvas usam o formato aberto [JSON Canvas](https://jsoncanvas.org/). Os arquivos continuam seus e abrem em outros editores.

## Stack

| Camada | Tecnologia |
|---|---|
| Front-end | React, TypeScript, Vite |
| App Windows | Electron |
| App Android | Capacitor |
| UI | Tailwind CSS, shadcn/ui |
| Editor Markdown | CodeMirror 6 |
| Canvas | React Flow |
| Índice e busca | SQLite, com FTS5 |
| Sincronização | PouchDB e Apache CouchDB |
| Servidor | VPS Hostinger KVM 1, com Docker e Caddy |

Os motivos de cada escolha estão em [docs/arquitetura.md](docs/arquitetura.md).

## Documentação

| Documento | Conteúdo |
|---|---|
| [Visão geral](docs/visao-geral.md) | Conceitos, funcionalidades, roadmap e custos |
| [Arquitetura](docs/arquitetura.md) | Stack, formato dos arquivos, sincronização, servidor e riscos |
| [Sitemap](docs/sitemap.md) | Telas, painéis, abas, canvas e atalhos |
| [Jornadas](docs/jornadas.md) | Fluxograma de cada jornada do usuário |

## Como rodar

O projeto ainda não tem código. A primeira etapa é a [fase 0](docs/arquitetura.md#riscos-e-testes-da-fase-0), com os testes técnicos.

## Créditos

A organização da interface e o conceito de cofres têm o Obsidian como referência. O mynotion é um projeto independente, sem ligação com o Obsidian. A sincronização usa o [obsidian-livesync](https://github.com/vrtmrz/obsidian-livesync) (MIT) como material de estudo, e o planejamento começou pelo [notion-clone](https://github.com/adityaphasu/notion-clone) (MIT).

## Licença

Domínio público, sob [The Unlicense](LICENSE).
