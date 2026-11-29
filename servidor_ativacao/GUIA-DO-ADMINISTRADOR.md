# Guia do administrador — ativação online do PRO-ELÉTRICA CAD

Versão 4.6.0 · 29/11/2026. Para instalar e publicar o servidor, veja [LEIA-ME.md](LEIA-ME.md).

## Para que serve

Você controla as licenças pelo terminal, com um único comando: `npm run ativacao:admin`. A ativação de cada computador quem faz é o próprio cliente, na janela **Licença** do app.

O que fica com você (administrador):

- emitir a chave de cada venda, com o limite de computadores;
- consultar quais computadores estão ativos em cada licença e quais renovam demais (suspeitos);
- anotar o histórico de atendimento de cada licença e baixar uma cópia (backup) dos dados;
- excluir (liberar) um computador ou todos, sem gastar as trocas do cliente;
- mudar o limite de computadores de uma licença;
- revogar uma licença (chave vazada, estorno) e reativá-la.

O que o cliente faz sozinho: ativar o computador, trocar um computador por outro (até 3 trocas a cada 30 dias) e desativar o próprio computador. Um computador que fica 37 dias sem renovar libera a vaga sozinho.

## Antes de começar

Você precisa de três coisas: o servidor de ativação publicado com `ADMIN_TOKEN`, a pasta do projeto no seu computador e o Node 18 ou mais novo.

1. O servidor já está no ar com HTTPS e com a variável `ADMIN_TOKEN` definida. Sem ela, os comandos de suporte respondem 404. O passo a passo está em [LEIA-ME.md](LEIA-ME.md).
2. Abra o terminal na pasta do projeto (onde fica o `package.json`).
3. Informe o endereço do servidor e o token. Vale só para aquela janela do terminal.

No Windows (PowerShell):

```powershell
$env:SERVIDOR_ATIVACAO = "https://ativacao.suaempresa.com.br"
$env:ADMIN_TOKEN = "o mesmo token configurado no servidor"
```

No Linux ou Mac:

```bash
export SERVIDOR_ATIVACAO=https://ativacao.suaempresa.com.br
export ADMIN_TOKEN="o mesmo token configurado no servidor"
```

4. Teste com `npm run ativacao:admin -- listar`. A resposta "Nenhuma licença ativada ainda." ou a lista de licenças confirma que está tudo certo.

O token fica só na variável, nunca no comando, para não aparecer no histórico do terminal.

## Emitir uma licença nova (venda)

A cada venda, gere a chave no seu computador e envie ao cliente por e-mail. A chave já leva o limite de computadores.

```bash
npm run licenca -- emitir --titular "Silva Instalações Elétricas" --documento 11.222.333/0001-81 --plano escritorio --computadores 5
```

| Opção | Obrigatória | O que faz |
| --- | --- | --- |
| `--titular` | sim | Nome que aparece na janela Licença e em "Licenciado para" nos documentos. |
| `--documento` | não | CPF ou CNPJ do titular. |
| `--plano` | não | `profissional` (padrão) ou `escritorio`. |
| `--computadores` | não | De 1 a 100. Sem ela: Profissional 2, Escritório 5. |
| `--validade` | não | Data `AAAA-MM-DD`. Sem ela, a licença não vence. |
| `--id` | não | Número da licença. Sem ele, o emissor cria um no formato `AAAAMMDD-XXXXX`. |

Anote o número da licença junto da venda: é ele que você usa em todos os comandos de suporte. O comando mostra só a chave; para ver o número, passe `--id` você mesmo ou rode `npm run licenca -- conferir <chave>`. O cliente também o vê na janela Licença e no rodapé dos documentos ("licença nº …").

A licença só aparece no servidor depois que o cliente ativa o primeiro computador. Não há nada para cadastrar antes.

## Como o cliente ativa cada computador

Você não ativa computadores: o cliente cola a chave na janela Licença e o app pede a vaga ao servidor sozinho. Você só entra quando ele fica sem trocas ou precisa de mais vagas.

```mermaid
flowchart LR
    A["Cliente cola a chave<br/>na janela Licença"] --> B{"Há vaga livre?"}
    B -->|sim| C["Computador ativado<br/>funciona 30 dias sem internet<br/>e renova sozinho na metade"]
    B -->|não| D{"Sobrou troca?<br/>3 a cada 30 dias"}
    D -->|sim| E["Usa a vaga de outro<br/>computador da lista"]
    E -->|conta 1 troca| C
    D -->|não| F["Você, no suporte:<br/>libera um computador<br/>ou aumenta o limite"]
    F -->|o cliente clica em<br/>Ativar este computador| C
```

