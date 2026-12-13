'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Licenca = require('../js/licenca.js');
const { criarParDeChaves, emitir, gravarChaveAtivacaoNoCodigo } = require('../scripts/licenca.js');
const { criarServico, referencia, limparNome } = require('../servidor_ativacao/regras.js');
const { armazenamentoNaMemoria, armazenamentoEmArquivo, registrarEvento, dadosVazios, MAXIMO_EVENTOS } = require('../servidor_ativacao/armazenamento.js');
const { criarAplicacao, criarServidorHttp, lerConfiguracao, conferirParDeChaves } = require('../servidor_ativacao/servidor.js');

const licencas = criarParDeChaves();
const ativacao = criarParDeChaves();
const ID_A = 'computadorA-0123456789';
const ID_B = 'computadorB-0123456789';
const ID_C = 'computadorC-0123456789';

function montar(extra) {
    let agora = new Date('2026-11-29T12:00:00Z');
    const armazenamento = armazenamentoNaMemoria();
    const servico = criarServico(Object.assign({ armazenamento, chavePrivadaAtivacao: ativacao.privadaPem, chavePublicaLicenca: licencas.publicaJwk, agora: () => agora }, extra || {}));
    return { servico, armazenamento, avancar: dias => { agora = new Date(agora.getTime() + dias * 86400000); }, hoje: () => agora.toISOString().slice(0, 10) };
}
const chave = (op) => emitir(licencas.privadaPem, Object.assign({ titular: 'Silva Instalações', plano: 'profissional', id: 'L-1' }, op || {}));
const conferir = (token, dispositivoId, hoje, licencaId) => Licenca.verificarAtivacaoSincrona(token, { chavePublicaAtivacao: ativacao.publicaJwk, licencaId: licencaId || 'L-1', dispositivoId, hoje });

test('ativação: comprovante PROAT1 amarrado à licença e ao computador, válido 30 dias + 7 de tolerância', () => {
    const d = Licenca.montarDadosAtivacao({ licencaId: 'L-1', dispositivoId: ID_A, emissao: '2026-11-29' });
    assert.deepEqual(d, { v: 1, l: 'L-1', d: ID_A, e: '2026-11-29', x: '2026-12-29' });
    assert.throws(() => Licenca.montarDadosAtivacao({ licencaId: 'L 1', dispositivoId: ID_A }), /licença inválido/);
    assert.throws(() => Licenca.montarDadosAtivacao({ licencaId: 'L-1', dispositivoId: 'curto' }), /computador inválido/);
    const { servico } = montar();
    return servico.ativar({ chave: chave(), dispositivo: { id: ID_A, nome: 'Escritório' } }).then(r => {
        assert.equal(r.status, 200);
        assert.match(r.corpo.token, /^PROAT1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$/);
        const ok = conferir(r.corpo.token, ID_A, '2026-11-29');
        assert.deepEqual([ok.valida, ok.renovar, ok.ativacao.expira, ok.ativacao.renovarEm], [true, false, '2026-12-29', '2026-12-14']);
        assert.equal(conferir(r.corpo.token, ID_A, '2026-12-14').renovar, true, 'na metade do prazo o app renova');
        const tolerancia = conferir(r.corpo.token, ID_A, '2027-01-05');
        assert.deepEqual([tolerancia.valida, /renovar/.test(tolerancia.motivo)], [true, true]);
        const vencida = conferir(r.corpo.token, ID_A, '2027-01-06');
        assert.equal(vencida.valida, false);
        assert.match(vencida.motivo, /venceu em 29\/12\/2026: conecte-se à internet/);
        assert.match(conferir(r.corpo.token, ID_B, '2026-11-29').motivo, /de outro computador/, 'copiar só o comprovante para outro computador não serve');
        assert.match(conferir(r.corpo.token, ID_A, '2026-11-29', 'L-2').motivo, /de outra licença/);
        const [pre, dados, sig] = r.corpo.token.split('.');
        const alterado = Licenca.bytesParaB64url(new TextEncoder().encode(JSON.stringify(Object.assign(JSON.parse(new TextDecoder().decode(Licenca.b64urlParaBytes(dados))), { x: '2099-12-31' }))));
        assert.match(conferir(`${pre}.${alterado}.${sig}`, ID_A, '2026-11-29').motivo, /assinatura inválida/);
        assert.match(Licenca.verificarAtivacaoSincrona(r.corpo.token, { chavePublicaAtivacao: criarParDeChaves().publicaJwk, licencaId: 'L-1', dispositivoId: ID_A }).motivo, /assinatura inválida/);
        assert.match(conferir('', ID_A).motivo, /ainda não foi ativado/);
        assert.match(conferir('PROEL1.abc.def', ID_A).motivo, /Comprovante de ativação inválido/);
        assert.match(Licenca.verificarAtivacaoSincrona(r.corpo.token, { licencaId: 'L-1', dispositivoId: ID_A }).motivo, /não foi configurada/, 'sem chave pública da ativação no app');
    });
});

