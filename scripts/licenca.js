/* =============================================================================
   EMISSOR DE LICENÇAS DO PRO-ELÉTRICA CAD — npm run licenca -- <comando>
   -----------------------------------------------------------------------------
   1) Uma vez, no SEU computador:
        npm run licenca -- criar-chaves
      Cria a chave privada (licenca-chave-privada.pem, fora do controle de versão)
      e grava a chave pública em js/licenca.js. Guarde a chave privada com
      cuidado (cópia em local seguro): sem ela não dá para emitir licenças, e
      quem a tiver emite licenças em seu nome. Depois faça o commit de js/licenca.js.
      Ativação online com limite de computadores (opcional, servidor_ativacao/):
        npm run licenca -- criar-chaves-ativacao [--chave-privada-ativacao <arquivo>]
      Cria a chave privada do SERVIDOR de ativação (ativacao-chave-privada.pem, fora do
      controle de versão; vai só para o servidor) e grava a chave pública em js/licenca.js.
   2) A cada venda:
        npm run licenca -- emitir --titular "Fulano de Tal" [--documento 000.000.000-00]
                                  [--plano profissional|escritorio] [--validade 2027-12-31] [--id 123]
                                  [--computadores 3]
      Mostra a chave para enviar ao cliente (sem --validade, a licença não vence; sem
      --computadores, vale o padrão do plano: Profissional 2, Escritório 5).
   3) Para conferir uma chave:
        npm run licenca -- conferir PROEL1.xxxx.yyyy
   4) Chave vazada ou venda estornada (vale nas próximas versões do app):
        npm run licenca -- revogar --id 20261129-ABCDE
   NUNCA faça commit da chave privada: o .gitignore a bloqueia, o CI falha se
   encontrar uma chave privada versionada (npm run verificar:segredos) e este
   script se recusa a gravá-la numa pasta acompanhada pelo git.
   Opção --chave-privada <arquivo> usa outro arquivo de chave privada.
   ============================================================================= */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const Licenca = require('../js/licenca.js');

const RAIZ = path.join(__dirname, '..');
const ARQUIVO_LICENCA_JS = path.join(RAIZ, 'js', 'licenca.js');
const CHAVE_PRIVADA_PADRAO = path.join(RAIZ, 'licenca-chave-privada.pem');
const CHAVE_PRIVADA_ATIVACAO_PADRAO = path.join(RAIZ, 'ativacao-chave-privada.pem');

/** Par de chaves P-256: { privadaPem, publicaJwk } com o JWK em ordem fixa (kty, crv, x, y). */
function criarParDeChaves() {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwk = publicKey.export({ format: 'jwk' });
    return { privadaPem: privateKey.export({ type: 'pkcs8', format: 'pem' }), publicaJwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y } };
}

/** Texto de js/licenca.js com a chave pública trocada. */
function gravarChavePublicaNoCodigo(codigo, jwk) {
    const re = /const CHAVE_PUBLICA_JSON = '[^']*';/;
    if (!re.test(codigo)) throw new Error('js/licenca.js: linha CHAVE_PUBLICA_JSON não encontrada.');
    return codigo.replace(re, `const CHAVE_PUBLICA_JSON = '${JSON.stringify({ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y })}';`);
}

/** Texto de js/licenca.js com a chave pública da ativação online trocada. */
function gravarChaveAtivacaoNoCodigo(codigo, jwk) {
    const re = /const CHAVE_PUBLICA_ATIVACAO_JSON = '[^']*';/;
    if (!re.test(codigo)) throw new Error('js/licenca.js: linha CHAVE_PUBLICA_ATIVACAO_JSON não encontrada.');
    return codigo.replace(re, `const CHAVE_PUBLICA_ATIVACAO_JSON = '${JSON.stringify({ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y })}';`);
}

/** O arquivo ficaria versionado pelo git? (dentro de um repositório e não ignorado) */
function arquivoVersionavel(arquivo) {
    const pasta = path.dirname(arquivo);
    try {
        execFileSync('git', ['-C', pasta, 'rev-parse', '--is-inside-work-tree'], { stdio: 'ignore' });
    } catch (e) { return false; }                        // fora de um repositório git
    try {
        execFileSync('git', ['-C', pasta, 'check-ignore', '-q', arquivo], { stdio: 'ignore' });
        return false;                                     // ignorado pelo .gitignore
    } catch (e) { return true; }
}

/** Lista de licenças revogadas de js/licenca.js com o número acrescentado. */
function revogarNoCodigo(codigo, id) {
    const re = /const LICENCAS_REVOGADAS = Object\.freeze\(\[([^\]]*)\]\);/;
    const m = re.exec(codigo);
    if (!m) throw new Error('js/licenca.js: lista LICENCAS_REVOGADAS não encontrada.');
    if (!/^[A-Za-z0-9._-]{1,40}$/.test(id)) throw new Error('Número da licença inválido.');
    const atuais = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
    if (atuais.includes(id)) return codigo;
    const lista = [...atuais, id].map(x => `'${x}'`).join(', ');
    return codigo.replace(re, `const LICENCAS_REVOGADAS = Object.freeze([${lista}]);`);
}

/** Emite a chave de licença com a chave privada (PEM). */
function emitir(privadaPem, opcoes) {
    const dados = Licenca.montarDados(opcoes);
    const assinado = Licenca.textoParaAssinar(dados);
    const assinatura = crypto.sign('sha256', Buffer.from(assinado, 'utf8'), { key: privadaPem, dsaEncoding: 'ieee-p1363' });
    return Licenca.montarChave(assinado, new Uint8Array(assinatura));
}

