'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { BIBLIOTECAS, criarCarregador, fontesLocais } = require('../js/bibliotecas.js');

const raiz = path.join(__dirname, '..');

/**
 * Documento falso: cada <script> "carrega" conforme `comportamento(src)`:
 * função → executa (define a biblioteca no escopo `g`) e chama onload; 'erro' → onerror;
 * 'pendurar' → nunca responde; 'vazio' → onload sem definir nada.
 */
function ambiente(comportamento) {
    const g = {};
    const injetados = [];
    const scripts = [];
    const head = {
        appendChild(s) {
            injetados.push(s.src);
            scripts.push(s);
            s.parentNode = head;
            setTimeout(() => {
                const c = comportamento(s.src);
                if (c === 'erro') { if (s.onerror) s.onerror(); }
                else if (c === 'pendurar') { /* sem resposta */ }
                else { if (typeof c === 'function') c(g); if (s.onload) s.onload(); }
            }, 1);
        },
        removeChild(s) { s.parentNode = null; }
    };
    const documento = { head, createElement: () => ({}) };
    return { g, injetados, scripts, documento };
}
const defineThree = g => { g.THREE = { REVISION: '128' }; };
const defineOrbit = g => { g.THREE.OrbitControls = function () {}; };

test('bibliotecas: three.js e OrbitControls em ordem, uma vez só, mesmo com chamadas simultâneas', async () => {
    const amb = ambiente(src => /three\.min/.test(src) ? defineThree : (/OrbitControls/.test(src) ? defineOrbit : 'erro'));
    const c = criarCarregador(amb.g, { documento: amb.documento });
    assert.equal(c.disponivel('three'), false);
    const [a, b] = [c.carregar('three'), c.carregar('three')];
    assert.equal(a, b, 'a segunda chamada recebe a mesma promessa');
    assert.equal(c.estado().three, 'carregando');
    assert.equal(await a, true);
    assert.deepEqual(amb.injetados, ['libs/three.min.js', 'libs/OrbitControls.js']);
    assert.equal(c.disponivel('three'), true);
    assert.equal(c.estado().three, 'carregada');
    await c.carregar('three');
    assert.equal(amb.injetados.length, 2, 'já carregada: não injeta de novo');
});

test('bibliotecas: sem a cópia local usa a CDN; se tudo falhar, rejeita e a próxima chamada tenta de novo', async () => {
    let semRede = false;
    const amb = ambiente(src => {
        if (src.startsWith('libs/')) return 'erro';
        if (semRede) return 'erro';
        return /three\.min/.test(src) ? defineThree : defineOrbit;
    });
    const c = criarCarregador(amb.g, { documento: amb.documento });
    semRede = true;
    await assert.rejects(c.carregar('three'), /Não foi possível carregar https:\/\/cdn\.jsdelivr/);
    assert.equal(c.estado().three, 'não carregada');
    semRede = false;
    assert.equal(await c.carregar('three'), true);
    assert.deepEqual(amb.injetados.slice(2), ['libs/three.min.js', BIBLIOTECAS.three.arquivos[0].fontes[1], 'libs/OrbitControls.js', BIBLIOTECAS.three.arquivos[1].fontes[1]]);
});

test('bibliotecas: OrbitControls é opcional; arquivo que não define a biblioteca passa para a próxima fonte; tempo-limite', async () => {
    const amb = ambiente(src => /three\.min/.test(src) ? defineThree : 'erro');
    const c = criarCarregador(amb.g, { documento: amb.documento });
    assert.equal(await c.carregar('three'), true, 'sem OrbitControls a maquete ainda abre (sem girar com o mouse)');

    const amb2 = ambiente(src => src.startsWith('libs/') ? 'vazio' : defineThree);
    const c2 = criarCarregador(amb2.g, { documento: amb2.documento, bibliotecas: { t: { arquivos: [BIBLIOTECAS.three.arquivos[0]] } } });
    await c2.carregar('t');
    assert.deepEqual(amb2.injetados, ['libs/three.min.js', BIBLIOTECAS.three.arquivos[0].fontes[1]]);

    const amb3 = ambiente(() => 'pendurar');
    const c3 = criarCarregador(amb3.g, { documento: amb3.documento, tempoLimiteMs: 15 });
    await assert.rejects(c3.carregar('xlsx'), /Tempo esgotado/);
    await assert.rejects(c3.carregar('nada'), /desconhecida/);
});

