# Arquitetura

> **Status:** proposta em teste. Os riscos no Windows e na sincronização já foram testados num protótipo ([resultados](fase-0.md)). O Android ficou para depois do MVP, e os riscos dele ainda não foram testados. As partes sobre Android neste documento são um plano.

## Princípios

- **Os arquivos são a fonte da verdade.** Notas são `.md` e canvas são `.canvas`, numa pasta comum. Índices podem ser apagados e refeitos a partir deles.
- **O app não reescreve o que você não mudou.** Abrir uma nota não altera o arquivo.
- **Trabalho pesado não trava a tela.** Ler, indexar e sincronizar acontecem fora da interface.
- **Funciona sem internet.** O app sempre lê e grava na pasta do aparelho. A sincronização acontece depois.
- **A nuvem é opcional.** Um cofre local nunca fala com o servidor.
- **Um usuário só.** Não há tela de login.

## Stack

| Camada | Tecnologia | Papel |
|---|---|---|
| Front-end | React, TypeScript, Vite | Interface e lógica, compartilhadas pelos dois apps |
| App Windows | Electron | Empacota o front-end e dá acesso a arquivos, senhas e janelas |
| App Android, depois do MVP | Capacitor | Faz o mesmo papel no celular |
| UI | Tailwind CSS, shadcn/ui, lucide-react | Componentes e ícones |
| Editor | CodeMirror 6 | Edição de Markdown com formatação ao vivo |
| Canvas | React Flow (`@xyflow/react`) | Zoom, cartões, setas e seleção |
| Propriedades | `yaml` | Lê e grava o bloco YAML no topo da nota |
| Índice e busca | SQLite com FTS5 | Nomes, texto, links, tags e propriedades. `better-sqlite3` no Windows e `@capacitor-community/sqlite` no Android |
| Estado de UI | React, sem biblioteca | Abas, painéis e seleção |
| Sincronização | Motor próprio no aparelho, Apache CouchDB no servidor | Só nos cofres na nuvem |
| Servidor | VPS Hostinger KVM 1, Docker, Caddy | CouchDB com HTTPS |

### Por que essas escolhas

- **Electron e Capacitor e não Tauri:** é a mesma base do Obsidian, já provada num app de notas em arquivos. No Windows, tudo fica em TypeScript, sem Rust. O custo é um instalador maior, mais uso de memória e dois projetos para empacotar.
- **Desempenho:** o Tauri usaria menos memória e leria arquivos mais rápido. Mas, no Windows, os dois desenham a tela com o motor do Chromium, então digitar e mover o canvas tende a ser igual. Se a indexação ficar lenta, só essa parte pode ser escrita em Rust e usada dentro do Electron.
- **SQLite e não um índice em memória:** o índice fica em disco, então o app não precisa carregar o texto do cofre inteiro para abrir ou buscar.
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
        IDX[("Índice SQLite<br/>busca, links e tags")]
        SYNC["Sincronizador<br/>só cofre na nuvem"]
        STATE[("Estado em SQLite<br/>última versão sincronizada")]
        UI <--> CORE
        CORE <--> FILES
        FILES --> IDX
        IDX --> UI
        FILES <--> SYNC
        SYNC <--> STATE
    end

    subgraph VPS["VPS Hostinger · Docker"]
        CADDY["Caddy<br/>HTTPS"]
        COUCH[("CouchDB<br/>um banco por cofre")]
        CADDY <--> COUCH
    end

    SYNC <-- "envia e recebe mudanças" --> CADDY