test('ativação: limite de computadores da chave (ou do plano), renovação sem ocupar vaga e troca com limite', async () => {
    const { servico } = montar({ trocasPor30Dias: 2 });
    const k = chave();
    assert.equal(Licenca.decodificar(k).dados.m, undefined, 'sem --computadores: vale o padrão do plano');
    assert.equal((await Licenca.verificar(k, { chavePublica: licencas.publicaJwk })).licenca.computadores, 2);
    const a = await servico.ativar({ chave: k, dispositivo: { id: ID_A, nome: 'Escritório <b>' } });
    const b = await servico.ativar({ chave: k, dispositivo: { id: ID_B, nome: 'Notebook' } });
    assert.deepEqual([a.status, b.status, b.corpo.usados, b.corpo.limite], [200, 200, 2, 2]);
    assert.equal(a.corpo.dispositivos[0].nome, 'Escritório b', 'o nome é limpo');
    // o terceiro computador esbarra no limite e recebe a lista (sem os identificadores, só referências)
    const c = await servico.ativar({ chave: k, dispositivo: { id: ID_C, nome: 'Casa' } });
    assert.equal(c.status, 409);
    assert.equal(c.corpo.erro, 'limite');
    assert.match(c.corpo.mensagem, /já está ativada em 2 de 2 computadores/);
    assert.deepEqual(c.corpo.dispositivos.map(d => [d.nome, d.este]), [['Escritório b', false], ['Notebook', false]]);
    assert.ok(!JSON.stringify(c.corpo).includes(ID_A), 'a lista não expõe o identificador dos outros computadores');
    assert.equal(c.corpo.dispositivos[0].ref, referencia('L-1', ID_A));
    // o mesmo computador de novo só renova (não ocupa outra vaga) e pode trocar o nome
    const renovado = await servico.ativar({ chave: k, dispositivo: { id: ID_A, nome: 'Escritório 2' }, renovacao: true });
    assert.deepEqual([renovado.status, renovado.corpo.usados, renovado.corpo.dispositivos.find(d => d.este).nome], [200, 2, 'Escritório 2']);
    // o terceiro toma a vaga do notebook (troca 1 de 2)
    const troca = await servico.ativar({ chave: k, dispositivo: { id: ID_C, nome: 'Casa' }, substituir: referencia('L-1', ID_B) });
    assert.deepEqual([troca.status, troca.corpo.usados, troca.corpo.trocasRestantes], [200, 2, 1]);
    // o notebook desativado: a renovação silenciosa não o reativa (só a ativação pedida pelo usuário)
    const semVaga = await servico.ativar({ chave: k, dispositivo: { id: ID_B }, renovacao: true });
    assert.deepEqual([semVaga.status, semVaga.corpo.erro], [404, 'nao_ativado']);
    // desativar o próprio computador (troca 2 de 2) e depois esgotar as trocas
    const desativado = await servico.desativar({ chave: k, dispositivo: { id: ID_C } });
    assert.deepEqual([desativado.status, desativado.corpo.usados, desativado.corpo.trocasRestantes], [200, 1, 0]);
    assert.equal((await servico.desativar({ chave: k, dispositivo: { id: ID_C } })).status, 404);
    await servico.ativar({ chave: k, dispositivo: { id: ID_B } });
    const esgotado = await servico.desativar({ chave: k, ref: referencia('L-1', ID_A) });
    assert.deepEqual([esgotado.status, esgotado.corpo.erro], [409, 'trocas']);
    assert.match(esgotado.corpo.mensagem, /Limite de 2 trocas de computador em 30 dias/);
    // limite vindo da chave
    const k5 = chave({ id: 'L-5', computadores: 5 });
    for (let i = 0; i < 5; i++) assert.equal((await servico.ativar({ chave: k5, dispositivo: { id: `maquina-${i}-abcdef` } })).status, 200);
    assert.equal((await servico.ativar({ chave: k5, dispositivo: { id: 'maquina-6-abcdef' } })).status, 409);
    assert.throws(() => emitir(licencas.privadaPem, { titular: 'X', plano: 'profissional', computadores: 0 }), /Computadores/);
});

