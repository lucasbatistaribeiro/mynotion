# Arquitetura

> **Status:** proposta para o escopo de cofres e canvas, ainda sem código. Os pontos de maior risco serão testados na [fase 0](#riscos-e-testes-da-fase-0).

## Princípios

- **Os arquivos são a fonte da verdade.** Notas são `.md` e canvas são `.canvas`, numa pasta comum. Índices podem ser apagados e refeitos a partir deles.
- **O app não reescreve o que você não mudou.** Abrir uma nota não altera o arquivo.
- **Funciona sem internet.** O app sempre lê e grava na pasta do aparelho. A sincronização acontece depois.
- **A nuvem é opcional.** Um cofre local nunca fala com o servidor.
- **Um usuário só.** Não há tela de login.

## Stack

| Camada | Tecnologia | Papel |
|---|---|---|
| Apps | Tauri 2 | App de Windows e de Android a partir do mesmo código |
| Front-end | React, TypeScript, Vite | Interface e lógica |
| UI | Tailwind CSS, shadcn/ui, lucide-react | Componentes e ícones |
| Editor | CodeMirror 6 | Edição de Markdown com formatação ao vivo |
| Canvas | React Flow (`@xyflow/react`) | Zoom, cartões, setas e seleção |
| Propriedades | `yaml` | Lê e grava o bloco YAML no topo da nota |
| Busca | MiniSearch | Índice de texto do cofre |
| Estado de UI | zustand | Abas, painéis e seleção |
| Sincronização | PouchDB no aparelho, Apache CouchDB no servidor | Só nos cofres na nuvem |
| Servidor | VPS Hostinger KVM 1, Docker, Caddy | CouchDB com HTTPS |

### Por que essas escolhas

- **CodeMirror 6 e não BlockNote ou Milkdown:** o CodeMirror edita o próprio texto Markdown, então o arquivo só muda onde você digitou. Editores de blocos convertem a nota para um formato interno e de volta. Nessa conversão, podem perder ou reformatar partes que não conhecem, o que seria ruim para um cofre também usado em outro editor.
- **JSON Canvas:** é um formato aberto (MIT), simples e já usado pelo Obsidian.
- **CouchDB numa VPS:** sincroniza nos dois sentidos e aceita aparelhos que ficam sem internet. A hospedagem compartilhada da Hostinger não aceita conexões WebSocket de entrada e corta requisições em 120 segundos; a VPS não tem essas limitações.

## Visão de componentes

```mermaid
flowchart LR
    subgraph DEV["App no Windows ou no Android"]
        UI["Interface<br/>abas, editor e canvas"]
        CORE["Serviço de cofre<br/>ler, gravar, mover"]
        FILES[("Pasta do cofre<br/>.md, .canvas e anexos")]
        IDX["Índices<br/>busca, links e tags"]
        SYNC["Sincronizador<br/>só cofre na nuvem"]
        POUCH[("PouchDB")]
        UI <--> CORE
        CORE <--> FILES
        FILES --> IDX
        IDX --> UI
        FILES <--> SYNC
        SYNC <--> POUCH
    end

    subgraph VPS["VPS Hostinger · Docker"]
        CADDY["Caddy<br/>HTTPS"]
        COUCH[("CouchDB<br/>um banco por cofre")]
        CADDY <--> COUCH
    end

    POUCH <-- "replicação contínua" --> CADDY
```

## Estrutura de um cofre

```text
Design/
├── 00 Inbox/
│   └── Ideias.canvas
├── 01 Biografias/
│   └── Michael Thonet.md
├── Anexos/
│   └── cadeira-14.jpg
├── Início.md
└── .mynotion/
    ├── vault.json          # identificador e nome do cofre
    ├── settings.json       # pasta de anexos, fonte e outras preferências
    └── trash/              # lixeira do cofre
```

- O app ignora outras pastas que começam com ponto, como `.obsidian` e `.git`: não mostra, não altera e não sincroniza.
- Abas abertas, tamanho dos painéis, tema e dados de conexão são de cada aparelho e ficam fora do cofre.

### Nota

```markdown
---
tipo: biografia
nome: Michael Thonet
nascimento: 1796-07-02
morte: 1871-03-03
movimentos:
  - Biedermeier
  - Industrialização do mobiliário
tags:
  - biografia
  - mobiliario
---

Criador da [[Cadeira nº 14]].
```

As datas são gravadas no formato `AAAA-MM-DD` e mostradas como `DD/MM/AAAA`. Mudar uma propriedade preserva a ordem e os comentários das outras.

### Canvas

```json
{
  "nodes": [
    { "id": "a1", "type": "text", "text": "# teste", "x": 0, "y": 0, "width": 260, "height": 60 },
    { "id": "b2", "type": "file", "file": "01 Biografias/Michael Thonet.md", "x": 0, "y": 160, "width": 420, "height": 420 }
  ],
  "edges": [
    { "id": "e1", "fromNode": "a1", "fromSide": "bottom", "toNode": "b2", "toSide": "top", "label": "exemplo" }
  ]
}
```

| Tipo no arquivo | Uso no app |
|---|---|
| `text` | Cartão de texto em Markdown |
| `file` | Nota, imagem ou outro arquivo do cofre |
| `link` | Página da web. No MVP, mostra só o endereço |
| `group` | Grupo de cartões |

Campos que o app não conhece são mantidos ao salvar.

## Índices

Ao abrir o cofre, o app lê os arquivos e monta:

| Índice | Usado em |
|---|---|
| Nomes e caminhos | Árvore, busca rápida e sugestões de `[[ ]]` |
| Texto | Busca no cofre |
| Links e links inversos | Navegação, renomear e, na fase 3, grafo |
| Tags e propriedades | Busca e, na fase 3, tabelas |

Os índices ficam guardados no aparelho para abrir mais rápido e são refeitos quando algo não confere.

**Mudanças feitas fora do app:** no Windows, o app observa a pasta e atualiza a tela. No Android, ele confere os arquivos ao abrir e ao voltar para a frente.

## Sincronização

Vale só para cofres na nuvem. Cada cofre usa um banco próprio no CouchDB, com nome `vault_` seguido do identificador.

### O que fica no banco

```mermaid
erDiagram
    COFRE ||--o{ ARQUIVO : "contém"
    ARQUIVO ||--o| ANEXO : "guarda o binário em"

    COFRE {
        string _id "vault"
        string name
        number schemaVersion
    }

    ARQUIVO {
        string _id "file_ seguido de ULID"
        string _rev "revisão do CouchDB"
        string path "caminho dentro do cofre"
        string kind "text, canvas ou binary"
        string content "vazio em arquivo binário"
        string hash
        number mtime
    }

    ANEXO {
        string content_type
        binary data
    }
```

- O identificador do arquivo não depende do caminho. Assim, renomear ou mover pelo app não vira "apagar e criar de novo".
- A ligação entre caminho e identificador, junto com a última versão sincronizada de cada arquivo de texto, fica no aparelho.
- Notas, canvas, anexos, lixeira e `settings.json` sincronizam. Pastas vazias não.
- Limite proposto: 20 MB por arquivo. Acima disso, o arquivo fica só no aparelho e o app avisa.
- Um cofre na nuvem ocupa mais espaço no aparelho, porque existe na pasta e no PouchDB.

### Fluxo

```mermaid
sequenceDiagram
    actor U as Você
    participant F as Pasta no PC
    participant S as Sincronizador do PC
    participant C as CouchDB na VPS
    participant A as Sincronizador do celular
    participant G as Pasta no celular

    U->>F: edita e o app salva o arquivo
    F->>S: aviso de mudança
    S->>S: compara o hash
    S->>C: envia a nova versão
    C->>A: feed de mudanças
    A->>G: grava o arquivo
    Note over S,C: sem internet, o envio espera e é refeito depois
```

O hash evita um ciclo: quando o sincronizador grava um arquivo recebido, a mudança na pasta não é enviada de volta.

### Conflitos

Acontecem quando o mesmo arquivo muda em dois aparelhos antes de sincronizar.

| Caso | Solução |
|---|---|
| Nota alterada em trechos diferentes | Junta as duas a partir da última versão em comum |
| Nota alterada no mesmo trecho | Mantém a mais recente e salva a outra como `Nome (conflito AAAA-MM-DD HHmm).md` ao lado |
| Canvas | Junta por cartão e seta. Se o mesmo item mudou nos dois, vale o canvas mais recente |
| Imagem ou outro binário | Mantém a mais recente e salva a outra como cópia |
| Dois arquivos novos com o mesmo caminho | Mantém os dois e renomeia um deles |
| Apagado num aparelho e editado no outro | O arquivo editado volta |

### Desconectar e excluir

- **Desconectar** transforma o cofre em local naquele aparelho. Os arquivos continuam lá e no servidor.
- **Excluir da nuvem** apaga o banco no servidor. Os arquivos continuam nos aparelhos. Pede confirmação e a senha de administrador.

## Servidor na Hostinger

| Item | Configuração |
|---|---|
| Plano | VPS KVM 1: 1 vCPU, 4 GB de RAM e 50 GB NVMe |
| Local | Confirmar São Paulo no momento da compra |
| Contêineres | CouchDB e Caddy, por `docker-compose` |
| Endereço | Um subdomínio seu, por exemplo `sync.seudominio.com.br` |
| Portas | 443 para o app, 80 para o certificado e 22 para administração. A 5984 do CouchDB fica fechada |
| Backup | Backup semanal da VPS. Cada aparelho também tem o cofre completo |

Sincronização não substitui backup: uma exclusão também sincroniza. A lixeira cobre o engano mais comum.

### Segurança sem tela de login

- O CouchDB exige usuário e senha em toda requisição (`require_valid_user = true`).
- O app usa o usuário `mynotion-app`, que só acessa os bancos dos cofres e não é administrador.
- Só um administrador do CouchDB pode criar ou apagar bancos. Por isso, o app pede a senha de administrador ao criar ou excluir um cofre na nuvem, usa uma vez e não guarda.
- A senha do `mynotion-app` fica protegida pelo sistema: Gerenciador de Credenciais no Windows e Keystore no Android.
- A conexão usa sempre HTTPS. No MVP, o conteúdo não é criptografado dentro do servidor, então quem administra a VPS consegue ler as notas. A criptografia do cofre está na fase 4.

## Regras de negócio

- **Salvar:** 800 ms depois da última tecla, e na hora ao trocar de aba, trocar de cofre ou sair. A gravação usa um arquivo temporário e depois troca, para não corromper a nota.
- **Arquivo mudou fora do app:** sem edição pendente, a tela atualiza. Com edição pendente, valem as regras de conflito.
- **Renomear ou mover:** atualiza os links `[[ ]]` e os cartões de canvas que apontam para o arquivo.
- **Nomes repetidos:** o link usa só o nome quando ele é único e o caminho completo quando não é.
- **Excluir:** move para `.mynotion/trash/` e guarda o caminho de origem. Links para a nota ficam sem destino, mas não são apagados.
- **Nomes inválidos:** o app bloqueia caracteres e nomes que o Windows não aceita, também no Android, para o cofre funcionar nos dois.

## Riscos e testes da fase 0

| Risco | Teste | Alternativa |
|---|---|---|
| O Android restringe o acesso de apps a pastas | Abrir, listar e gravar um cofre de 1.000 notas em pasta escolhida pelo usuário | Guardar os cofres na pasta do próprio app, com importar e exportar |
| Formatação ao vivo no CodeMirror dá trabalho | Protótipo com títulos, listas, links, imagens e tabela | Modo de edição e modo de leitura separados |
| Teclado e seleção no Android | Escrever e colar textos longos no WebView | Ajustar o editor para toque ou simplificar a formatação ao vivo |
| Sincronizador perder ou repetir mudanças | Editar, renomear e apagar nos dois lados, com e sem internet | Usar as soluções do obsidian-livesync como base |
| Canvas lento com muitas notas | Abrir um canvas com 200 cartões | Mostrar só o título dos cartões distantes |

## Estrutura de pastas planejada

```text
mynotion/
├── src/
│   ├── app/                 # layout, painéis e abas
│   ├── vault/               # abrir, ler, gravar, mover e lixeira
│   ├── editor/              # CodeMirror, propriedades e menu /
│   ├── canvas/              # React Flow e JSON Canvas
│   ├── index/               # busca, links e tags
│   ├── sync/                # PouchDB, conflitos e status
│   └── ui/                  # componentes compartilhados
├── src-tauri/               # Windows, Android, arquivos e credenciais
├── server/                  # docker-compose, Caddyfile e CouchDB
└── docs/                    # esta documentação
```
