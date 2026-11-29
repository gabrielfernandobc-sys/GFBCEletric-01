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
    const head = {
        appendChild(s) {
            injetados.push(s.src);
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
    return { g, injetados, documento };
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
    await assert.rejects(c.carregar('three'), /Não foi possível carregar https:\/\/cdnjs/);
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

test('bibliotecas: arquivos locais existem e estão no cache do service worker; SheetJS da CDN também', () => {
    const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
    const locais = fontesLocais();
    assert.ok(locais.includes('libs/three.min.js') && locais.includes('libs/OrbitControls.js'));
    locais.forEach(f => {
        assert.ok(fs.existsSync(path.join(raiz, f)), `${f} não existe`);
        assert.ok(sw.includes(`'./${f}'`), `${f} fora do cache do service worker`);
    });
    BIBLIOTECAS.xlsx.arquivos[0].fontes.filter(f => /^https:/.test(f)).forEach(u => assert.ok(sw.includes(`'${u}'`), `${u} fora do pré-cache do service worker`));
    // o index.html não carrega mais as bibliotecas pesadas na abertura
    const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /<script[^>]+(three\.min|OrbitControls|xlsx)/);
    assert.match(html, /<script src="js\/bibliotecas\.js"><\/script>/);
});