test('ativação: recusa chave falsa, vencida ou revogada; libera a vaga de computador sem uso há 37 dias', async () => {
    const { servico, avancar, armazenamento } = montar();
    const k = chave();
    const falsa = emitir(criarParDeChaves().privadaPem, { titular: 'Pirata', plano: 'escritorio', id: 'L-1' });
    const r1 = await servico.ativar({ chave: falsa, dispositivo: { id: ID_A } });
    assert.deepEqual([r1.status, r1.corpo.erro], [403, 'licenca_invalida']);
    assert.match(r1.corpo.mensagem, /Assinatura inválida/);
    assert.equal((await servico.ativar({ chave: k, dispositivo: { id: 'x' } })).status, 400);
    assert.equal((await servico.ativar({ dispositivo: { id: ID_A } })).status, 400);
    const vencida = await servico.ativar({ chave: chave({ id: 'L-V', validade: '2026-11-01' }), dispositivo: { id: ID_A } });
    assert.match(vencida.corpo.mensagem, /vencida em 01\/11\/2026/);
    // revogada pelo suporte: não ativa nem renova
    await servico.ativar({ chave: k, dispositivo: { id: ID_A } });
    await servico.admin.revogar('L-1');
    const revogada = await servico.ativar({ chave: k, dispositivo: { id: ID_A }, renovacao: true });
    assert.deepEqual([revogada.status, revogada.corpo.erro], [403, 'revogada']);
    await servico.admin.reativar('L-1');
    assert.equal((await servico.ativar({ chave: k, dispositivo: { id: ID_B } })).status, 200);
    // A some (computador perdido, navegador limpo): 37 dias sem renovar liberam a vaga sem gastar troca
    avancar(20);
    assert.equal((await servico.ativar({ chave: k, dispositivo: { id: ID_B }, renovacao: true })).status, 200);
    avancar(18);
    const s = await servico.situacao({ chave: k, dispositivo: { id: ID_B } });
    assert.deepEqual([s.corpo.usados, s.corpo.trocasRestantes, s.corpo.dispositivos[0].este], [1, 3, true]);
    assert.ok(armazenamento.dados.eventos.some(e => e.tipo === 'vaga-liberada-sem-uso' && e.ref === referencia('L-1', ID_A)));
    // quando A reaparece, a renovação automática o devolve (havendo vaga): ele não foi desativado por ninguém
    const volta = await servico.ativar({ chave: k, dispositivo: { id: ID_A }, renovacao: true });
    assert.deepEqual([volta.status, volta.corpo.usados], [200, 2]);
    // privacidade: guarda o identificador aleatório e datas, nunca a chave de licença
    assert.ok(!JSON.stringify(armazenamento.dados).includes(k.split('.')[2]));
});

