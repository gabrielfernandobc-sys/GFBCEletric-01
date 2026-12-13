# Servidor de ativação online do PRO-ELÉTRICA CAD

Limita cada licença a um número de computadores. É um complemento da licença com chave: a chave
continua sendo conferida no próprio computador, sem internet.

## Como funciona

1. O cliente cola a chave na janela **Licença**. O app confere a chave ali mesmo e pede ao servidor
   a ativação **deste computador**. Ele manda só a chave, um identificador aleatório criado pelo app e
   o nome do computador.
2. Se a licença ainda tem vaga, o servidor devolve um **comprovante assinado** (`PROAT1...`). Esse
   comprovante fica preso à licença e a este computador e vale 30 dias **sem internet** (mais 7 dias
   de tolerância para relógio errado).
3. Passada a metade do prazo, o app renova sozinho quando houver conexão. Sem internet, ele continua
   funcionando até o comprovante vencer. Sem comprovante válido, os documentos saem com a marca
   "licença não ativada", mas o app não trava.
4. Com a licença cheia, o app mostra os computadores dela. O cliente pode desativar um deles ou usar a
   vaga de outro na hora. Isso vale até 3 trocas a cada 30 dias.
5. Um computador que fica mais de 37 dias sem renovar libera a vaga sozinho, sem gastar troca. É o
   caso de um computador formatado, roubado ou com o navegador limpo.

Limite padrão por plano: **Profissional 2** e **Escritório 5**. Para outro limite, use
`npm run licenca -- emitir ... --computadores N` ou o comando `limite` do suporte.

## Configuração (uma vez)

No **seu** computador, na pasta do projeto:

```bash
npm run licenca -- criar-chaves              # se ainda não criou as chaves das licenças
npm run licenca -- criar-chaves-ativacao     # chave do servidor de ativação
```

- O segundo comando cria `ativacao-chave-privada.pem`, que **não** vai para o git, e grava a chave
  pública da ativação em `js/licenca.js`.
- Em `js/produto.js`, preencha `SERVIDOR_ATIVACAO` com o endereço **HTTPS** do servidor. Exemplo:
  `'https://ativacao.suaempresa.com.br'`.
- Faça o commit de `js/licenca.js` e `js/produto.js` e gere o pacote com `npm run build:dist`.

Enquanto `SERVIDOR_ATIVACAO` e a chave pública da ativação não estiverem configurados, o app não exige
ativação. A licença vale só pela chave, sem limite de computadores.

## Publicação do servidor

Você precisa de Node 18 ou mais novo. O servidor não tem dependências. Ele precisa da pasta
`servidor_ativacao/` e do arquivo `js/licenca.js` (com as chaves públicas), além de `js/produto.js`.
O mais simples é publicar o repositório inteiro e rodar:

```bash
CHAVE_PRIVADA_ATIVACAO_ARQUIVO=/caminho/seguro/ativacao-chave-privada.pem \
ADMIN_TOKEN=$(openssl rand -hex 24) \
HOST=0.0.0.0 PORTA=8787 \
node servidor_ativacao/servidor.js
```

