# Releases

Cada versão instalável vira uma release no repositório público [mynotion-releases](https://github.com/lucasbatistaribeiro/mynotion-releases), onde o app procura atualizações. O código continua no repositório privado. O formato segue a ideia do changelog do Obsidian: primeiro o que é novo, depois melhorias e correções.

## Regras

- **Nome e tag:** `v` e o número da versão, como `v0.1.1`. É o mesmo número do `package.json`.
- **Número:** o último aumenta em correções (`0.1.1`), o do meio em novidades (`0.2.0`).
- **Arquivos:** só os do app: o instalador, o `.blockmap` dele, que deixa a atualização baixar menos, e o `latest.yml`, que diz ao app qual é a versão nova. Sem o `latest.yml`, ninguém é atualizado.
- **Código-fonte:** o GitHub acrescenta um pacote sozinho. No repositório público, ele só tem o texto de apresentação.
- **Texto:** diga o que muda para quem usa, sem termos de código. Apague as seções vazias.

## Como publicar

1. Com o PR já na `main`, rode `npm test` e `npm run instalador`.
2. Confira com `node scripts/testar-pacote.mjs` e `node scripts/testar-atualizacao.mjs`.
3. Calcule o SHA-256 do instalador: `Get-FileHash dist\mynotion-<versão>-instalador.exe`.
4. Copie o modelo abaixo para um arquivo e preencha. Crie a release como rascunho, para o app não achar uma versão pela metade, e publique depois do envio. Por fim, marque a versão no código:

```bash
gh release create v<versão> dist/mynotion-<versão>-instalador.exe dist/mynotion-<versão>-instalador.exe.blockmap dist/latest.yml -R lucasbatistaribeiro/mynotion-releases --draft --title v<versão> --notes-file notas.md
gh release edit v<versão> -R lucasbatistaribeiro/mynotion-releases --draft=false
git tag v<versão> && git push origin v<versão>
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
Baixe `mynotion-<versão>-instalador.exe` e execute. Quem já tem a 0.2.0 ou mais nova recebe a atualização sozinho.
O Windows pode avisar que o programa não tem assinatura. Clique em "Mais informações" e em "Executar assim mesmo".

SHA-256: `<soma>`
```