test('ativação: suporte lista, libera, muda o limite e aponta renovações suspeitas', async () => {
    const { servico } = montar();
    const k = chave();
    await servico.ativar({ chave: k, dispositivo: { id: ID_A, nome: 'A' } });
    for (let i = 0; i < 9; i++) await servico.ativar({ chave: k, dispositivo: { id: ID_A }, renovacao: true });
    const lista = await servico.admin.listar();
    assert.deepEqual(lista.corpo.licencas.map(l => [l.id, l.usados, l.limite, l.titular]), [['L-1', 1, 2, 'Silva Instalações']]);
    const ver = await servico.admin.ver('L-1');
    assert.equal(ver.corpo.dispositivos[0].suspeito, true, '10 renovações em 30 dias: comprovante copiado?');
    assert.ok(ver.corpo.eventos.length >= 10);
    assert.equal((await servico.admin.ver('nada')).status, 404);
    assert.equal((await servico.admin.limite('L-1', { computadores: 1 })).corpo.limite, 1);
    assert.equal((await servico.ativar({ chave: k, dispositivo: { id: ID_B } })).status, 409);
    assert.equal((await servico.admin.limite('L-1', { computadores: 0 })).status, 400);
    assert.equal((await servico.admin.limite('L-1', { computadores: null })).corpo.limite, 2);
    const liberado = await servico.admin.liberar('L-1', {});
    assert.deepEqual([liberado.corpo.usados, liberado.corpo.trocasNos30Dias], [0, 0]);
    assert.equal(limparNome('  '), 'Computador sem nome');
});

test('ativação: armazenamento em arquivo com escrita atômica e eventos limitados', async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'ativacao-'));
    try {
        const arquivo = path.join(pasta, 'sub', 'ativacoes.json');
        const a = armazenamentoEmArquivo(arquivo);
        const servico = criarServico({ armazenamento: a, chavePrivadaAtivacao: ativacao.privadaPem, chavePublicaLicenca: licencas.publicaJwk });
        await Promise.all([servico.ativar({ chave: chave(), dispositivo: { id: ID_A } }), servico.ativar({ chave: chave(), dispositivo: { id: ID_B } })]);
        const relido = armazenamentoEmArquivo(arquivo);
        assert.equal(relido.dados.licencas['L-1'].dispositivos.length, 2);
        assert.deepEqual(fs.readdirSync(path.dirname(arquivo)), ['ativacoes.json'], 'sem temporário esquecido');
        fs.writeFileSync(arquivo, '{quebrado');
        assert.throws(() => armazenamentoEmArquivo(arquivo), /não é um JSON válido/);
        const d = dadosVazios();
        for (let i = 0; i < MAXIMO_EVENTOS + 10; i++) registrarEvento(d, { i });
        assert.deepEqual([d.eventos.length, d.eventos[0].i], [MAXIMO_EVENTOS, 10]);
    } finally {
        fs.rmSync(pasta, { recursive: true, force: true });
    }
    assert.throws(() => criarServico({ armazenamento: armazenamentoNaMemoria(), chavePublicaLicenca: licencas.publicaJwk }), /Chave privada de ativação não configurada/);
    assert.throws(() => criarServico({ armazenamento: armazenamentoNaMemoria(), chavePrivadaAtivacao: ativacao.privadaPem }), /Chave pública das licenças/);
});

