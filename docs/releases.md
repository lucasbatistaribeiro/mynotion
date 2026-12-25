# Releases

Cada versão instalável vira uma release no GitHub. O formato segue a ideia do changelog do Obsidian: primeiro o que é novo, depois melhorias e correções.

## Regras

- **Nome e tag:** `v` e o número da versão, como `v0.1.1`. É o mesmo número do `package.json`.
- **Número:** o último aumenta em correções (`0.1.1`), o do meio em novidades (`0.2.0`).
- **Arquivos:** só o instalador do app. O GitHub acrescenta sozinho um pacote com o código-fonte.
- **Texto:** diga o que muda para quem usa, sem termos de código. Apague as seções vazias.

## Como publicar

1. Com o PR já na `main`, rode `npm test` e `npm run instalador`.
2. Confira o programa com `node scripts/testar-pacote.mjs`.
3. Calcule o SHA-256 do instalador: `Get-FileHash dist\mynotion-<versão>-instalador.exe`.
4. Copie o modelo abaixo para um arquivo, preencha e publique:

```bash
gh release create v<versão> dist/mynotion-<versão>-instalador.exe --target main --title v<versão> --notes-file notas.md
```

## Modelo

```markdown
Uma ou duas frases com o mais importante desta versão.

## Novidades

### Nome da novidade
O que dá para fazer agora e onde encontrar.

## Melhorias
- O que ficou melhor.

## Correções
- O que estava errado e não está mais.

## Limites conhecidos
- O que ainda não funciona ou exige cuidado.

## Instalar
Baixe `mynotion-<versão>-instalador.exe` e execute. Para atualizar, feche o app e instale por cima: cofres e preferências continuam.
O Windows pode avisar que o programa não tem assinatura. Clique em "Mais informações" e em "Executar assim mesmo".

SHA-256: `<soma>`
```