```

### Camada de plataforma

O front-end não chama Electron nem Capacitor diretamente. Ele usa uma interface única, com uma implementação para cada app:

| Serviço | Windows (Electron) | Android (Capacitor) |
|---|---|---|
| Arquivos | Módulo `fs` do Node, no processo principal | Plugin nativo, talvez próprio, em Kotlin |
| Observar a pasta | `fs.watch` do Node, na pasta inteira | Conferência ao abrir e ao voltar para a frente |
| SQLite | `better-sqlite3`, em processo separado | `@capacitor-community/sqlite` |
| Senhas | `safeStorage`, protegido pela conta do Windows | Keystore |

No Electron, a interface roda isolada: `contextIsolation` e `sandbox` ligados, `nodeIntegration` desligado e só as funções necessárias expostas pelo `preload`. O HTML dentro das notas é limpo antes de aparecer, para uma nota copiada da internet não executar código.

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

Cada cofre tem um banco SQLite no aparelho, fora da pasta do cofre. Ele não sincroniza e pode ser apagado: o app refaz tudo a partir dos arquivos.

| Índice | Usado em |
|---|---|
| Nomes e caminhos | Árvore, busca rápida e sugestões de `[[ ]]` |
| Texto | Busca no cofre |
| Links e links inversos | Navegação, renomear e, na fase 3, grafo |
| Tags e propriedades | Busca e, na fase 3, tabelas |

### Cofres grandes

- **Primeira abertura:** o app lê o cofre inteiro em segundo plano e mostra o progresso. A árvore e o editor já podem ser usados, e a busca avisa que está incompleta.
- **Aberturas seguintes:** compara tamanho e data dos arquivos e lê só o que mudou.
- **Busca:** o FTS5 ignora acentos e maiúsculas e encontra pelo começo da palavra.
- **Tela:** a árvore, os resultados, as notas longas e o canvas desenham só o que está visível.
- **Anexos:** entram no índice pelo nome. O texto dentro de PDFs não é indexado no MVP.

Metas no Windows com um cofre de 10 mil notas, todas atingidas na [fase 0](fase-0.md):

| Ação | Meta |
|---|---|
| Abrir um cofre já indexado | Até 2 segundos |
| Buscar no texto | Até 200 ms |
| Digitar numa nota de 5 MB | Sem atraso perceptível |
| Mover um canvas de 500 cartões | Sem travar |

**Mudanças feitas fora do app:** no Windows, o app observa a pasta e atualiza a tela. No Android, ele confere os arquivos ao abrir e ao voltar para a frente.

## Sincronização

Vale só para cofres na nuvem. Cada cofre usa um banco próprio no CouchDB, com nome `vault_` seguido do identificador.

### O que fica no banco

```mermaid
erDiagram
    COFRE ||--o{ ARQUIVO : "contém"
    ARQUIVO ||--o| ANEXO : "guarda binário ou texto grande em"

    COFRE {
        string _id "vault"
        string name
        string instance "identifica o banco"
        number schemaVersion
    }

    ARQUIVO {
        string _id "file_ seguido de UUID"
        string _rev "revisão do CouchDB"
        string path "caminho dentro do cofre"
        string kind "text, canvas ou binary"
        string content "texto de até 1 MB"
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
- Um cofre na nuvem ocupa mais espaço no aparelho, porque a última versão sincronizada das notas e dos canvas também é guardada. Imagens e outros binários não são duplicados.
- Se o banco do servidor for recriado, o `instance` muda. O aparelho compara tudo de novo, sem apagar nada.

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

### Por que não o PouchDB

O plano inicial usava o PouchDB no aparelho. O teste da fase 0 mostrou que ele não é necessário:

- a pasta já guarda os arquivos e o SQLite já faz parte do app, então o PouchDB seria uma terceira cópia de tudo;
- a última versão dele é de 2024 e traz módulos nativos e 12 alertas de segurança moderados em dependências;
- o CouchDB já recusa um envio feito sobre uma versão antiga. Com um só servidor, isso basta para detectar conflitos.

O motor fala com o CouchDB por HTTP, com `fetch`. O cliente e a junção de versões não dependem do Electron e devem servir no Android.

### Proteções

- Se mais da metade dos arquivos (e mais de 20) sumir da pasta, nada é apagado no servidor sem confirmação.
- Se a pasta do cofre não for encontrada ou não puder ser lida, a sincronização para.
- O que foi apagado em outro aparelho vai para a lixeira.
- Um caminho recebido do servidor nunca é gravado fora do cofre nem em pastas com ponto.

### Conflitos

Acontecem quando o mesmo arquivo muda em dois aparelhos antes de sincronizar.

| Caso | Solução |
|---|---|
| Nota alterada em trechos diferentes | Junta as duas a partir da última versão em comum |
| Nota alterada no mesmo trecho | Mantém a mais recente e salva a outra como `Nome (conflito AAAA-MM-DD HHmm).md` ao lado |
| Canvas | Junta por cartão, seta e campo. Se o mesmo texto mudou nos dois, vale o canvas mais recente e o outro é salvo como cópia. Se só a posição ou o tamanho divergem, vale o mais recente |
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
| Origens permitidas (CORS) | Só as dos apps de Windows e Android |
| Endereço | Um subdomínio seu, por exemplo `sync.seudominio.com.br` |
| Portas | 443 para o app, 80 para o certificado e 22 para administração. A 5984 do CouchDB fica fechada |
| Backup | Backup semanal da VPS. Cada aparelho também tem o cofre completo |

Sincronização não substitui backup: uma exclusão também sincroniza. A lixeira cobre o engano mais comum.

### Segurança sem tela de login

- O CouchDB exige usuário e senha em toda requisição (`require_valid_user = true`).
- O app usa o usuário `mynotion-app`, que só acessa os bancos dos cofres e não é administrador.
- Só um administrador do CouchDB pode criar ou apagar bancos. Por isso, o app pede a senha de administrador ao criar ou excluir um cofre na nuvem, usa uma vez e não guarda.
- A senha do `mynotion-app` fica criptografada com a proteção do sistema: `safeStorage` do Electron no Windows e Keystore no Android.
- A conexão usa sempre HTTPS. No MVP, o conteúdo não é criptografado dentro do servidor, então quem administra a VPS consegue ler as notas. A criptografia do cofre está na fase 4.

## Regras de negócio

- **Salvar:** 800 ms depois da última tecla, e na hora ao trocar de aba, trocar de cofre ou sair. A gravação usa um arquivo temporário e depois troca, para não corromper a nota.
- **Arquivo mudou fora do app:** sem edição pendente, a tela atualiza. Com edição pendente, valem as regras de conflito.
- **Renomear ou mover:** atualiza os links `[[ ]]` e os cartões de canvas que apontam para o arquivo.
- **Nomes repetidos:** `[[Nota]]` leva à nota mais perto da raiz do cofre e, se empatar, à primeira em ordem alfabética. Ao atualizar um link, o app usa o caminho completo quando o nome sozinho levaria a outra nota.
- **Excluir:** move para `.mynotion/trash/<id>/`, com o caminho de origem e a data em `<id>.json`. Restaurar nunca passa por cima de outro arquivo. Links para a nota ficam sem destino, mas não são apagados.
- **Nomes inválidos:** o app bloqueia caracteres e nomes que o Windows não aceita, também no Android, para o cofre funcionar nos dois.

## Riscos e testes da fase 0

Os testes de editor, indexação, nota grande, canvas e sincronização já passaram no Windows. Os de Android só serão feitos quando o app para celular entrar no plano. Veja os [resultados](fase-0.md).

| Risco | Teste | Alternativa |
|---|---|---|
| O Android restringe o acesso de apps a pastas | Abrir, listar e gravar um cofre de 1.000 notas em pasta escolhida pelo usuário | Pedir a permissão de acesso a todos os arquivos, possível porque o app é instalado fora da loja, ou guardar os cofres na pasta do próprio app, com importar e exportar |
| Formatação ao vivo no CodeMirror dá trabalho | Protótipo com títulos, listas, links, imagens e tabela | Modo de edição e modo de leitura separados |
| Teclado e seleção no Android | Escrever e colar textos longos no WebView | Ajustar o editor para toque ou simplificar a formatação ao vivo |
| Sincronizador perder ou repetir mudanças | Editar, renomear e apagar nos dois lados, com e sem internet | Usar as soluções do obsidian-livesync como base |
| Indexação lenta em cofre grande | Indexar 10 mil notas no Windows e medir a primeira abertura, as seguintes e a busca | Escrever a indexação em Rust, dentro do Electron |
| SQLite do Android sem FTS5 ou lento | Criar o índice e buscar num cofre de 1.000 notas, depois de 10 mil | Outro plugin de SQLite ou um próprio |
| Nota muito grande trava o editor | Abrir e editar uma nota de 5 MB | Desligar a formatação ao vivo acima de um tamanho |
| Canvas lento com muitas notas | Abrir um canvas com 500 cartões | Mostrar só o título dos cartões distantes |

## Estrutura de pastas

```text
mynotion/
├── src/
│   ├── app/                 # layout, painéis e abas
│   ├── vault/               # regras do cofre: nomes, links, propriedades e texto
│   ├── editor/              # CodeMirror, propriedades e menu /
│   ├── canvas/              # React Flow e JSON Canvas
│   ├── timeline/            # a estrada e os arquivos .timeline
│   ├── base/                # a tabela, os filtros e os arquivos .base
│   ├── image/               # a imagem aberta numa aba
│   ├── platform/            # interface comum para Electron e Capacitor
│   ├── sync/                # cliente do CouchDB e junção de versões
│   ├── ui/                  # componentes compartilhados: botões, menus, barras, avisos, diálogos, cartão de página e ícones
│   └── theme.css            # cores, cantos, sombras e fontes
├── electron/                # app Windows: processo principal, índice, sincronização, preload e instalador
├── android/                 # app Android: projeto do Capacitor e plugins em Kotlin
├── server/                  # docker-compose, Caddyfile e CouchDB
└── docs/                    # esta documentação
```

`android/` e `server/` ainda não existem.

**Interface:** cada área tem a própria folha de estilo, ao lado do código.

- O que aparece em mais de uma área fica em `src/ui`. Mudar lá muda em todo o app.
- `src/ui` não usa nada de `app`, `canvas`, `timeline` ou `base`, e só `main.tsx` usa `app`.
- Dentro do texto, o CodeMirror trabalha sem o React. `ui/dom.ts` cria os botões, e `ui/open-menu.tsx` abre o mesmo menu do app.
- Cores, cantos (`--radius-*`), sombras (`--shadow-*`) e fontes vêm de `theme.css`.
