'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Licenca = require('../js/licenca.js');
const { criarParDeChaves, gravarChavePublicaNoCodigo, emitir } = require('../scripts/licenca.js');

const par = criarParDeChaves();
const outro = criarParDeChaves();
const op = { chavePublica: par.publicaJwk, hoje: '2026-11-29' };

test('licença: chave emitida com a chave privada é aceita e traz titular, plano e validade', async () => {
    const chave = emitir(par.privadaPem, { titular: 'Silva Instalações Elétricas', documento: '11.222.333/0001-81', plano: 'escritorio', validade: '2027-11-30', id: '42', emissao: '2026-11-29' });
    assert.match(chave, /^PROEL1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$/);
    const r = await Licenca.verificar(chave, op);
    assert.deepEqual(r, { valida: true, motivo: null, emTolerancia: false, licenca: { id: '42', titular: 'Silva Instalações Elétricas', documento: '11.222.333/0001-81', plano: 'escritorio', nomePlano: 'Escritório', emissao: '2026-11-29', validade: '2027-11-30', computadores: 5 } });
    // a conferência síncrona (usada a cada saída) dá o mesmo resultado
    assert.deepEqual(Licenca.verificarSincrono(chave, op), r);
    // espaços e quebras de linha do e-mail não atrapalham
    assert.equal((await Licenca.verificar(chave.slice(0, 40) + '\n ' + chave.slice(40), op)).valida, true);
});

test('licença: recusa chave alterada, de outra chave privada, vencida ou mal formada', async () => {
    const chave = emitir(par.privadaPem, { titular: 'Ana', plano: 'profissional', validade: '2026-12-31' });
    const [pre, dados, sig] = chave.split('.');
    const dadosAlterados = Licenca.bytesParaB64url(new TextEncoder().encode(JSON.stringify(Object.assign(JSON.parse(new TextDecoder().decode(Licenca.b64urlParaBytes(dados))), { x: '2099-12-31' }))));
    assert.match((await Licenca.verificar(`${pre}.${dadosAlterados}.${sig}`, op)).motivo, /Assinatura inválida/);
    assert.match((await Licenca.verificar(emitir(outro.privadaPem, { titular: 'Ana', plano: 'profissional' }), op)).motivo, /Assinatura inválida/);
    // validade com tolerância de 7 dias (relógio errado): no 7º dia ainda vale, com aviso; no 8º, não
    const tolerancia = await Licenca.verificar(chave, { chavePublica: par.publicaJwk, hoje: '2027-01-07' });
    assert.deepEqual([tolerancia.valida, tolerancia.emTolerancia], [true, true]);
    assert.match(tolerancia.motivo, /renove em até 7 dias/);
    const vencida = await Licenca.verificar(chave, { chavePublica: par.publicaJwk, hoje: '2027-01-08' });
    assert.equal(vencida.valida, false);
    assert.match(vencida.motivo, /vencida em 31\/12\/2026/);
    assert.equal(Licenca.verificarSincrono(chave, { chavePublica: par.publicaJwk, hoje: '2027-01-08' }).valida, false);
    assert.match((await Licenca.verificar('abc', op)).motivo, /Formato de chave inválido/);
    assert.match((await Licenca.verificar(chave, { hoje: '2026-11-29' })).motivo, /não foi configurado/, 'sem chave pública no app');
    assert.throws(() => emitir(par.privadaPem, { titular: 'Ana', plano: 'gratuito' }), /Plano inválido/);
    assert.throws(() => emitir(par.privadaPem, { titular: ' ', plano: 'profissional' }), /titular/);
});

test('licença: o emissor grava a chave pública no código de js/licenca.js (formato que o app lê)', () => {
    const fs = require('fs');
    const codigo = fs.readFileSync(require.resolve('../js/licenca.js'), 'utf8');
    const novo = gravarChavePublicaNoCodigo(codigo, par.publicaJwk);
    const linha = novo.match(/const CHAVE_PUBLICA_JSON = '([^']*)';/)[1];
    assert.deepEqual(JSON.parse(linha), par.publicaJwk);
    assert.deepEqual(Object.keys(JSON.parse(linha)), ['kty', 'crv', 'x', 'y']);
    // o repositório não traz chave pública de produção nem a privada
    assert.equal(Licenca.chavePublicaConfigurada(), false, 'a chave pública é do fornecedor: criada por npm run licenca -- criar-chaves');
    assert.ok(fs.readFileSync(require.resolve('../.gitignore'), 'utf8').includes('licenca-chave-privada.pem'));
});

