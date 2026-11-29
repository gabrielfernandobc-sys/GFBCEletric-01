'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../js/armazenamento.js');

/** localStorage de mentira (mesma interface). */
function lsFalso(inicial) {
    const m = new Map(Object.entries(inicial || {}));
    return {
        get length() { return m.size; },
        key: i => [...m.keys()][i] ?? null,
        getItem: k => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: k => { m.delete(k); },
        _m: m
    };
}
const cheio = () => { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; return e; };

test('armazenamento: leitura síncrona da cópia em memória e gravação confirmada', async () => {
    const backend = A.backendMemoria();
    const arm = A.criarArmazenamento({ backend });
    await arm.iniciar();
    assert.equal(arm.getItem('proeletrica_x'), null);
    const p = arm.setItem('proeletrica_x', '{"a":1}');
    assert.equal(arm.getItem('proeletrica_x'), '{"a":1}');         // na hora, para o resto do app
    assert.equal(await p, 'gravada');
    assert.equal(backend.mapa.get('proeletrica_x'), '{"a":1}');
    assert.equal(arm.estado().pendentes, 0);
    assert.ok(arm.estado().ultimaGravacao > 0);
    await arm.removeItem('proeletrica_x');
    assert.equal(backend.mapa.has('proeletrica_x'), false);
});

test('armazenamento: falha de gravação (espaço cheio) é avisada, não silenciosa', async () => {
    const backend = A.backendMemoria();
    const arm = A.criarArmazenamento({ backend });
    await arm.iniciar();
    const estados = [];
    arm.aoMudarEstado(e => estados.push(e));
    backend.gravar = async () => { throw cheio(); };
    await assert.rejects(arm.setItem('proeletrica_projeto_ativo', 'x'), /quota/);
    const e = arm.estado();
    assert.equal(e.falha.chave, 'proeletrica_projeto_ativo');
    assert.equal(e.falha.mensagem, 'Armazenamento do navegador cheio');
    assert.ok(estados.some(s => s.falha));
    // o valor continua disponível nesta sessão; quando a gravação volta a funcionar, a falha some
    assert.equal(arm.getItem('proeletrica_projeto_ativo'), 'x');
    backend.gravar = async (k, v) => { backend.mapa.set(k, v); };
    await arm.setItem('proeletrica_projeto_ativo', 'y');
    assert.equal(arm.estado().falha, null);
});

test('armazenamento: falha de uma chave não é apagada pelo sucesso de outra', async () => {
    const backend = A.backendMemoria();
    const arm = A.criarArmazenamento({ backend });
    await arm.iniciar();
    const gravar = backend.gravar;
    backend.gravar = async (k, v) => { if (k === 'proeletrica_checkpoints_1') throw cheio(); return gravar(k, v); };
    await assert.rejects(arm.setItem('proeletrica_checkpoints_1', 'grande'));
    await arm.setItem('proeletrica_projeto_ativo', 'ok');
    assert.equal(arm.estado().falha.chave, 'proeletrica_checkpoints_1');
});

test('armazenamento: gravações da mesma chave em sequência gravam só a última e todas confirmam', async () => {
    const backend = A.backendMemoria();
    let gravacoes = 0;
    const gravar = backend.gravar;
    backend.gravar = async (k, v) => { gravacoes++; await new Promise(r => setTimeout(r, 5)); return gravar(k, v); };
    const arm = A.criarArmazenamento({ backend });
    await arm.iniciar();
    const ps = [1, 2, 3, 4, 5].map(i => arm.setItem('proeletrica_projeto_ativo', 'v' + i));
    const res = await Promise.all(ps);
    assert.deepEqual(res, ['gravada', 'gravada', 'gravada', 'gravada', 'gravada']);
    assert.equal(backend.mapa.get('proeletrica_projeto_ativo'), 'v5');
    assert.ok(gravacoes < 5, `gravações: ${gravacoes}`);
    assert.equal(arm.estado().pendentes, 0);
});

test('armazenamento: migra as chaves do localStorage uma vez e libera o espaço', async () => {
    const ls = lsFalso({ proeletrica_projeto_ativo: '{"estado":1}', proeletrica_checkpoints_p1: '[1]', proeletrica_tema: 'light', outro_site: 'x' });
    const backend = A.backendMemoria();
    const arm = A.criarArmazenamento({ backend, legado: ls });
    const e = await arm.iniciar();
    assert.equal(e.migradas, 2);
    assert.equal(arm.getItem('proeletrica_projeto_ativo'), '{"estado":1}');
    assert.equal(backend.mapa.get('proeletrica_checkpoints_p1'), '[1]');
    assert.equal(ls.getItem('proeletrica_projeto_ativo'), null);      // espaço liberado
    assert.equal(ls.getItem('proeletrica_tema'), 'light');            // preferência fica
    assert.equal(ls.getItem('outro_site'), 'x');
    // segunda abertura: não migra de novo (nem sobrescreve)
    ls.setItem('proeletrica_projeto_ativo', '{"estado":"antigo"}');
    const arm2 = A.criarArmazenamento({ backend, legado: ls });
    const e2 = await arm2.iniciar();
    assert.equal(e2.migradas, 0);
    assert.equal(arm2.getItem('proeletrica_projeto_ativo'), '{"estado":1}');
});

test('armazenamento: se a migração falhar, nada é apagado do localStorage', async () => {
    const ls = lsFalso({ proeletrica_projeto_ativo: '{"estado":1}' });
    const backend = A.backendMemoria();
    backend.gravar = async () => { throw cheio(); };
    const arm = A.criarArmazenamento({ backend, legado: ls });
    const e = await arm.iniciar();
    assert.match(e.aviso, /migrar/);
    assert.equal(ls.getItem('proeletrica_projeto_ativo'), '{"estado":1}');
});

test('armazenamento: sem IndexedDB utilizável, cai para o localStorage', async () => {
    const ls = lsFalso({ proeletrica_projeto_ativo: 'velho' });
    const quebrado = { nome: 'indexeddb', carregarTudo: async () => { const e = new Error('blocked'); e.name = 'InvalidStateError'; throw e; }, gravar: async () => {}, remover: async () => {} };
    const arm = A.criarArmazenamento({ backend: quebrado, legado: ls });
    const e = await arm.iniciar();
    assert.equal(e.backend, 'localStorage');
    assert.match(e.aviso, /IndexedDB indisponível/);
    assert.equal(arm.getItem('proeletrica_projeto_ativo'), 'velho');
    await arm.setItem('proeletrica_projeto_ativo', 'novo');
    assert.equal(ls.getItem('proeletrica_projeto_ativo'), 'novo');
});

test('armazenamento: mensagens de erro', () => {
    assert.equal(A.descreverErro(cheio()), 'Armazenamento do navegador cheio');
    const bloq = new Error('x'); bloq.name = 'SecurityError';
    assert.match(A.descreverErro(bloq), /bloqueou/);
    assert.equal(A.descreverErro(new Error('outra')), 'outra');
});