test('ativação: servidor HTTP com CORS, limite de corpo, limite de pedidos por IP e suporte com token', async () => {
    const { servico } = montar();
    const adminToken = 'token-de-suporte-com-mais-de-24-caracteres';
    const app = criarAplicacao({ servico, adminToken, limitePorMinuto: 12 });
    const servidor = criarServidorHttp(app, {});
    await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${servidor.address().port}`;
    try {
        const saude = await fetch(`${base}/v1/saude`);
        assert.equal(saude.status, 200);
        assert.equal(saude.headers.get('access-control-allow-origin'), '*');
        assert.equal(saude.headers.get('cache-control'), 'no-store');
        assert.equal((await saude.json()).ok, true);
        const pre = await fetch(`${base}/v1/ativar`, { method: 'OPTIONS', headers: { Origin: 'http://192.168.0.10:8000', 'Access-Control-Request-Method': 'POST' } });
        assert.deepEqual([pre.status, pre.headers.get('access-control-allow-methods')], [204, 'GET, POST, OPTIONS']);
        // o app manda text/plain (pedido simples, sem pré-verificação CORS); o servidor lê o JSON assim mesmo
        const r = await fetch(`${base}/v1/ativar`, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ chave: chave(), dispositivo: { id: ID_A, nome: 'A' } }) });
        assert.equal(r.status, 200);
        assert.equal(conferir((await r.json()).token, ID_A, '2026-11-29').valida, true);
        assert.equal((await fetch(`${base}/v1/ativar`, { method: 'POST', body: 'não é json' })).status, 400);
        assert.equal((await fetch(`${base}/v1/ativar`)).status, 405);
        assert.equal((await fetch(`${base}/v1/outra`)).status, 404);
        const grande = await fetch(`${base}/v1/ativar`, { method: 'POST', body: 'x'.repeat(9000) });
        assert.equal(grande.status, 413);
        // suporte: sem token / token errado / token certo
        assert.equal((await fetch(`${base}/v1/admin/licencas`)).status, 401);
        assert.equal((await fetch(`${base}/v1/admin/licencas`, { headers: { Authorization: 'Bearer errado' } })).status, 401);
        const lista = await fetch(`${base}/v1/admin/licencas`, { headers: { Authorization: `Bearer ${adminToken}` } });
        assert.deepEqual((await lista.json()).licencas.map(l => l.id), ['L-1']);
        const limite = await fetch(`${base}/v1/admin/licencas/L-1/limite`, { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` }, body: JSON.stringify({ computadores: 3 }) });
        assert.equal((await limite.json()).limite, 3);
        // passou de 12 pedidos no minuto: 429 com Retry-After
        let ultimo;
        for (let i = 0; i < 5; i++) ultimo = await fetch(`${base}/v1/saude`);
        assert.equal(ultimo.status, 429);
        assert.ok(Number(ultimo.headers.get('retry-after')) >= 1);
    } finally {
        await new Promise(ok => servidor.close(ok));
    }
    // sem ADMIN_TOKEN as rotas de suporte nem existem
    const semAdmin = criarAplicacao({ servico });
    assert.equal((await semAdmin.responder({ metodo: 'GET', caminho: '/v1/admin/licencas', ip: '1' })).status, 404);
});