Depois de ativado, o computador funciona sem internet. Na metade do prazo (cerca de 15 dias), o app renova sozinho quando houver conexão. Um computador que passa 37 dias sem renovar perde a vaga sozinho, sem contar troca.

## Consultar licenças e computadores

Use `listar` para ter a visão geral e `ver` para os computadores de uma licença. Consultar não muda nada.

**Todas as licenças**

```bash
npm run ativacao:admin -- listar
```

Cada linha traz: número da licença, computadores em uso / limite, plano, situação (`ativa` ou `REVOGADA`), último uso e titular.

```text
20261129-AB12C   2/2   escritorio   ativa   último uso 28/11/2026   Silva Instalações Elétricas
```

**Uma licença em detalhe**

```bash
npm run ativacao:admin -- ver 20261129-AB12C
```

```text
Licença nº 20261129-AB12C — Silva Instalações Elétricas — escritorio
  Computadores: 2 de 5; trocas nos últimos 30 dias: 1 de 3
  Anotação: Cliente trocou de notebook em 11/2026
  - 3f9a1c0be27d4a85  Escritório — Windows — Chrome  ativado 02/11/2026, renovado 20/11/2026, vale até 20/12/2026
  - 8c21d5e0f4a7b913  Notebook — Chrome  ativado 10/11/2026, renovado 10/11/2026, vale até 10/12/2026
  Últimos eventos:
    2026-11-20 14:02  renovacao 3f9a1c0be27d4a85
```

Como ler:

- **O código de 16 letras e números** no início de cada computador é a *referência*. Você a usa para excluir aquele computador.
- **O nome** é o que o cliente vê na lista dele. Pergunte ao cliente o nome do computador para achar a referência certa.
- **"Vale até"** é até quando aquele computador funciona sem internet. Depois disso, ele tem mais 7 dias de tolerância.
- **⚠ e "renovações em 30 dias"** aparecem quando um computador renovou mais de 8 vezes em 30 dias. Isso indica que a ativação foi copiada para outras máquinas.
- **"(limite do suporte)"** aparece quando o limite foi mudado por você, e não vem da chave.
- **"Anotação"** é o texto que você registrou com `anotar` (veja abaixo).

**Computadores suspeitos em todas as licenças**

```bash
npm run ativacao:admin -- suspeitos
```

Lista, da maior para a menor, os computadores que renovaram mais de 8 vezes em 30 dias, em qualquer licença: número da licença, referência, quantidade de renovações, nome do computador e titular. É o primeiro lugar a olhar quando você suspeita de ativação copiada.

**Anotar uma licença**

```bash
npm run ativacao:admin -- anotar 20261129-AB12C "Cliente trocou de notebook em 11/2026; liberado 1 computador"
```

A anotação (até 500 caracteres) aparece no `ver`. Rodar de novo substitui o texto; `anotar 20261129-AB12C ""` apaga.

Tipos de evento: `ativacao`, `renovacao`, `desativacao` (troca feita pelo cliente), `limite-atingido` (alguém tentou ativar com a licença cheia), `vaga-liberada-sem-uso` (37 dias sem renovar) e os do suporte (`suporte-liberou`, `suporte-limite`, `suporte-revogou`, `suporte-reativou`).

Se a resposta for "Nenhuma ativação registrada", o cliente ainda não ativou nenhum computador com aquela licença.

## Excluir (liberar) computadores

Liberar tira o computador da licença e abre a vaga na hora. Quando você libera, a troca **não** conta para o limite de 3 trocas do cliente.

**Um computador**

1. Rode `ver` e ache a referência do computador pelo nome (veja a seção anterior).
2. Libere:

```bash
npm run ativacao:admin -- liberar 20261129-AB12C 8c21d5e0f4a7b913
```

**Todos os computadores (recomeçar)**

```bash
npm run ativacao:admin -- liberar 20261129-AB12C
```

Sem a referência, o comando solta todos os computadores e zera as trocas dos últimos 30 dias. Use quando o cliente troca todas as máquinas de uma vez.

O que acontece depois:

- O computador liberado não volta sozinho: a renovação automática dele é recusada. Para usá-lo de novo, o cliente clica em **Ativar este computador** na janela Licença.
- Na próxima renovação desse computador (na metade do prazo do comprovante, cerca de 15 dias depois da última), ele mostra "Este computador foi desativado da licença" e as saídas passam a ter a marca "licença não ativada".
- Até essa renovação ele continua funcionando; sem internet, até o comprovante vencer (no máximo 37 dias). Não dá para apagar o comprovante dele de longe.

