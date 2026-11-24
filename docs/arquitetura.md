# Arquitetura

> **Status:** decidida, ainda sem código. O mynotion é um app pessoal, para um único usuário, com apps para **Windows** e **Android** que sincronizam em tempo real por um servidor próprio numa **VPS da Hostinger**.

## Princípios

- **Um usuário só.** Não há tela de login, cadastro nem conta. Cada aparelho é configurado uma vez com o endereço do servidor e uma credencial.
- **Funciona sem internet.** Cada aparelho guarda uma cópia completa dos dados. O app lê e grava sempre na cópia local, e a sincronização acontece em segundo plano.
- **Tempo real quando há conexão.** O que muda num aparelho aparece no outro em segundos.
- **Servidor simples.** Um único serviço de banco na VPS, sem backend próprio para manter.

## Stack

| Camada | Tecnologia | Papel |
|---|---|---|
| Apps | Tauri 2 | Gera o app de Windows (WebView2) e o de Android (Android WebView) a partir do mesmo código |
| Front-end | React, TypeScript, Vite | Telas e lógica do app, sem servidor de páginas |
| UI | Tailwind CSS, shadcn/ui, lucide-react | Componentes visuais e ícones |
| Editor | BlockNote | Editor de blocos com menu `/` |
| Banco local | PouchDB (sobre IndexedDB) | Cópia completa dos dados em cada aparelho |
| Banco no servidor | Apache CouchDB | Ponto central de sincronização |
| Sincronização | Protocolo de replicação do CouchDB | `sync` contínuo e nos dois sentidos, com reconexão automática |
| Servidor | VPS Hostinger KVM 1, Docker | Roda o CouchDB e o proxy HTTPS |
| HTTPS | Caddy (ou Nginx) com Let's Encrypt | Certificado e proxy para o CouchDB |
| Busca | MiniSearch | Índice de busca em memória, montado a partir do banco local |
| Interações | dnd-kit, cmdk, zustand, sonner | Arrastar e soltar, busca `Ctrl+K`, estado de UI, avisos |

### Por que essas escolhas

- **VPS e não hospedagem compartilhada:** os planos de hospedagem e Cloud da Hostinger não aceitam conexões WebSocket de entrada e cortam requisições em 120 segundos. Só a VPS permite um servidor que fica conectado e avisa os aparelhos das mudanças.
- **CouchDB e não PocketBase ou Supabase:** os três existem como modelo pronto na VPS da Hostinger, mas só o CouchDB, junto com o PouchDB, sincroniza nos dois sentidos com o aparelho offline sem código extra. PocketBase e Supabase precisariam de um cache local e de uma fila de alterações feitos à mão, e o Supabase pede mais memória que a KVM 1 oferece.
- **Tauri e não Electron:** um único projeto gera os apps de Windows e Android, com instaladores pequenos.

## Visão de componentes

```mermaid
flowchart LR
    subgraph WIN["App Windows · Tauri + WebView2"]
        UI1["React + BlockNote"]
        DB1[("PouchDB<br/>IndexedDB")]
        UI1 <--> DB1
    end

    subgraph AND["App Android · Tauri + Android WebView"]
        UI2["React + BlockNote"]
        DB2[("PouchDB<br/>IndexedDB")]
        UI2 <--> DB2
    end

    subgraph VPS["VPS Hostinger KVM 1 · Docker"]
        PROXY["Caddy<br/>HTTPS na porta 443"]
        COUCH[("CouchDB<br/>banco mynotion")]
        PROXY --> COUCH
    end

    BKP["Backup semanal da Hostinger"]

    DB1 <-- "replicação contínua via HTTPS" --> PROXY
    DB2 <-- "replicação contínua via HTTPS" --> PROXY
    VPS -.-> BKP
```

## Sincronização

O app grava na cópia local, e o PouchDB envia e recebe as mudanças do CouchDB com `db.sync(remoto, { live: true, retry: true })`.

```mermaid
sequenceDiagram
    actor U as Você no PC
    participant W as App Windows
    participant LW as PouchDB do PC
    participant C as CouchDB na VPS
    participant LA as PouchDB do celular
    participant A as App Android

    U->>W: digita na página
    Note over W: espera 800 ms sem digitar
    W->>LW: grava a página
    LW-->>W: tela já mostra a versão nova
    LW->>C: envia a mudança
    C->>LA: feed de mudanças avisa o celular
    LA-->>A: tela atualiza a página

    Note over LA,C: celular sem internet
    A->>LA: edita outra página
    LA--xC: envio falha
    Note over LA: tenta de novo sozinho
    LA->>C: envia quando a conexão volta
    C->>LW: PC recebe a mudança
```

### Conflitos

Um conflito só acontece quando a mesma página é editada em dois aparelhos antes de um receber a mudança do outro (por exemplo, os dois sem internet). O CouchDB guarda as duas versões e escolhe uma como vencedora. O app trata assim:

1. Ao receber uma página com conflito, compara o campo `updatedAt` das versões.
2. Mantém a versão editada por último e apaga as outras revisões.
3. Antes de apagar, guarda o conteúdo da versão descartada como uma página na lixeira, com o título "Título (conflito de DD/MM HH:mm)". Assim nenhum texto se perde.

A fase 3 do roadmap troca esse modelo por Yjs, que junta as edições dentro do mesmo parágrafo em vez de escolher uma versão inteira.

## Modelo de dados

Tudo fica num único banco CouchDB chamado `mynotion`. Cada registro é um documento JSON com um campo `type`.