test('ativação: configuração do servidor, par de chaves e gravação da chave pública no app', () => {
    const cfg = lerConfiguracao({ CHAVE_PRIVADA_ATIVACAO: ativacao.privadaPem.replace(/\n/g, '\\n'), PORT: '9000', TRUST_PROXY: '1', TROCAS_POR_30_DIAS: '0' });
    assert.deepEqual([cfg.porta, cfg.host, cfg.trustProxy, cfg.trocasPor30Dias, cfg.chavePrivadaAtivacao], [9000, '127.0.0.1', true, 0, ativacao.privadaPem]);
    assert.throws(() => lerConfiguracao({ ADMIN_TOKEN: 'curto' }), /ADMIN_TOKEN curto/);
    assert.throws(() => lerConfiguracao({ CHAVE_PUBLICA_LICENCA: '{x' }), /JWK/);
    const { servico } = montar();
    assert.deepEqual(conferirParDeChaves(servico, ativacao.publicaJwk), { ok: true });
    assert.equal(conferirParDeChaves(servico, criarParDeChaves().publicaJwk).ok, false);
    assert.match(conferirParDeChaves(servico, null).aviso, /não vai exigir ativação/);
    const codigo = fs.readFileSync(require.resolve('../js/licenca.js'), 'utf8');
    const novo = gravarChaveAtivacaoNoCodigo(codigo, ativacao.publicaJwk);
    assert.deepEqual(JSON.parse(novo.match(/const CHAVE_PUBLICA_ATIVACAO_JSON = '([^']*)';/)[1]), ativacao.publicaJwk);
    assert.equal(Licenca.ativacaoConfigurada(), false, 'a chave pública da ativação é do fornecedor (criar-chaves-ativacao)');
    const ignorado = fs.readFileSync(require.resolve('../.gitignore'), 'utf8');
    assert.ok(ignorado.includes('ativacao-chave-privada.pem') && ignorado.includes('servidor_ativacao/dados/'));
});

test('ativação: suporte — suspeitos em todas as licenças, anotação no "ver" e backup do arquivo de dados', async () => {
    const { servico } = montar();
    const k = chave();
    await servico.ativar({ chave: k, dispositivo: { id: ID_A, nome: 'Escritório' } });
    for (let i = 0; i < 9; i++) await servico.ativar({ chave: k, dispositivo: { id: ID_A }, renovacao: true });
    await servico.ativar({ chave: chave({ id: 'L-2' }), dispositivo: { id: ID_B, nome: 'Casa' } });
    const s = await servico.admin.suspeitos();
    assert.deepEqual(s.corpo.suspeitos.map(x => [x.licenca, x.nome, x.renovacoes30]), [['L-1', 'Escritório', 10]]);
    const anot = await servico.admin.anotacao('L-1', { texto: 'Cliente trocou de notebook em 11/2026\u0007' });
    assert.equal(anot.corpo.anotacao, 'Cliente trocou de notebook em 11/2026');
    assert.equal((await servico.admin.ver('L-1')).corpo.anotacao, 'Cliente trocou de notebook em 11/2026');
    assert.equal((await servico.admin.anotacao('L-1', { texto: '' })).corpo.anotacao, '');
    const b = await servico.admin.backup();
    assert.deepEqual(Object.keys(b.corpo.licencas).sort(), ['L-1', 'L-2']);
    assert.ok(Array.isArray(b.corpo.eventos) && b.corpo.versao === 1);

    // a linha de comando do suporte (admin.js) falando com o servidor HTTP
    const { principal, COMANDOS } = require('../servidor_ativacao/admin.js');
    const adminToken = 'token-de-suporte-com-mais-de-24-caracteres';
    const servidor = criarServidorHttp(criarAplicacao({ servico, adminToken, limitePorMinuto: 1000 }), {});
    await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
    const env = { SERVIDOR_ATIVACAO: `http://127.0.0.1:${servidor.address().port}`, ADMIN_TOKEN: adminToken };
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-'));
    try {
        const saida = [];
        const rodar = async (...args) => { saida.length = 0; await principal(args, env, { escrever: l => saida.push(l) }); return saida.join('\n'); };
        assert.match(await rodar('suspeitos'), /^L-1\t[0-9a-f]{16}\t10 renovações em 30 dias\tEscritório\tSilva Instalações$/);
        assert.match(await rodar('anotar', 'L-1', 'Ligou', 'pedindo', 'mais', 'uma', 'vaga'), /Anotação: Ligou pedindo mais uma vaga/);
        assert.match(await rodar('ver', 'L-1'), /Anotação: Ligou pedindo mais uma vaga[\s\S]*⚠ 10 renovações em 30 dias[\s\S]*suporte-anotacao/);
        const arquivo = path.join(pasta, 'copia.json');
        assert.match(await rodar('backup', arquivo), /Cópia salva em .*copia\.json \(2 licenças\)/);
        assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(arquivo, 'utf8')).licencas).sort(), ['L-1', 'L-2']);
        assert.match(await rodar('listar'), /L-1\t1\/2\tprofissional\tativa/);
        await assert.rejects(rodar('apagar', 'L-1'), /Comando desconhecido/);
        assert.deepEqual([...COMANDOS].sort(), ['anotar', 'backup', 'liberar', 'limite', 'listar', 'reativar', 'revogar', 'suspeitos', 'ver']);
        const backupHttp = await fetch(`${env.SERVIDOR_ATIVACAO}/v1/admin/backup`, { headers: { Authorization: `Bearer ${adminToken}` } });
        assert.match(backupHttp.headers.get('content-disposition'), /attachment; filename="ativacoes-backup-\d{4}-\d{2}-\d{2}\.json"/);
        assert.equal((await fetch(`${env.SERVIDOR_ATIVACAO}/v1/admin/backup`)).status, 401);
    } finally {
        await new Promise(ok => servidor.close(ok));
        fs.rmSync(pasta, { recursive: true, force: true });
    }
});

