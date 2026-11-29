'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../js/produto.js');

const raiz = path.join(__dirname, '..');

test('produto: a versão é a mesma no app, no package.json, no package-lock e no cache do service worker', () => {
    assert.match(P.VERSAO_APP, /^\d+\.\d+\.\d+$/);
    assert.equal(require('../package.json').version, P.VERSAO_APP);
    assert.equal(require('../package-lock.json').version, P.VERSAO_APP);
    const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
    assert.ok(sw.includes(`'pro-eletrica-cad-v${P.VERSAO_APP}'`), 'CACHE_NAME do sw.js desatualizado');
});

test('produto: licenças de terceiros com arquivo de texto no pacote', () => {
    assert.ok(P.LICENCAS.length >= 4);
    P.LICENCAS.forEach(l => {
        assert.ok(l.nome && l.uso && l.licenca && l.site, l.nome);
        assert.ok(fs.existsSync(path.join(raiz, l.arquivo)), `${l.arquivo} não existe`);
    });
    const txt = fs.readFileSync(path.join(raiz, 'libs', 'LICENCAS-TERCEIROS.txt'), 'utf8');
    for (const nome of ['three.js', 'Font Awesome', 'SheetJS', 'Tailwind']) assert.ok(txt.includes(nome), nome);
});

test('produto: o service worker guarda todos os scripts que o index.html carrega', () => {
    const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
    const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
    const locais = [...html.matchAll(/<script src="((?:js|libs)\/[^"]+)"/g)].map(m => m[1]);
    assert.ok(locais.length > 20);
    locais.forEach(s => assert.ok(sw.includes(`'./${s}'`), `${s} fora do cache do service worker`));
});

test('registro de erros: limite, agrupamento de repetidos e campos', () => {
    let lista = [];
    lista = P.registrarErro(lista, { message: 'x is undefined', origem: 'js/app/11.js:10:5', stack: 'a\nb' }, '2026-11-29T10:00:00Z');
    lista = P.registrarErro(lista, { message: 'x is undefined', origem: 'js/app/11.js:10:5' }, '2026-11-29T10:00:05Z');
    assert.equal(lista.length, 1);
    assert.equal(lista[0].vezes, 2);
    assert.equal(lista[0].quando, '2026-11-29T10:00:05Z');
    assert.equal(lista[0].versao, P.VERSAO_APP);
    for (let i = 0; i < 80; i++) lista = P.registrarErro(lista, { message: 'erro ' + i });
    assert.equal(lista.length, P.MAX_ERROS);
    assert.equal(lista[lista.length - 1].mensagem, 'erro 79');
    const longo = P.registrarErro([], { message: 'm'.repeat(2000), stack: Array.from({ length: 50 }, (_, i) => 'linha ' + i).join('\n') })[0];
    assert.equal(longo.mensagem.length, 500);
    assert.equal(longo.pilha.split('\n').length, 8);
});

test('relatório: sem o projeto por padrão; com ele só quando pedido', () => {
    const base = { ambiente: { navegador: 'Teste/1.0' }, erros: [{ quando: 'agora', mensagem: 'falhou', origem: 'a.js:1:1' }], descricao: 'Travou ao imprimir', projeto: { nome: 'Casa do cliente' } };
    const sem = P.montarRelatorio(base);
    assert.equal(sem.versao, P.VERSAO_APP);
    assert.equal(sem.projeto, undefined);
    assert.equal(sem.erros.length, 1);
    const com = P.montarRelatorio(Object.assign({ incluirProjeto: true }, base));
    assert.equal(com.projeto.nome, 'Casa do cliente');
    const resumo = P.resumoRelatorio(sem);
    assert.match(resumo, new RegExp(P.VERSAO_APP.replace(/\./g, '\\.')));
    assert.match(resumo, /falhou \(a\.js:1:1\)/);
    assert.match(resumo, /Travou ao imprimir/);
});

test('novidades: a versão atual abre o registro de mudanças e a comparação de versões é numérica', () => {
    assert.equal(P.NOVIDADES[0].versao, P.VERSAO_APP, 'registre as novidades da versão nova em Produto.NOVIDADES');
    P.NOVIDADES.forEach(n => { assert.match(n.versao, /^\d+\.\d+\.\d+$/); assert.ok(n.itens.length > 0); });
    assert.ok(P.compararVersoes('4.10.0', '4.9.9') > 0);
    assert.equal(P.compararVersoes('4.2', '4.2.0'), 0);
    assert.ok(P.compararVersoes('4.1.0', '4.2.0') < 0);
    assert.deepEqual(P.novidadesDesde(P.NOVIDADES[1].versao).map(n => n.versao), [P.VERSAO_APP]);
    assert.deepEqual(P.novidadesDesde('4.1.0').map(n => n.versao), P.NOVIDADES.map(n => n.versao).filter(v => P.compararVersoes(v, '4.1.0') > 0));
    assert.equal(P.novidadesDesde(null).length, P.NOVIDADES.length);
    assert.deepEqual(P.novidadesDesde(P.VERSAO_APP), []);
});

test('direitos autorais: LICENSE proprietária com o mesmo titular do app e sem licença de código aberto', () => {
    const licenca = fs.readFileSync(path.join(raiz, 'LICENSE'), 'utf8');
    assert.ok(licenca.includes(P.COPYRIGHT), 'a linha de copyright de LICENSE é a mesma de js/produto.js');
    assert.match(licenca, /Todos os direitos reservados/);
    assert.match(licenca, /Lei nº 9\.609\/1998/);
    assert.doesNotMatch(licenca, /MIT License|Apache License|GNU General Public|Mozilla Public/);
    assert.equal(require('../package.json').license, 'UNLICENSED');
    assert.ok(Array.isArray(P.ORIGENS_AUTORIZADAS));
});

test('produto: servidor de ativação desligado por padrão; o identificador do computador e o comprovante ficam fora dos projetos', () => {
    assert.equal(P.servidorAtivacao(), null);
    assert.equal(P.SERVIDOR_ATIVACAO, 'PROELETRICA_SERVIDOR_ATIVACAO_NAO_CONFIGURADO');
    const Armazenamento = require('../js/armazenamento.js');
    for (const k of ['proeletrica_licenca', 'proeletrica_dispositivo', 'proeletrica_ativacao']) assert.ok(Armazenamento.PREFERENCIAS.includes(k), k);
});
