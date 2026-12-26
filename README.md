# mynotion

Um app pessoal de notas para **Windows** que funciona como o Obsidian: notas em arquivos Markdown, dentro de cofres **locais ou na nuvem**, com links entre notas e **canvas**.

> **Status:** [fase 1](docs/fase-1.md) concluída. O app funciona no Windows com cofres locais: organiza arquivos, edita notas, busca, monta canvas, timelines e bases. A nuvem entra na fase 2.

## Funcionalidades planejadas (MVP)

- 🗄️ **Cofres:** pastas comuns, só no aparelho ou sincronizadas pelo seu próprio servidor
- 📝 **Notas em Markdown**, com a formatação aparecendo enquanto você escreve
- 🏷️ **Propriedades e tags** no topo da nota
- 🔗 **Links `[[ ]]`** entre notas e links inversos
- 🧩 **Canvas:** quadro infinito com textos, notas, post-its, imagens, setas e grupos
- 🕰️ **Timeline:** páginas em ordem de data, numa pista em perspectiva
- 📊 **Bases:** páginas numa tabela, com as propriedades nas colunas
- 🗂️ **Abas, árvore de pastas** e paleta de comandos
- 🔍 **Busca** por nome e no texto
- 📴 **Funciona sem internet**, inclusive nos cofres na nuvem
- 🗑️ **Lixeira** em cada cofre
- 🌓 **Tema** claro e escuro

Sem tela de login: é um app para uma pessoa só. O servidor é protegido por usuário e senha, informados uma vez em cada aparelho.

O app para **Android** fica para depois do MVP. Também vêm depois grafo, nota do dia e modelos. Veja o [roadmap](docs/visao-geral.md#roadmap).

## Como funciona

```mermaid
flowchart LR
    LOCAL["Cofre local<br/>pasta no aparelho"]
    PC["Cofre na nuvem<br/>pasta no Windows"] <-- "sincroniza" --> VPS[("CouchDB<br/>VPS Hostinger")]
    CEL["Cofre na nuvem<br/>pasta em outro PC"] <-- "sincroniza" --> VPS
```

As notas são arquivos `.md`, e os canvas usam o formato aberto [JSON Canvas](https://jsoncanvas.org/). Os arquivos continuam seus e abrem em outros editores.

## Stack

| Camada | Tecnologia |
|---|---|
| Front-end | React, TypeScript, Vite |
| App Windows | Electron |
| App Android (depois do MVP) | Capacitor |
| UI | Tailwind CSS, shadcn/ui |
| Editor Markdown | CodeMirror 6 |
| Canvas | React Flow |
| Índice e busca | SQLite, com FTS5 |
| Sincronização | Apache CouchDB |
| Servidor | VPS Hostinger KVM 1, com Docker e Caddy |

Os motivos de cada escolha estão em [docs/arquitetura.md](docs/arquitetura.md).

## Documentação

| Documento | Conteúdo |
|---|---|
| [Visão geral](docs/visao-geral.md) | Conceitos, funcionalidades, roadmap e custos |
| [Arquitetura](docs/arquitetura.md) | Stack, formato dos arquivos, sincronização, servidor e riscos |
| [Fase 0](docs/fase-0.md) | Resultados dos testes técnicos |
| [Fase 1](docs/fase-1.md) | Andamento do cofre local no Windows |
| [Releases](docs/releases.md) | Como publicar uma versão e o modelo da descrição |
| [Sitemap](docs/sitemap.md) | Telas, painéis, abas, canvas e atalhos |
| [Jornadas](docs/jornadas.md) | Fluxograma de cada jornada do usuário |

## Como rodar

É preciso ter o Node.js 22 ou mais novo.

```bash
npm install
npm run dev
```

O app pede a pasta de um cofre. O app é novo: tenha um backup das suas notas.

| Comando | O que faz |
|---|---|
| `npm run instalador` | Cria o [instalador do Windows](docs/fase-1.md#instalador) em `dist/` |
| `node scripts/testar-atualizacao.mjs` | Testa a [atualização automática](docs/fase-1.md#atualização) numa cópia separada |
| `npm test` | Compila e testa o app num cofre temporário |
| `npm run gerar-cofre` | Cria um cofre fictício de 10 mil notas em `.tmp/cofre-teste` |
| `npm run medir` | Compila e mede o app com esse cofre |
| `npm run test:sync` | Testa a sincronização entre aparelhos simulados ([preparar o CouchDB](docs/fase-0.md#preparar-o-couchdb-de-teste)) |
| `npm run medir:sync` | Mede a sincronização com o cofre fictício |
| `npm run typecheck` | Confere os tipos |

## Créditos

A organização da interface e o conceito de cofres têm o Obsidian como referência. O mynotion é um projeto independente, sem ligação com o Obsidian. A sincronização usa o [obsidian-livesync](https://github.com/vrtmrz/obsidian-livesync) (MIT) como material de estudo, e o planejamento começou pelo [notion-clone](https://github.com/adityaphasu/notion-clone) (MIT).

## Licença

Domínio público, sob [The Unlicense](LICENSE).