test('guia do administrador: todo comando citado existe no admin.js, no scripts/licenca.js e no package.json', () => {
    const guia = fs.readFileSync(path.join(__dirname, '..', 'servidor_ativacao', 'GUIA-DO-ADMINISTRADOR.md'), 'utf8');
    const pacote = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    const admin = require('../servidor_ativacao/admin.js').COMANDOS;
    const licenca = require('../scripts/licenca.js').COMANDOS;
    const citados = { scripts: new Set(), admin: new Set(), licenca: new Set() };
    for (const m of guia.matchAll(/npm run ([\w:-]+)(?: -- ([\w-]+))?/g)) {
        citados.scripts.add(m[1]);
        if (m[1] === 'ativacao:admin' && m[2]) citados.admin.add(m[2]);
        if (m[1] === 'licenca' && m[2]) citados.licenca.add(m[2]);
    }
    for (const s of citados.scripts) assert.ok(pacote.scripts[s], `npm run ${s} não existe no package.json`);
    for (const c of citados.admin) assert.ok(admin.includes(c), `ativacao:admin ${c} não existe no admin.js`);
    for (const c of citados.licenca) assert.ok(licenca.includes(c), `licenca ${c} não existe no scripts/licenca.js`);
    // o guia cobre todos os comandos do suporte
    for (const c of admin) assert.ok(citados.admin.has(c), `o guia não explica "ativacao:admin -- ${c}"`);
    assert.ok(citados.admin.size >= 9 && citados.licenca.size >= 3);
});

test('ativação: atrás de proxy, o limite por IP usa o último X-Forwarded-For (o primeiro o cliente forja)', async () => {
    const { servico } = montar();
    const app = criarAplicacao({ servico, limitePorMinuto: 2 });
    const servidor = criarServidorHttp(app, { trustProxy: true });
    await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${servidor.address().port}`;
    try {
        const pedir = (i, real) => fetch(`${base}/v1/saude`, { headers: { 'X-Forwarded-For': `10.0.0.${i}, ${real}` } });
        assert.equal((await pedir(1, '203.0.113.9')).status, 200);
        assert.equal((await pedir(2, '203.0.113.9')).status, 200);
        assert.equal((await pedir(3, '203.0.113.9')).status, 429, 'IP falso na frente não escapa do limite');
        assert.equal((await pedir(4, '203.0.113.10')).status, 200, 'outro cliente real tem a própria cota');
    } finally {
        await new Promise(ok => servidor.close(ok));
    }
});

test('ativação: números de licença que chegariam ao protótipo (__proto__, constructor) são recusados', async () => {
    const { servico } = montar();
    // chave assinada com id "__proto__": não ocupa vaga nem polui Object.prototype
    const r = await servico.ativar({ chave: chave({ id: '__proto__' }), dispositivo: { id: ID_A, nome: 'x' } });
    assert.equal(r.status, 403);
    assert.equal(({}).titular, undefined);
    assert.equal(({}).dispositivos, undefined);
    // suporte: o mesmo vale para as rotas de administração
    for (const id of ['__proto__', 'constructor', 'prototype']) {
        assert.equal((await servico.admin.ver(id)).status, 404, id);
        assert.equal((await servico.admin.liberar(id, {})).status, 404, id);
        assert.equal((await servico.admin.revogar(id)).status, 400, id);
        assert.equal((await servico.admin.limite(id, { computadores: 3 })).status, 400, id);
        assert.equal((await servico.admin.anotacao(id, { texto: 'x' })).status, 400, id);
    }
    assert.equal(({}).revogada, undefined);
    assert.equal(({}).limiteAdmin, undefined);
    assert.deepEqual((await servico.admin.listar()).corpo.licencas, []);
});

test('ativação: nome do computador sem controles de terminal nem marcas de direção do texto', () => {
    assert.equal(limparNome('Note\u009b31m\u001b[2J <b>"x"</b>'), 'Note31m[2J bx/b');
    assert.equal(limparNome('abc‮gpj.exe'), 'abcgpj.exe');
});

test('ativação: o admin só manda o token por HTTPS (ou para este computador)', () => {
    const { conferirEndereco } = require('../servidor_ativacao/admin.js');
    assert.throws(() => conferirEndereco('http://ativacao.exemplo.com.br'), /https/);
    assert.throws(() => conferirEndereco('nao é endereço'), /inválido/);
    assert.equal(conferirEndereco('https://ativacao.exemplo.com.br').hostname, 'ativacao.exemplo.com.br');
    assert.equal(conferirEndereco('http://127.0.0.1:8787').hostname, '127.0.0.1');
});
