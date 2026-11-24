# mynotion

Um espaço de trabalho pessoal no estilo Notion, com apps para **Windows** e **Android** que funcionam sem internet e sincronizam em tempo real por um servidor próprio numa VPS da Hostinger.

> **Status:** em planejamento. A documentação do produto está pronta; o código ainda não começou.

## Funcionalidades planejadas (MVP)

- 💻📱 App para Windows e app para Android, do mesmo código
- 📴 Funciona sem internet, com os dados guardados no aparelho
- 🔄 Sincronização em tempo real entre os aparelhos quando há conexão
- 📝 Editor de blocos com menu `/`: títulos, listas, checklists, tabelas, código, imagens e arquivos
- 📂 Páginas e subpáginas sem limite de profundidade
- 🖐️ Arrastar e soltar para reordenar páginas
- ⭐ Favoritos e páginas recentes
- 🔍 Busca no título e no texto, feita no próprio aparelho
- 🎨 Ícone e imagem de capa por página, sumário automático
- 🗑️ Lixeira com restauração e exclusão definitiva, incluindo subpáginas
- 🌓 Tema claro e escuro
- 💾 Salvamento automático e exportação de backup

Sem tela de login: é um app para uma pessoa só. Cada aparelho é configurado uma vez com o endereço do servidor e uma credencial.

Depois do MVP vêm databases (tabelas e kanban), edição sem conflitos com Yjs e publicação de páginas na web. Veja o [roadmap](docs/visao-geral.md#roadmap).

## Stack

| Camada | Tecnologia |
|---|---|
| Apps Windows e Android | Tauri 2 |
| Front-end | React, TypeScript, Vite |
| UI | Tailwind CSS, shadcn/ui |
| Editor | BlockNote |
| Banco no aparelho | PouchDB |
| Banco no servidor e sincronização | Apache CouchDB |
| Servidor | VPS Hostinger KVM 1, com Docker e Caddy (HTTPS) |

Os motivos, o modelo de dados e a configuração do servidor estão em [docs/arquitetura.md](docs/arquitetura.md).

## Como funciona

```mermaid
flowchart LR
    WIN["App Windows<br/>PouchDB local"] <-- "sincroniza via HTTPS" --> VPS[("CouchDB<br/>VPS Hostinger")]
    AND["App Android<br/>PouchDB local"] <-- "sincroniza via HTTPS" --> VPS
```

Cada app lê e grava no seu banco local. O PouchDB envia e recebe as mudanças do CouchDB sempre que há conexão.

## Documentação

| Documento | Conteúdo |
|---|---|
| [Visão geral](docs/visao-geral.md) | Objetivo, funcionalidades, roadmap e custos |
| [Arquitetura](docs/arquitetura.md) | Stack, sincronização, conflitos, modelo de dados, servidor e segurança |
| [Sitemap](docs/sitemap.md) | Telas, sidebar, modais e configurações |
| [Jornadas](docs/jornadas.md) | Fluxograma de cada jornada do usuário |

Os diagramas usam [Mermaid](https://mermaid.js.org/) e aparecem desenhados direto no GitHub.

## Como rodar

O projeto ainda não tem código. Quando tiver, os passos serão:

**Servidor (uma vez)**
1. Contratar a VPS KVM 1 na Hostinger e instalar o CouchDB pelo modelo de um clique
2. Subir o Caddy com `server/docker-compose.yml` e apontar um subdomínio para a VPS
3. Criar o banco `mynotion` e o usuário `mynotion-app`

**Apps**
1. Instalar as dependências com `npm install`
2. Rodar no Windows com `npm run tauri dev`
3. Rodar no Android com `npm run tauri android dev`
4. Na primeira abertura, informar o endereço do servidor, o usuário e a senha

## Créditos

O planejamento partiu do estudo do [adityaphasu/notion-clone](https://github.com/adityaphasu/notion-clone) (licença MIT). Este repositório não copia o código dele.

## Licença

Domínio público, sob [The Unlicense](LICENSE).