| Variável | Padrão | Para quê |
|---|---|---|
| `CHAVE_PRIVADA_ATIVACAO_ARQUIVO` | — | Caminho do `ativacao-chave-privada.pem`. |
| `CHAVE_PRIVADA_ATIVACAO` | — | Alternativa: o conteúdo do PEM, para plataformas que só aceitam variáveis. Pode usar `\n` no lugar das quebras de linha. |
| `ARQUIVO_DADOS` | `servidor_ativacao/dados/ativacoes.json` | Onde ficam as ativações. **Faça backup.** |
| `PORTA` / `PORT` | `8787` | Porta HTTP. |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` em contêiner ou plataforma. |
| `VALIDADE_TOKEN_DIAS` | `30` | Dias que o computador funciona sem internet. |
| `TROCAS_POR_30_DIAS` | `3` | Desativações por licença a cada 30 dias. |
| `LIMITE_POR_MINUTO` | `30` | Pedidos por IP por minuto. |
| `ADMIN_TOKEN` | — | Liga as rotas de suporte. Use 24 ou mais caracteres aleatórios. |
| `TRUST_PROXY` | — | Use `1` atrás de proxy reverso, para limitar os pedidos pelo IP real (último valor de `X-Forwarded-For`, o que o proxy acrescenta; o primeiro pode ser forjado pelo cliente). |
| `CHAVE_PUBLICA_LICENCA` | — | JWK das licenças, se `js/licenca.js` não for junto. |

Ao iniciar, o servidor confere se a chave privada corresponde à chave pública gravada em
`js/licenca.js`. Se não corresponder, ele não sobe.

**HTTPS é obrigatório** quando o app é aberto por HTTPS: o navegador bloqueia chamadas `http://`
feitas a partir de páginas `https://`. Coloque o servidor atrás de um proxy com certificado (Caddy,
nginx com Let's Encrypt, Cloudflare Tunnel) ou numa plataforma que já entregue HTTPS (Render,
Railway, Fly.io, uma VPS com Caddy etc.). Nesse caso, use `TRUST_PROXY=1`.

Exemplo com Caddy (`Caddyfile`):

```
ativacao.suaempresa.com.br {
    reverse_proxy 127.0.0.1:8787
}
```

O servidor aceita chamadas de qualquer origem (CORS `*`, sem cookies), porque o app roda no
computador do cliente, na rede local ou no seu site. Isso não abre brecha: toda ação pede a chave de
licença, que é assinada.

## Suporte (linha de comando)

O passo a passo do dia a dia (emitir, consultar, excluir computadores, mudar limite, revogar e os casos
comuns do suporte) está em [GUIA-DO-ADMINISTRADOR.md](GUIA-DO-ADMINISTRADOR.md).

```bash
export SERVIDOR_ATIVACAO=https://ativacao.suaempresa.com.br
export ADMIN_TOKEN=...            # o mesmo do servidor
npm run ativacao:admin -- listar
npm run ativacao:admin -- ver 20261129-ABCDE
npm run ativacao:admin -- liberar 20261129-ABCDE [ref]   # solta um computador (ou todos e zera as trocas)
npm run ativacao:admin -- limite 20261129-ABCDE 4        # ou "padrao"
npm run ativacao:admin -- revogar 20261129-ABCDE         # chave vazada ou venda estornada
npm run ativacao:admin -- reativar 20261129-ABCDE
```

- `revogar` vale na hora: a licença não ativa nem renova mais em nenhum computador.
- Os computadores já ativados param quando o comprovante deles vencer, em até 37 dias.
- Para que a chave também deixe de valer **sem internet**, revogue-a também no app
  (`npm run licenca -- revogar --id N`) e publique uma nova versão.
- O comando `ver` marca com ⚠ um computador que renovou mais de 8 vezes em 30 dias. Isso indica que a
  ativação foi copiada para outras máquinas.

## Dados guardados (LGPD)

De cada licença, o servidor guarda:

- o número da licença, o titular e o plano;
- de cada computador, o identificador aleatório, o nome e as datas de ativação e de renovação;
- um registro dos últimos 5.000 eventos (ativação, renovação, troca etc.).

Ele **não** guarda o IP, a chave de licença nem nada dos projetos.

## O que isso protege e o que não protege

- **Protege:** uma chave repassada a outras pessoas para de funcionar além do limite de computadores;
  o vazamento aparece na lista e nos eventos; você pode revogar na hora pelo servidor.
- **Não protege:** quem copia os dados do navegador (localStorage) de um computador ativado para
  outro leva junto a ativação. O indício de renovações demais ajuda a perceber isso, mas não impede.
- **Não protege:** quem altera o código do app pode remover a conferência. A ofuscação e o
  "Licenciado para" nos documentos continuam sendo as defesas contra isso.
- **Não protege:** um computador desativado pela lista continua funcionando sem internet até o
  comprovante vencer (no máximo 37 dias), porque não dá para apagar o comprovante dele de longe.
- **Não protege:** quem atrasa o relógio do computador pode esticar a validade do comprovante.
