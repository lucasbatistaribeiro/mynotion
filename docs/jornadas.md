# Jornadas do usuário

Cada jornada tem um fluxograma e as regras que valem para ela. As jornadas são iguais no Windows e no Android, salvo quando indicado.

Toda gravação vai primeiro para o banco local do aparelho (PouchDB). A sincronização com o servidor acontece depois, em segundo plano, e está descrita na jornada 2.

1. [Configurar um aparelho](#1-configurar-um-aparelho)
2. [Sincronização](#2-sincronização)
3. [Criar página](#3-criar-página)
4. [Editar página](#4-editar-página)
5. [Organizar páginas](#5-organizar-páginas)
6. [Buscar e navegar](#6-buscar-e-navegar)
7. [Lixeira](#7-lixeira)
8. [Capa, ícone e arquivos](#8-capa-ícone-e-arquivos)
9. [Configurações e backup](#9-configurações-e-backup)

---

## 1. Configurar um aparelho

```mermaid
flowchart TD
    A(["Instala e abre o app"]) --> B{"Já foi configurado neste aparelho?"}
    B -- "Sim" --> HOME["Abre a última página ou o início"]
    B -- "Não" --> C["Tela /setup"]
    C --> D{"Configurar agora?"}
    D -- "Configurar depois" --> E["Usa só o banco local"]
    E --> F["Status: não configurado"]
    F --> HOME
    D -- "Sim" --> G["Informa endereço, usuário e senha"]
    G --> H["Testar conexão"]
    H --> I{"Resultado"}
    I -- "Servidor não encontrado" --> J["Mostra o erro e pede para conferir o endereço"]
    J --> G
    I -- "Usuário ou senha errados" --> K["Mostra o erro"]
    K --> G
    I -- "Conectou" --> L["Salva endereço e usuário em _local/sync"]
    L --> M["Salva a senha no cofre do sistema"]
    M --> N{"Servidor já tem páginas?"}
    N -- "Sim" --> O["Primeira sincronização com barra de progresso"]
    N -- "Não" --> P["Envia as páginas locais, se houver"]
    O --> Q["Inicia a sincronização contínua"]
    P --> Q
    Q --> HOME
```

- Não há tela de login. A senha é pedida só na configuração e fica no cofre do sistema (Windows Credential Manager ou Android Keystore).
- Quem escolhe "Configurar depois" usa o app normalmente. As páginas criadas sobem para o servidor quando ele for configurado.
- Se a senha for trocada no servidor, o app mostra "erro de autenticação" e leva para a seção Servidor das configurações.

## 2. Sincronização

```mermaid
flowchart TD
    A(["App aberto e servidor configurado"]) --> B["Mostra as páginas do banco local na hora"]
    B --> C["Inicia sync contínuo com o CouchDB"]
    C --> D{"Situação"}

    D -- "Conectado e sem pendências" --> E["Status: sincronizado"]
    D -- "Enviando ou recebendo" --> F["Status: sincronizando"]
    F --> E
    D -- "Sem internet" --> G["Status: sem internet"]
    G --> H["Continua gravando no banco local"]
    H --> I["Tenta de novo com espera crescente"]
    I --> D
    D -- "Usuário ou senha recusados" --> J["Status: erro de autenticação"]
    J --> K["Pausa as tentativas e mostra aviso"]
    K --> L["Configurações, seção Servidor"]

    E --> M{"Chegou mudança de outro aparelho?"}
    M -- "Sim" --> N["Feed de mudanças atualiza sidebar, busca e página aberta"]
    N --> O{"A página tem conflito?"}
    O -- "Não" --> E
    O -- "Sim" --> P["Mantém a versão com updatedAt mais recente"]
    P --> Q["Salva a versão descartada como cópia na lixeira"]
    Q --> R["Apaga as revisões perdedoras"]
    R --> S["Aviso: conflito resolvido"]
    S --> E
```

- Se a página aberta mudar em outro aparelho enquanto você digita nela, a mudança só é aplicada depois da próxima gravação local, e o conflito é resolvido pelas regras acima.
- No Android, a sincronização para quando o app vai para segundo plano e volta quando ele é aberto de novo.

## 3. Criar página

```mermaid
flowchart TD
    A(["Quer uma página nova"]) --> B{"Onde?"}
    B -- "'Nova página' na sidebar ou no início" --> C["Cria sem página-mãe"]
    B -- "'+' ao lado de uma página" --> D["Cria com parentId"]
    D --> E["Abre a página-mãe na árvore"]
    C --> F["Grava 'Sem título' no banco local"]
    E --> F
    F --> G["Abre /page/:id"]
    G --> H["Cursor no título"]
    F -. "sincronização" .-> I["Página aparece nos outros aparelhos"]
```

- A página nasce com `isArchived = false`, `fullWidth = true`, `showToc = true` e a fonte padrão.
- O `order` da página nova é uma chave antes do primeiro irmão, então ela aparece no topo.
- A criação funciona igual sem internet.

## 4. Editar página

```mermaid
flowchart TD
    A(["Abre /page/:id"]) --> B{"Página existe no banco local?"}
    B -- "Não" --> C["Tela 'Página não encontrada'"]
    B -- "Sim" --> D["Atualiza lastOpenedAt"]
    D --> E["Mostra capa, ícone, título e editor"]
    E --> F{"O que edita?"}

    F -- "Título" --> G["Grava title"]
    G --> G2["Sidebar e trilha mudam na hora"]

    F -- "Conteúdo" --> H["Digita no editor"]
    H --> I{"Passaram 800 ms sem digitar?"}
    I -- "Não" --> H
    I -- "Sim" --> J["Grava content, plainText e updatedAt"]
    J --> K["Atualiza contagem de palavras, sumário e busca"]

    F -- "Bloco pelo menu /" --> M["Escolhe o tipo de bloco"]
    M --> N{"É imagem ou arquivo?"}
    N -- "Sim" --> O["Jornada 8"]
    N -- "Não" --> H

    F -- "Preferências no menu …" --> P["Fonte, largura total, texto pequeno ou sumário"]
    P --> Q["Grava a preferência"]
```

- Página na lixeira abre só para leitura, com o aviso **Restaurar** e **Excluir definitivamente**.
- Ao trocar de página ou fechar o app com uma gravação pendente, ela é feita na hora.

## 5. Organizar páginas

```mermaid
flowchart TD
    A(["Na sidebar"]) --> B{"Ação"}

    B -- "Seta ao lado da página" --> C{"Está aberta?"}
    C -- "Não" --> D["Mostra as subpáginas"]
    C -- "Sim" --> E["Esconde as subpáginas"]
    D --> D2{"Tem subpáginas?"}
    D2 -- "Não" --> D3["Mostra 'Sem páginas dentro'"]

    B -- "Arrasta uma página" --> F["Solta entre dois irmãos"]
    F --> G["Calcula a chave entre os dois vizinhos"]
    G --> H["Grava só o order da página movida"]

    B -- "Menu …" --> I{"Opção"}
    I -- "Favoritar" --> J["Alterna isFavorite"]
    I -- "Duplicar" --> K["Cria 'Título (cópia)' no mesmo nível, com anexos"]
    I -- "Mover para a lixeira" --> L["Jornada 7"]
    I -- "Nova subpágina" --> M["Jornada 3"]
```

- No MVP só é possível reordenar entre irmãos. Mover uma página para dentro de outra fica para depois.
- Duplicar copia conteúdo, capa, ícone, anexos e preferências, mas não as subpáginas.
- No Android, arrastar começa ao tocar e segurar.

## 6. Buscar e navegar

```mermaid
flowchart TD
    A(["Quer achar uma página"]) --> B{"Como?"}

    B -- "Ctrl+K ou botão de busca" --> C["Abre a busca"]
    C --> C2["Sem termo: mostra recentes"]
    C2 --> D["Digita o termo"]
    D --> E["Consulta o índice MiniSearch local"]
    E --> F{"Achou?"}
    F -- "Não" --> G["'Nenhum resultado'"]
    G --> D
    F -- "Sim" --> H["Lista com ícone, título e trecho"]
    H --> OPEN

    B -- "Favoritos" --> OPEN
    B -- "Recentes" --> OPEN
    B -- "Árvore" --> L["Abre os níveis até achar"] --> OPEN
    B -- "Trilha no topo" --> OPEN

    OPEN["Abre /page/:id"] --> N["Fecha a busca e, no Android, a gaveta"]
```

- A busca roda no aparelho, funciona sem internet e ignora páginas na lixeira.
- O índice é montado ao abrir o app e atualizado a cada mudança, inclusive as que chegam de outro aparelho.

## 7. Lixeira

```mermaid
flowchart TD
    A(["Mover para a lixeira"]) --> B["Marca a página e as subpáginas numa gravação em lote"]
    B --> C{"Era a página aberta?"}
    C -- "Sim" --> D["Volta para o início"]
    C -- "Não" --> E["Página some da sidebar"]
    D --> E

    F(["Abre a Lixeira"]) --> G["Lista páginas arquivadas e cópias de conflito"]
    G --> H["Filtra pelo título"]
    G --> I{"Ação"}

    I -- "Abrir" --> I2["Página só leitura com aviso"]
    I -- "Restaurar" --> J["Desarquiva a página e as subpáginas"]
    J --> K{"Página-mãe ainda na lixeira?"}
    K -- "Sim" --> L["Volta para a raiz"]
    K -- "Não" --> M["Volta para o lugar de antes"]

    I -- "Excluir definitivamente" --> N["Confirmação: 'Não é possível desfazer'"]
    N --> O{"Confirma?"}
    O -- "Não" --> G
    O -- "Sim" --> P["Apaga a página, as subpáginas e os anexos"]

    I -- "Esvaziar lixeira" --> R["Confirmação"]
    R --> S{"Confirma?"}
    S -- "Não" --> G
    S -- "Sim" --> T["Apaga tudo o que está na lixeira"]

    P -. "sincronização" .-> U["Some dos outros aparelhos"]
    T -. "sincronização" .-> U
```

- Páginas na lixeira não aparecem na sidebar, na busca, nos favoritos nem nos recentes.
- A exclusão definitiva sincroniza: a página some de todos os aparelhos.

## 8. Capa, ícone e arquivos

```mermaid
flowchart TD
    A(["Na página"]) --> B{"O que adicionar?"}

    B -- "Ícone" --> C["Seletor de emoji"]
    C --> D["Grava icon"]
    D --> D2["Ícone aparece na sidebar"]
    C --> C2["Remover ícone"]

    B -- "Capa" --> F["Escolhe imagem do PC, da galeria ou da câmera"]
    F --> G{"É imagem?"}
    G -- "Não" --> G2["Mostra o erro"]
    G -- "Sim" --> H["Reduz a imagem no aparelho"]
    H --> H2{"Ficou com até 5 MB?"}
    H2 -- "Não" --> G2
    H2 -- "Sim" --> I["Grava como anexo 'cover' da página"]
    I --> J{"Depois"}
    J -- "Trocar" --> F
    J -- "Remover" --> K["Apaga o anexo 'cover'"]

    B -- "Imagem ou arquivo no editor" --> O["Bloco de imagem ou arquivo"]
    O --> P["Reduz se for imagem e confere o limite de 5 MB"]
    P --> Q["Grava como anexo da página"]
    Q --> R{"Bloco apagado depois?"}
    R -- "Sim" --> S["Anexo é removido na próxima gravação"]

    I -. "sincronização" .-> T["Anexo vai para os outros aparelhos"]
    Q -. "sincronização" .-> T
```

- Vídeos e áudios ficam fora do MVP, para não encher o armazenamento do celular.

## 9. Configurações e backup

```mermaid
flowchart TD
    A(["Abre Configurações"]) --> B{"Seção"}

    B -- "Aparência" --> C["Tema claro, escuro ou sistema"]
    C --> C2["Grava em _local/device, só neste aparelho"]

    B -- "Editor" --> E["Fonte padrão ou modo foco"]
    E --> F["Grava no documento settings"]
    F -. "sincronização" .-> F2["Vale em todos os aparelhos"]

    B -- "Servidor" --> G{"Ação"}
    G -- "Testar conexão" --> G1["Mostra sucesso ou o erro"]
    G -- "Pausar ou retomar" --> G2["Para ou reinicia o sync"]
    G -- "Trocar servidor ou senha" --> G3["Volta para /setup"]

    B -- "Dados" --> H{"Ação"}
    H -- "Exportar backup" --> H1["Gera um arquivo JSON com páginas e anexos"]
    H1 --> H2["Salva onde você escolher"]
    H -- "Ver espaço usado" --> H3["Mostra o tamanho do banco local"]
```

- A fonte escolhida no menu de uma página vale só para ela e tem prioridade sobre a fonte padrão.
- O backup do app é independente do backup semanal da VPS. Vale fazer de vez em quando.
