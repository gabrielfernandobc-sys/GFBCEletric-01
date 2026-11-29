/* =============================================================================
   EMISSOR DE LICENÇAS DO PRO-ELÉTRICA CAD — npm run licenca -- <comando>
   -----------------------------------------------------------------------------
   1) Uma vez, no SEU computador:
        npm run licenca -- criar-chaves
      Cria a chave privada (licenca-chave-privada.pem, fora do controle de versão)
      e grava a chave pública em js/licenca.js. Guarde a chave privada com
      cuidado (cópia em local seguro): sem ela não dá para emitir licenças, e
      quem a tiver emite licenças em seu nome. Depois faça o commit de js/licenca.js.
   2) A cada venda:
        npm run licenca -- emitir --titular "Fulano de Tal" [--documento 000.000.000-00]
                                  [--plano profissional|escritorio] [--validade 2027-12-31] [--id 123]
      Mostra a chave para enviar ao cliente (sem --validade, a licença não vence).
   3) Para conferir uma chave:
        npm run licenca -- conferir PROEL1.xxxx.yyyy
   Opção --chave-privada <arquivo> usa outro arquivo de chave privada.
   ============================================================================= */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Licenca = require('../js/licenca.js');

const RAIZ = path.join(__dirname, '..');
const ARQUIVO_LICENCA_JS = path.join(RAIZ, 'js', 'licenca.js');
const CHAVE_PRIVADA_PADRAO = path.join(RAIZ, 'licenca-chave-privada.pem');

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
        const par = criarParDeChaves();
        fs.writeFileSync(arquivoPrivada, par.privadaPem, { mode: 0o600 });
        fs.writeFileSync(ARQUIVO_LICENCA_JS, gravarChavePublicaNoCodigo(fs.readFileSync(ARQUIVO_LICENCA_JS, 'utf8'), par.publicaJwk));
        console.log(`Chave privada: ${arquivoPrivada}\n  GUARDE COM CUIDADO e não compartilhe (o arquivo está no .gitignore).`);
        console.log('Chave pública gravada em js/licenca.js: faça o commit dela e gere o pacote (npm run build:dist).');
        return;
    }
    if (comando === 'emitir') {
        if (!fs.existsSync(arquivoPrivada)) throw new Error(`Chave privada não encontrada (${arquivoPrivada}). Rode antes: npm run licenca -- criar-chaves`);
        const chave = emitir(fs.readFileSync(arquivoPrivada, 'utf8'), { titular: op.titular, documento: op.documento, plano: op.plano || 'profissional', validade: op.validade, id: op.id });
        const conferida = await Licenca.verificar(chave);
        if (!conferida.valida) throw new Error(`A chave emitida não confere com a chave pública de js/licenca.js (${conferida.motivo}). A chave privada é a mesma que gerou a pública?`);
        console.log(chave);
        return;
    }
    if (comando === 'conferir') {
        const r = await Licenca.verificar((op._ || [])[0] || '');
        console.log(JSON.stringify(r, null, 2));
        if (!r.valida) process.exitCode = 1;
        return;
    }
    console.log('Comandos: criar-chaves | emitir --titular "Nome" [--documento X] [--plano profissional|escritorio] [--validade AAAA-MM-DD] [--id N] | conferir <chave>');
}

if (require.main === module) principal(process.argv.slice(2)).catch(e => { console.error('Erro:', e.message); process.exitCode = 1; });

module.exports = { criarParDeChaves, gravarChavePublicaNoCodigo, emitir };