function argumentos(lista) {
    const op = {};
    for (let i = 0; i < lista.length; i++) {
        if (lista[i].startsWith('--')) { op[lista[i].slice(2)] = lista[i + 1] && !lista[i + 1].startsWith('--') ? lista[++i] : true; }
        else (op._ = op._ || []).push(lista[i]);
    }
    return op;
}

async function principal(argv) {
    const [comando, ...resto] = argv;
    const op = argumentos(resto);
    const arquivoPrivada = path.resolve(op['chave-privada'] || CHAVE_PRIVADA_PADRAO);
    if (comando === 'criar-chaves') {
        if (fs.existsSync(arquivoPrivada) && !op.substituir) {
            throw new Error(`${arquivoPrivada} já existe. Para trocar de chave (as licenças já emitidas deixam de valer), use --substituir.`);
        }
        if (arquivoVersionavel(arquivoPrivada)) {
            throw new Error(`${arquivoPrivada} ficaria dentro do repositório sem estar no .gitignore. Use --chave-privada com um caminho fora do repositório (ex.: na sua pasta pessoal).`);
        }
        const par = criarParDeChaves();
        fs.writeFileSync(arquivoPrivada, par.privadaPem, { mode: 0o600 });
        fs.writeFileSync(ARQUIVO_LICENCA_JS, gravarChavePublicaNoCodigo(fs.readFileSync(ARQUIVO_LICENCA_JS, 'utf8'), par.publicaJwk));
        console.log(`Chave privada: ${arquivoPrivada}`);
        console.log('  ATENÇÃO: guarde uma cópia em local seguro (pen drive, cofre de senhas) e NUNCA a envie por e-mail,');
        console.log('  chat ou commit. Quem tiver este arquivo emite licenças em seu nome; sem ele, você não emite mais.');
        console.log('Chave pública gravada em js/licenca.js: faça o commit dela e gere o pacote (npm run build:dist).');
        return;
    }
    if (comando === 'criar-chaves-ativacao') {
        const arquivo = path.resolve(op['chave-privada-ativacao'] && op['chave-privada-ativacao'] !== true ? op['chave-privada-ativacao'] : CHAVE_PRIVADA_ATIVACAO_PADRAO);
        if (fs.existsSync(arquivo) && !op.substituir) {
            throw new Error(`${arquivo} já existe. Para trocar (todos os computadores precisam ativar de novo), use --substituir.`);
        }
        if (arquivoVersionavel(arquivo)) {
            throw new Error(`${arquivo} ficaria dentro do repositório sem estar no .gitignore. Use --chave-privada-ativacao com um caminho fora do repositório.`);
        }
        const par = criarParDeChaves();
        fs.writeFileSync(arquivo, par.privadaPem, { mode: 0o600 });
        fs.writeFileSync(ARQUIVO_LICENCA_JS, gravarChaveAtivacaoNoCodigo(fs.readFileSync(ARQUIVO_LICENCA_JS, 'utf8'), par.publicaJwk));
        console.log(`Chave privada do servidor de ativação: ${arquivo}`);
        console.log('  Ela vai SÓ para o servidor (variável CHAVE_PRIVADA_ATIVACAO_ARQUIVO ou CHAVE_PRIVADA_ATIVACAO; veja servidor_ativacao/LEIA-ME.md).');
        console.log('  Nunca a envie por e-mail, chat ou commit: quem a tiver ativa computadores sem limite.');
        console.log('Chave pública gravada em js/licenca.js. Configure também SERVIDOR_ATIVACAO em js/produto.js,');
        console.log('faça o commit e gere o pacote (npm run build:dist).');
        return;
    }
    if (comando === 'emitir') {
        if (!fs.existsSync(arquivoPrivada)) throw new Error(`Chave privada não encontrada (${arquivoPrivada}). Rode antes: npm run licenca -- criar-chaves`);
        const chave = emitir(fs.readFileSync(arquivoPrivada, 'utf8'), { titular: op.titular, documento: op.documento, plano: op.plano || 'profissional', validade: op.validade, id: op.id, computadores: op.computadores });
        const conferida = await Licenca.verificar(chave);
        if (!conferida.valida) throw new Error(`A chave emitida não confere com a chave pública de js/licenca.js (${conferida.motivo}). A chave privada é a mesma que gerou a pública?`);
        console.log(chave);
        return;
    }
    if (comando === 'revogar') {
        if (!op.id || op.id === true) throw new Error('Informe o número: npm run licenca -- revogar --id 20261129-ABCDE');
        fs.writeFileSync(ARQUIVO_LICENCA_JS, revogarNoCodigo(fs.readFileSync(ARQUIVO_LICENCA_JS, 'utf8'), String(op.id)));
        console.log(`Licença ${op.id} revogada em js/licenca.js: faça o commit e publique a nova versão (npm run build:dist).`);
        return;
    }
    if (comando === 'conferir') {
        const r = await Licenca.verificar((op._ || [])[0] || '');
        console.log(JSON.stringify(r, null, 2));
        if (!r.valida) process.exitCode = 1;
        return;
    }
    console.log('Comandos: criar-chaves | criar-chaves-ativacao | emitir --titular "Nome" [--documento X] [--plano profissional|escritorio] [--validade AAAA-MM-DD] [--id N] [--computadores N] | conferir <chave> | revogar --id N');
}

if (require.main === module) principal(process.argv.slice(2)).catch(e => { console.error('Erro:', e.message); process.exitCode = 1; });

/** Comandos aceitos (o teste do GUIA-DO-ADMINISTRADOR.md confere que todo comando citado existe). */
const COMANDOS = Object.freeze(['criar-chaves', 'criar-chaves-ativacao', 'emitir', 'conferir', 'revogar']);

module.exports = { COMANDOS, criarParDeChaves, gravarChavePublicaNoCodigo, gravarChaveAtivacaoNoCodigo, emitir, revogarNoCodigo, arquivoVersionavel };