```mermaid
erDiagram
    PAGINA |o--o{ PAGINA : "é mãe de"
    PAGINA ||--o{ ANEXO : "tem"
    CONFIG_SYNC ||--|| APARELHO : "fica só no"
    PREF_APARELHO ||--|| APARELHO : "fica só no"

    PAGINA {
        string _id "page_ seguido de ULID"
        string _rev "revisão do CouchDB"
        string type "page"
        string title
        string parentId "opcional, vazio na raiz"
        string order "chave fracionária entre irmãos"
        json content "blocos do BlockNote"
        string plainText "texto puro para a busca"
        string icon "emoji, opcional"
        string coverAttachment "nome do anexo da capa"
        boolean isArchived
        boolean isFavorite
        number createdAt
        number updatedAt
        number lastOpenedAt
        string editorFont
        boolean fullWidth
        boolean smallText
        boolean showToc
    }

    ANEXO {
        string nome "cover ou file_ seguido de ULID"
        string content_type
        binary data "dentro de _attachments da página"
    }

    PREFERENCIAS {
        string _id "settings"
        string type "settings"
        string editorFont "fonte padrão"
        boolean focusMode
    }

    CONFIG_SYNC {
        string _id "_local/sync"
        string serverUrl
        string usuario
        boolean ativo
    }

    PREF_APARELHO {
        string _id "_local/device"
        string tema "claro, escuro ou sistema"
        string ultimaPagina
    }

    APARELHO {
        string nome "Windows ou Android"
    }
```

- **Documentos sincronizados:** páginas (com anexos) e `settings`.
- **Documentos `_local/`:** o CouchDB e o PouchDB nunca replicam documentos com esse prefixo. Ficam neles o que vale só para um aparelho, como o tema e o endereço do servidor.
- **Senha:** não fica no banco. Fica no armazenamento seguro do sistema (Windows Credential Manager e Android Keystore), através de um plugin do Tauri.
- **Ordem:** `order` usa chaves fracionárias (biblioteca `fractional-indexing`). Mover uma página muda só ela, e não todos os irmãos, o que evita conflitos.
- **Anexos:** imagens de capa e do editor ficam em `_attachments` da própria página e sincronizam junto. Imagens são reduzidas no aparelho antes de salvar, com limite de 5 MB por arquivo.

### Índices locais

Como todos os dados estão no aparelho, as consultas rodam localmente.

| Consulta | Como |
|---|---|
| Filhos de uma página | Índice `pouchdb-find` em `type`, `isArchived`, `parentId` |
| Lixeira | Índice em `type`, `isArchived` |
| Favoritos | Índice em `type`, `isFavorite` |
| Recentes | Índice em `type`, `lastOpenedAt` |
| Busca | MiniSearch sobre `title` e `plainText`, atualizado pelo feed de mudanças local |

## Servidor na Hostinger

| Item | Configuração |
|---|---|
| Plano | VPS KVM 1: 1 vCPU, 4 GB de RAM, 50 GB NVMe. US$ 6,49/mês no contrato de 24 meses, renovando a US$ 11,99/mês (preços de novembro de 2026) |
| Local | Data center mais próximo disponível; confirmar São Paulo no momento da compra |
| Instalação | Modelo de um clique do CouchDB no gerenciador de Docker, mais um contêiner Caddy |
| Domínio | Um subdomínio seu apontando para a VPS, por exemplo `sync.seudominio.com.br` |
| Portas abertas | Só 443 (HTTPS) e 22 (SSH). A 5984 do CouchDB fica fechada no firewall da Hostinger |
| CORS | Liberado só para as origens do app Tauri |
| Backup | Backup semanal automático da VPS, mais exportação manual pelo app |

### Segurança sem tela de login

O servidor fica na internet, então precisa de credencial mesmo com um único usuário:

- O CouchDB roda com `require_valid_user = true`: nenhuma requisição sem usuário e senha é aceita.
- O app usa um usuário próprio, `mynotion-app`, que é membro só do banco `mynotion` e não é administrador.
- O usuário administrador do CouchDB fica guardado só com você e não vai para os apps.
- Toda conexão passa por HTTPS.

## Regras de negócio

- **Arquivar:** marca a página e todas as subpáginas com `isArchived = true` numa única gravação em lote (`bulkDocs`).
- **Restaurar:** desarquiva a página e as subpáginas. Se a página-mãe ainda estiver na lixeira, a restaurada vai para a raiz.
- **Excluir definitivamente:** apaga a página, as subpáginas e os anexos delas. A exclusão sincroniza para os outros aparelhos.
- **Compactação:** o CouchDB é compactado periodicamente para não guardar revisões antigas de páginas e anexos.

## Problemas da referência que evitamos

| Problema no notion-clone | O que fazemos |
|---|---|
| Arquivar e restaurar recursivos sem `await` | Uma única gravação em lote com a página e as subpáginas |
| Excluir apaga só a página-mãe | Exclusão recursiva, com anexos |
| Salva o documento inteiro a cada tecla | Espera de 800 ms antes de gravar, e a gravação é local |
| Busca baixa todos os documentos do servidor | Índice de busca local, sem ir ao servidor |
| Reordenar regrava todos os irmãos | Chave fracionária: só a página movida muda |
| Depende de 3 serviços pagos | Um só servidor seu, na VPS |

## Estrutura de pastas planejada

```text
mynotion/
├── src/
│   ├── app/                 # rotas internas e layout
│   ├── components/          # editor, sidebar, capa, modais, ui (shadcn)
│   ├── db/                  # PouchDB, sincronização, conflitos, índices
│   ├── search/              # índice MiniSearch
│   ├── stores/              # estado de UI (zustand)
│   └── lib/                 # utilidades
├── src-tauri/               # projeto Tauri: Windows e Android
├── server/
│   ├── docker-compose.yml   # CouchDB e Caddy
│   ├── Caddyfile
│   └── couchdb/local.ini    # require_valid_user, CORS
└── docs/                    # esta documentação
```