test('licença: a conferência sem Web Crypto (páginas sem HTTPS) dá o mesmo resultado', async () => {
    const crypto = require('crypto');
    for (const t of ['', 'abc', 'PRO-ELÉTRICA', 'x'.repeat(55), 'y'.repeat(64), 'z'.repeat(1000)]) {
        assert.equal(Buffer.from(Licenca.sha256(new TextEncoder().encode(t))).toString('hex'), crypto.createHash('sha256').update(t).digest('hex'), `sha256 de ${t.length} caracteres`);
    }
    const semWebCrypto = Object.assign({}, op, { subtle: null });
    for (let i = 0; i < 5; i++) {
        const chave = emitir(par.privadaPem, { titular: `Cliente ${i}`, plano: 'profissional', id: String(i) });
        assert.equal((await Licenca.verificar(chave, semWebCrypto)).valida, true, `chave ${i}`);
        const [pre, dados, sig] = chave.split('.');
        const sigAlterada = sig.slice(0, 10) + (sig[10] === 'A' ? 'B' : 'A') + sig.slice(11);
        assert.equal((await Licenca.verificar(`${pre}.${dados}.${sigAlterada}`, semWebCrypto)).valida, false, `assinatura alterada ${i}`);
    }
    assert.equal((await Licenca.verificar(emitir(outro.privadaPem, { titular: 'X', plano: 'profissional' }), semWebCrypto)).valida, false);
});

test('licença: número obrigatório (gerado se não vier) e lista de revogadas', async () => {
    const semId = emitir(par.privadaPem, { titular: 'Ana', plano: 'profissional', emissao: '2026-11-29' });
    const { licenca } = await Licenca.verificar(semId, op);
    assert.match(licenca.id, /^20261129-[A-Z0-9]{5}$/);
    const revogada = await Licenca.verificar(semId, Object.assign({}, op, { revogadas: [licenca.id] }));
    assert.equal(revogada.valida, false);
    assert.match(revogada.motivo, new RegExp(`licença nº ${licenca.id} foi revogada`));
    assert.equal(Licenca.verificarSincrono(semId, Object.assign({}, op, { revogadas: [licenca.id] })).valida, false);
    assert.throws(() => emitir(par.privadaPem, { titular: 'Ana', plano: 'profissional', id: 'com espaço' }), /Número da licença/);
    // o emissor acrescenta à lista embutida no app
    const { revogarNoCodigo } = require('../scripts/licenca.js');
    const codigo = "const LICENCAS_REVOGADAS = Object.freeze([]);";
    const um = revogarNoCodigo(codigo, 'L-1');
    assert.equal(um, "const LICENCAS_REVOGADAS = Object.freeze(['L-1']);");
    assert.equal(revogarNoCodigo(revogarNoCodigo(um, 'L-2'), 'L-1'), "const LICENCAS_REVOGADAS = Object.freeze(['L-1', 'L-2']);");
    assert.ok(Array.isArray(Licenca.LICENCAS_REVOGADAS));
});

test('origem autorizada: domínios da lista e sempre local, rede local e app instalado', () => {
    const lista = ['app.proeletrica.com.br', 'proeletrica.net'];
    const ok = (hostname, extra) => Licenca.origemAutorizada(Object.assign({ hostname, protocolo: 'https:' }, extra), lista).autorizada;
    assert.equal(Licenca.origemAutorizada({ hostname: 'pirata.com' }, []).autorizada, true, 'lista vazia: verificação desligada');
    for (const h of ['app.proeletrica.com.br', 'proeletrica.net', 'www.proeletrica.net', 'localhost', '127.0.0.1', '127.0.1.5', '192.168.0.12', '10.1.2.3',
        '172.16.5.4', '172.31.255.1', '169.254.10.10', '[::1]', 'fd12:3456::1', 'escritorio.local']) assert.equal(ok(h), true, h);
    for (const h of ['pirata.com', 'proeletrica.net.pirata.com', 'xproeletrica.net', '172.32.0.1', '8.8.8.8', '192.169.1.1', '']) assert.equal(ok(h), false, h);
    assert.equal(ok('pirata.com', { instalado: true }), true, 'app instalado (PWA)');
    assert.equal(ok('', { protocolo: 'file:' }), true, 'arquivo local');
    assert.match(Licenca.origemAutorizada({ hostname: 'pirata.com' }, lista).motivo, /pirata\.com/);
});
