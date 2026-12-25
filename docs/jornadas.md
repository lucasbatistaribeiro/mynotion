# Jornadas do usuário

Cada jornada tem um fluxograma e as regras que valem para ela. O MVP é só para Windows. As observações sobre Android valem para o app que vem depois.

Toda edição é gravada primeiro no arquivo do aparelho. Nos cofres na nuvem, a [jornada 8](#8-sincronizar-e-resolver-conflitos) acontece em seguida.

1. [Criar ou abrir um cofre](#1-criar-ou-abrir-um-cofre)
2. [Conectar a um cofre na nuvem](#2-conectar-a-um-cofre-na-nuvem)
3. [Mudar o tipo do cofre](#3-mudar-o-tipo-do-cofre)
4. [Escrever uma nota](#4-escrever-uma-nota)
5. [Ligar e encontrar notas](#5-ligar-e-encontrar-notas)
6. [Organizar arquivos e lixeira](#6-organizar-arquivos-e-lixeira)
7. [Trabalhar num canvas](#7-trabalhar-num-canvas)
8. [Sincronizar e resolver conflitos](#8-sincronizar-e-resolver-conflitos)

---

## 1. Criar ou abrir um cofre

```mermaid
flowchart TD
    A(["Abre o app"]) --> B{"Último cofre ainda está acessível?"}
    B -- "Sim" --> W["Espaço de trabalho com as abas de antes"]
    B -- "Não" --> C["Escolha de cofre"]
    C --> D{"Opção"}
    D -- "Recente" --> R["Escolhe o cofre"] --> L
    D -- "Criar cofre" --> E["Informa nome, pasta e tipo"]
    D -- "Abrir pasta" --> G["Escolhe a pasta"]
    D -- "Conectar à nuvem" --> J["Jornada 2"]
    E --> F{"Tipo"}
    F -- "Local" --> H["Cria a pasta e o .mynotion"]
    F -- "Na nuvem" --> K["Cria a pasta e segue para a jornada 3"]
    G --> I{"Tem permissão para ler e gravar?"}
    I -- "Não" --> I2["Explica o problema"] --> C
    I -- "Sim" --> H2["Cria só o .mynotion"]
    H --> L["Monta os índices"]
    H2 --> L
    L --> W
```

- Abrir uma pasta não altera as notas que já estão nela.
- Se a pasta de um cofre recente sumiu, o app oferece localizar a pasta ou tirar o cofre da lista.

## 2. Conectar a um cofre na nuvem

```mermaid
flowchart TD
    A(["Conectar à nuvem"]) --> B{"Servidor já configurado neste aparelho?"}
    B -- "Não" --> C["Informa endereço, usuário e senha"]
    C --> D{"Teste de conexão"}
    D -- "Servidor não encontrado" --> E["Pede para conferir o endereço"] --> C
    D -- "Senha recusada" --> F["Pede para conferir usuário e senha"] --> C
    D -- "Conectou" --> G["Guarda a senha no cofre de senhas do sistema"]
    B -- "Sim" --> H["Lista os cofres do servidor"]
    G --> H
    H --> I{"Há cofres?"}
    I -- "Não" --> J["Oferece criar um cofre na nuvem"]
    I -- "Sim" --> K["Escolhe o cofre e uma pasta vazia"]
    K --> L["Baixa os arquivos com barra de progresso"]
    L --> M{"Terminou?"}
    M -- "Caiu a conexão" --> N["Continua de onde parou"] --> L
    M -- "Sim" --> O["Abre o cofre e mantém a sincronização"]
```

- Endereço, usuário e senha são pedidos uma vez por aparelho.
- A pasta de destino precisa estar vazia, para não misturar dois cofres.

## 3. Mudar o tipo do cofre

```mermaid
flowchart TD
    A(["Configurações do cofre"]) --> B{"Ação"}

    B -- "Colocar na nuvem" --> C{"Servidor configurado?"}
    C -- "Não" --> C2["Configura como na jornada 2"] --> D
    C -- "Sim" --> D["Pede a senha de administrador"]
    D --> E["Cria o banco do cofre no servidor"]
    E --> F["Envia os arquivos"]
    F --> G["Cofre na nuvem"]
    F --> F2["Avisa se há arquivos acima do limite"]

    B -- "Desconectar" --> H{"Há mudanças não enviadas?"}
    H -- "Sim" --> I["Oferece sincronizar antes"]
    H -- "Não" --> J["Para a sincronização neste aparelho"]
    I --> J
    J --> K["Cofre local, com todos os arquivos"]

    B -- "Excluir da nuvem" --> L["Explica o que será apagado e pede o nome do cofre"]
    L --> M["Pede a senha de administrador"]
    M --> N["Apaga o banco no servidor"]
    N --> K
```

- A senha de administrador é usada uma vez e não fica guardada.
- Desconectar ou excluir da nuvem nunca apaga os arquivos do aparelho.
- Se o cofre for excluído da nuvem, os outros aparelhos ficam com a cópia deles, como cofre local.

## 4. Escrever uma nota

```mermaid
flowchart TD
    A(["Quer escrever"]) --> B{"Nota nova?"}
    B -- "Sim" --> C["Cria 'Sem título.md' na pasta escolhida"]
    B -- "Não" --> D["Abre a nota numa aba"]
    C --> D
    D --> E{"O que edita?"}

    E -- "Título" --> F{"Nome válido e livre na pasta?"}
    F -- "Não" --> F2["Mostra o motivo"] --> E
    F -- "Sim" --> F3["Renomeia o arquivo e atualiza os links"]

    E -- "Propriedades" --> G["Escolhe nome, tipo e valor"]
    G --> S

    E -- "Texto" --> H["Digita em Markdown"]
    H --> H2["Formatação aparece na hora"]
    H2 --> S

    E -- "Menu /" --> I{"O que insere?"}
    I -- "Título, lista, tabela ou código" --> H
    I -- "Imagem ou arquivo" --> J["Copia para a pasta de anexos e insere o link"]
    J --> S

    S{"800 ms sem digitar?"}
    S -- "Não" --> E
    S -- "Sim" --> T["Grava o arquivo e atualiza os índices"]
    T -- "Falhou" --> U["Mantém o texto na aba e mostra o erro"]
```

- Ao trocar de aba ou sair, a gravação acontece na hora.
- Colar ou arrastar uma imagem para a nota faz o mesmo que o menu `/`.
- Propriedades com YAML inválido aparecem como texto, com um aviso, e não são alteradas.

## 5. Ligar e encontrar notas

```mermaid
flowchart TD
    A(["Na nota"]) --> B["Digita dois colchetes e parte do nome"]
    B --> C{"Escolhe uma sugestão?"}
    C -- "Sim" --> D["Insere o link"]
    C -- "Não" --> E["Link para uma nota que ainda não existe"]
    D --> F["Links inversos da nota de destino são atualizados"]
    E --> G["Ao clicar no link, a nota é criada"]

    H(["Quer achar uma nota"]) --> I{"Como?"}
    I -- "Busca rápida" --> J["Digita parte do nome"]
    J --> J2{"Achou?"}
    J2 -- "Não" --> J3["Oferece criar uma nota com esse nome"]
    J2 -- "Sim" --> O
    I -- "Busca no cofre" --> K["Digita texto, tag ou pasta"]
    K --> K2["Resultados com o trecho encontrado"] --> O
    I -- "Links inversos ou link no texto" --> O
    I -- "Árvore ou painel de tags" --> O
    O["Abre na aba atual"]
```

- No Windows, `Ctrl+clique` abre em outra aba.
- A busca funciona sem internet e não inclui a lixeira.

## 6. Organizar arquivos e lixeira

```mermaid
flowchart TD
    A(["Na árvore de arquivos"]) --> B{"Ação"}
    B -- "Nova pasta" --> C["Cria e pede o nome"]
    B -- "Renomear ou mover" --> D{"Já existe um item com esse nome?"}
    D -- "Sim" --> D2["Pede outro nome"]
    D -- "Não" --> E["Move o arquivo ou a pasta"]
    E --> F["Atualiza links e cartões de canvas"]
    F --> F2["Avisa quantos arquivos mudaram"]
    B -- "Duplicar" --> G["Cria 'Nome 1' na mesma pasta"]
    B -- "Excluir" --> H["Move para a lixeira do cofre"]
    H --> I["Fecha a aba e mostra 'Desfazer'"]

    J(["Abre a lixeira"]) --> K{"Ação"}
    K -- "Restaurar" --> L{"Pasta de origem existe?"}
    L -- "Sim" --> M["Volta para o lugar de antes"]
    L -- "Não" --> N["Cria a pasta de novo"] --> M
    K -- "Excluir de vez ou esvaziar" --> O{"Confirma?"}
    O -- "Não" --> J
    O -- "Sim" --> P["Apaga os arquivos"]
```

- Arrastar move itens entre pastas. Dentro de uma pasta, a ordem é por nome ou por data.
- Excluir uma pasta leva tudo o que está dentro dela para a lixeira.
- Num cofre na nuvem, excluir de vez vale para todos os aparelhos.

## 7. Trabalhar num canvas

```mermaid
flowchart TD
    A(["Novo canvas ou abre um existente"]) --> B["Mostra o quadro"]
    B --> C{"Ação"}

    C -- "Cartão de texto" --> D["Duplo clique no quadro ou barra inferior"]
    D --> D2["Escreve em Markdown"] --> S
    C -- "Cartão de nota" --> E["Escolhe a nota ou arrasta da árvore"] --> S
    C -- "Imagem ou arquivo" --> F{"Já está no cofre?"}
    F -- "Não" --> F2["Copia para a pasta de anexos"] --> S
    F -- "Sim" --> S

    C -- "Ligar cartões" --> G["Arrasta da borda de um cartão"]
    G --> G2{"Soltou onde?"}
    G2 -- "Em outro cartão" --> G3["Cria a seta"] --> S
    G2 -- "No vazio" --> G4["Cria um cartão já ligado"] --> S

    C -- "Mover, redimensionar, colorir ou agrupar" --> S
    C -- "Editar um cartão de nota" --> H["Grava no arquivo da nota"]
    H --> H2["Atualiza a nota nas outras abas e nos outros canvas"]
    C -- "Transformar texto em nota" --> I["Cria o arquivo .md e troca o cartão"] --> S
    C -- "Remover cartão" --> J["Tira do canvas, sem apagar o arquivo"] --> S

    S["Grava o arquivo .canvas"] --> K["Entra no histórico de desfazer"]
    K --> B
```

- Se a nota de um cartão não existe mais, o cartão mostra o caminho e a opção de escolher outra nota.
- Desfazer vale para o canvas. O texto de um cartão de nota tem o histórico do próprio editor.
- No Android, a primeira versão vai permitir ver, mover cartões e editar textos.

## 8. Sincronizar e resolver conflitos

```mermaid
flowchart TD
    A(["Cofre na nuvem aberto"]) --> B["Confere o que mudou na pasta"]
    B --> C{"Conexão"}
    C -- "Sem internet" --> D["Status: sem internet"]
    D --> D2["Tudo segue gravado no aparelho"]
    D2 --> D3["Tenta de novo sozinho"] --> C
    C -- "Senha recusada" --> E["Status: erro, com atalho para Servidor"]
    C -- "Conectado" --> F["Envia e recebe mudanças"]
    F --> G{"O mesmo arquivo mudou nos dois lados?"}
    G -- "Não" --> H["Atualiza pasta, índices e abas"]
    G -- "Sim" --> I{"Dá para juntar?"}
    I -- "Sim" --> J["Junta as duas versões"] --> H
    I -- "Não" --> K["Mantém a mais recente e salva a outra como cópia"]
    K --> L["Aviso com atalho para comparar"] --> H
    H --> M["Status: sincronizado"]
    M -- "Nova mudança" --> F
```

- A cópia de conflito fica ao lado da nota original e pode ser apagada depois de conferida.
- No Android, a sincronização para em segundo plano e volta quando o app é aberto.
- Só o cofre aberto sincroniza. Os outros atualizam quando forem abertos.