O cliente também pode excluir sozinho, pela lista da janela Licença (**Desativar** ou **Usar a vaga deste**). Nesse caso conta como troca.

## Mudar o limite de computadores

Para aumentar ou diminuir as vagas de uma licença sem trocar a chave do cliente, use `limite`. Vale na hora.

```bash
npm run ativacao:admin -- limite 20261129-AB12C 8
```

- O novo limite vai de 1 a 1.000 e vale só para essa licença, no lugar do que veio na chave.
- Para voltar ao limite da chave, use `padrao`: `npm run ativacao:admin -- limite 20261129-AB12C padrao`.
- Diminuir o limite não derruba ninguém: os computadores já ativados continuam. Só não entra nenhum novo até o número cair abaixo do limite. Para tirar algum, libere-o (seção anterior).
- Funciona mesmo antes do primeiro computador ser ativado.

Outro caminho é emitir uma chave nova com `--computadores` (por exemplo, numa troca de plano). Use o mesmo `--id` da licença antiga: assim as vagas continuam as mesmas e o cliente só cola a chave nova em cada computador, sem ocupar vaga extra. Se a chave nova tiver outro número, revogue a antiga.

## Revogar e reativar uma licença

Revogue quando a chave vazou, a venda foi estornada ou o contrato foi rompido. Vale na hora para ativações e renovações.

```bash
npm run ativacao:admin -- revogar 20261129-AB12C
```

Efeitos, do mais rápido ao mais lento:

1. **Na hora:** nenhum computador novo ativa com essa chave.
2. **Na próxima renovação de cada computador (até ~15 dias):** o computador recebe "A licença nº … foi revogada" e as saídas passam a ter a marca "licença não ativada".
3. **Sem internet:** o computador para quando o comprovante vencer, no máximo em 37 dias.
4. **Em todas as cópias, inclusive offline:** revogue também no app e publique uma versão nova:

```bash
npm run licenca -- revogar --id 20261129-AB12C
npm run build:dist
```

Para desfazer (revogou por engano ou o cliente regularizou):

```bash
npm run ativacao:admin -- reativar 20261129-AB12C
```

Os computadores que já receberam o aviso de revogação precisam clicar em **Ativar este computador**. A vaga deles foi mantida, então não ocupam outra. Reativar não desfaz uma revogação feita no app (passo 4). Essa só sai numa versão nova, ou com uma chave nova para o cliente.

Chave vazada com cliente legítimo: revogue a antiga, emita uma chave nova **com outro número** e envie só para ele.

## Situações comuns do suporte

Na maioria dos casos, o cliente resolve sozinho pela janela Licença. Você só entra quando acabam as trocas, quando ele precisa de mais vagas ou quando há abuso.

| O cliente diz ou vê | O que fazer |
| --- | --- |
| "Comprei um computador novo" ou "formatei" | No computador novo: Licença → **Usar a vaga deste** no computador antigo. Conta como troca. |
| "Limpei o navegador e o app pede ativação de novo" | O mesmo caminho: usar a vaga do registro antigo, que tem o mesmo nome. Ou esperar 37 dias, quando a vaga antiga se libera sozinha. |
| "Limite de 3 trocas de computador em 30 dias atingido" | `ver` para achar a referência do computador que sai, `liberar <licença> <ref>` e peça ao cliente para clicar em **Ativar este computador**. Liberação pelo suporte não conta troca. |
| "Já está ativada em 2 de 2 computadores" e ele quer mais um | Venda a vaga extra e rode `limite <licença> 3`. Depois ele clica em **Ativar este computador**. |
| "Este computador foi desativado da licença" | Alguém tirou esse computador da lista (o cliente ou você). Se houver vaga, ele clica em **Ativar este computador**. |
| "Sem conexão com o servidor de ativação" | Abra `https://<seu servidor>/v1/saude` no navegador: deve responder `"ok": true`. Se responder, o problema é a internet ou o firewall do cliente. O app continua funcionando enquanto o comprovante valer. |
| "A ativação deste computador venceu" | O computador ficou mais de 37 dias sem internet. Basta conectar e abrir o app: a renovação é automática, se ainda houver vaga. Se a licença encheu nesse meio-tempo, ele usa a vaga de outro computador ou você libera uma. |
| "A licença nº … foi revogada" | Se foi engano, `reativar <licença>`. |
| Na lista aparecem computadores que o cliente não conhece, ou ⚠ de renovações | Chave ou ativação repassada. Fale com o cliente, libere os desconhecidos e, se for vazamento, revogue e emita uma chave nova com outro número. |
| Venda estornada | `revogar <licença>` e, na próxima versão, `npm run licenca -- revogar --id <licença>`. |