test('bibliotecas: arquivos locais existem e estão no cache do service worker; nada pré-carregado de outro domínio', () => {
    const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
    const locais = fontesLocais();
    for (const f of ['libs/three.min.js', 'libs/OrbitControls.js', 'libs/xlsx.full.min.js']) assert.ok(locais.includes(f), f);
    locais.forEach(f => {
        assert.ok(fs.existsSync(path.join(raiz, f)), `${f} não existe`);
        assert.ok(sw.includes(`'./${f}'`), `${f} fora do cache do service worker`);
    });
    // cada biblioteca tem a cópia local como primeira fonte (a CDN só como reserva)
    Object.values(BIBLIOTECAS).forEach(lib => lib.arquivos.forEach(a => assert.ok(!/^https?:/.test(a.fontes[0]), a.fontes[0])));
    const lista = sw.match(/const STATIC_ASSETS = \[([\s\S]*?)\n\];/)[1];
    assert.doesNotMatch(lista, /https?:/);
    assert.doesNotMatch(sw, /no-cors/);
    // o index.html não carrega mais as bibliotecas pesadas na abertura
    const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /<script[^>]+(three\.min|OrbitControls|xlsx)/);
    assert.match(html, /<script src="js\/bibliotecas\.js"><\/script>/);
});

test('bibliotecas: SheetJS 0.20.2 distribuído sem alterações (SHA-256 registrado nas licenças) e com a licença Apache 2.0', () => {
    const arquivo = fs.readFileSync(path.join(raiz, 'libs', 'xlsx.full.min.js'));
    const sha = require('crypto').createHash('sha256').update(arquivo).digest('hex');
    const licencas = fs.readFileSync(path.join(raiz, 'libs', 'LICENCAS-TERCEIROS.txt'), 'utf8');
    assert.ok(licencas.includes(`SHA-256: ${sha}`), 'libs/xlsx.full.min.js diferente do registrado em libs/LICENCAS-TERCEIROS.txt');
    assert.match(arquivo.toString('utf8', 0, 200), /SheetJS/);
    assert.ok(arquivo.includes('version="0.20.2"'), 'versão do SheetJS');
    assert.match(fs.readFileSync(path.join(raiz, 'libs', 'LICENSE-sheetjs.txt'), 'utf8'), /Apache License\s+Version 2\.0/);
});

test('bibliotecas: toda CDN reserva tem hash SRI igual ao da cópia em libs/ e o script injetado o leva', async () => {
    const crypto = require('crypto');
    Object.values(BIBLIOTECAS).forEach(lib => lib.arquivos.forEach(a => {
        const local = a.fontes.find(f => !/^https?:/.test(f));
        const hash = 'sha384-' + crypto.createHash('sha384').update(fs.readFileSync(path.join(__dirname, '..', local))).digest('base64');
        a.fontes.filter(f => /^https?:/.test(f)).forEach(cdn => assert.equal((a.integridade || {})[cdn], hash, cdn));
    }));
    const amb = ambiente(src => (src.startsWith('libs/') ? 'erro' : (/three\.min/.test(src) ? defineThree : defineOrbit)));
    const c = criarCarregador(amb.g, { documento: amb.documento });
    await c.carregar('three');
    const cdn = amb.scripts.filter(s => /^https:/.test(s.src));
    assert.ok(cdn.length >= 1);
    cdn.forEach(s => { assert.match(s.integrity, /^sha384-/); assert.equal(s.crossOrigin, 'anonymous'); });
    // CDN sem hash não é usada
    const amb2 = ambiente(() => defineThree);
    const c2 = criarCarregador(amb2.g, { documento: amb2.documento, bibliotecas: { t: { arquivos: [{ fontes: ['https://cdn.exemplo/x.js'], pronto: g => !!g.THREE }] } } });
    await assert.rejects(c2.carregar('t'), /Sem hash de integridade/);
});