O número da licença está na janela Licença do cliente e no rodapé dos documentos que ele gera. O nome de cada computador aparece na lista da janela Licença e na saída de `ver`.

## Rotina e cuidados

Três hábitos evitam quase todo problema: backup do arquivo de dados, token guardado e uma olhada semanal na lista.

**Toda semana**

- [ ] Rodar `listar` e procurar licenças revogadas que ainda têm uso recente.
- [ ] Rodar `ver` nas licenças maiores e procurar ⚠ de renovações.
- [ ] Rodar `suspeitos` e conversar com os titulares das licenças que aparecerem.
- [ ] Baixar uma cópia dos dados com `npm run ativacao:admin -- backup` e guardá-la fora do servidor.

**Backup e restauração**

- `npm run ativacao:admin -- backup` baixa a cópia do servidor para o seu computador (nome padrão `ativacoes-backup-AAAA-MM-DD.json`; ou informe o arquivo: `backup copia.json`).
- O arquivo do servidor (padrão `servidor_ativacao/dados/ativacoes.json`, ou o de `ARQUIVO_DADOS`) também pode ser copiado direto com o servidor ligado: ele é gravado de uma vez, sem ficar pela metade.
- Para restaurar, pare o servidor, coloque a cópia no lugar e ligue de novo.
- Computadores ativados depois do backup voltam sozinhos na próxima renovação, se houver vaga.
- Exclusões feitas depois do backup se perdem: refaça-as com `liberar`.

**Segurança**

- `ADMIN_TOKEN`: quem o tiver libera, revoga e muda limites. Guarde num cofre de senhas. Para trocar, mude a variável no servidor e reinicie.
- Chave privada do servidor (`ativacao-chave-privada.pem`): fica só no servidor e numa cópia segura. Quem a tiver ativa computadores sem limite.
- Se a chave privada vazar: `npm run licenca -- criar-chaves-ativacao --substituir`, troque-a no servidor e publique uma versão nova do app. Todos os clientes terão de ativar os computadores de novo.
- O servidor aceita 30 pedidos por minuto de cada IP, incluindo os seus. Se aparecer "Muitos pedidos seguidos", espere um minuto.

**Dados guardados (LGPD)**

De cada licença, o servidor guarda:

- o número da licença, o titular e o plano;
- de cada computador, o identificador aleatório, o nome e as datas de ativação e de renovação;
- os últimos 5.000 eventos.

Ele não guarda IP, a chave de licença nem projetos. Isso é o que os termos de uso do app informam ao cliente.

## Referência rápida

Todos os comandos rodam na pasta do projeto, com `SERVIDOR_ATIVACAO` e `ADMIN_TOKEN` definidos (os de `npm run licenca` não precisam deles).

| Para | Comando | Conta troca do cliente? |
| --- | --- | --- |
| Emitir a chave de uma venda | `npm run licenca -- emitir --titular "Nome" --plano profissional --computadores 2` | — |
| Ver o número de uma chave | `npm run licenca -- conferir <chave>` | — |
| Listar todas as licenças | `npm run ativacao:admin -- listar` | — |
| Ver os computadores de uma licença | `npm run ativacao:admin -- ver <licença>` | — |
| Computadores suspeitos (todas as licenças) | `npm run ativacao:admin -- suspeitos` | — |
| Anotar o atendimento na licença | `npm run ativacao:admin -- anotar <licença> "texto"` | — |
| Baixar cópia dos dados (backup) | `npm run ativacao:admin -- backup [arquivo.json]` | — |
| Excluir um computador | `npm run ativacao:admin -- liberar <licença> <ref>` | Não |
| Excluir todos e zerar as trocas | `npm run ativacao:admin -- liberar <licença>` | Não |
| Mudar o limite | `npm run ativacao:admin -- limite <licença> <N>` | — |
| Voltar ao limite da chave | `npm run ativacao:admin -- limite <licença> padrao` | — |
| Bloquear a licença no servidor | `npm run ativacao:admin -- revogar <licença>` | — |
| Desbloquear | `npm run ativacao:admin -- reativar <licença>` | — |
| Bloquear também sem internet | `npm run licenca -- revogar --id <licença>` + `npm run build:dist` | — |
| Checar se o servidor está no ar | abrir `https://<seu servidor>/v1/saude` | — |

Mensagens de erro dos comandos: `401` = token errado ou ausente; `404` em todos os comandos = `ADMIN_TOKEN` não configurado no servidor; `429` = muitos pedidos, espere um minuto.
