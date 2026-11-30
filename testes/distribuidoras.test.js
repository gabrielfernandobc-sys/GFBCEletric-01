'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../js/nbr5410.js');

test('distribuidoras: cada uma está conferida com a norma oficial (fonte) ou tem o motivo de ainda não estar', () => {
    for (const [id, conc] of Object.entries(N.CONCESSIONARIAS)) {
        const s = N.situacaoNorma(id);
        if (conc.fonteCategorias) assert.deepEqual([s.verificada, s.pendencia], [true, null], id);
        else { assert.equal(s.verificada, false, id); assert.ok(N.PENDENCIAS_NORMAS[id], `${id}: registre em PENDENCIAS_NORMAS por que não foi conferida`); }
    }
    assert.deepEqual(Object.keys(N.CONCESSIONARIAS).filter(id => N.situacaoNorma(id).verificada).sort(), ['cemig', 'neoenergia']);
});

test('CEMIG ND-5.1 (mar/2026): Tabelas 1 e 2 — A1/B1 pela carga instalada, C1 a C6 pela demanda', () => {
    const cats = N.CONCESSIONARIAS.cemig.categorias;
    assert.deepEqual(cats.map(c => [c.id, c.kwMax || null, c.kvaMax || null, c.disj, c.cabo]), [
        ['A1', 8, null, '63 A', '16.0 mm²'], ['B1', 16, null, '63 A', '16.0 mm²'],
        ['C1', null, 24, '63 A', '16.0 mm²'], ['C2', null, 30.5, '80 A', '25.0 mm²'], ['C3', null, 38.1, '100 A', '35.0 mm²'],
        ['C4', null, 47.6, '125 A', '50.0 mm²'], ['C5', null, 57.1, '150 A', '70.0 mm²'], ['C6', null, 75, '200 A', '95.0 mm²']
    ]);
    // 7,5 kW instalados em monofásico: A1; 11,5 kW: B1 (passa de 8 kW)
    assert.equal(N.calcularDemanda(2000, 3000, [{ nome: 'Chuveiro', pot: 2500 }], 'monofasico', 'cemig').categoriaAtend.id, 'A1');
    assert.equal(N.calcularDemanda(2000, 4000, [{ nome: 'Chuveiro', pot: 5500 }], 'monofasico', 'cemig').categoriaAtend.id, 'B1');
    const tri = N.calcularDemanda(3000, 9000, [{ nome: 'Chuveiro', pot: 7500 }, { nome: 'Chuveiro 2', pot: 7500 }, { nome: 'Ar condicionado split', pot: 1500 }], 'trifasico', 'cemig');
    assert.equal(tri.categoriaAtend.id, 'C1');
    assert.equal(tri.distribuidoraVerificada, true);
    assert.match(tri.fonteCategorias, /ND-5\.1/);
});

test('CEMIG ND-5.1: Tabela 10 aplica um só fator sobre toda a carga de iluminação e tomadas; Tabela 13 nos aparelhos', () => {
    const casos = [[0.8, 0.86], [1.0, 0.86], [1.5, 0.81], [6.0, 0.64], [6.01, 0.60], [9.9, 0.52], [12, 0.45]];
    for (const [kw, fd] of casos) {
        const d = N.calcularDemanda(kw * 1000, 0, [], 'monofasico', 'cemig');
        assert.equal(d.parcelaA.memoria.length, 1, `${kw} kW`);
        assert.equal(d.parcelaA.memoria[0].fd, fd, `${kw} kW`);
        assert.ok(Math.abs(d.parcelaA.demKW - kw * fd) < 1e-9, `${kw} kW`);
    }
    const doisChuveiros = N.calcularDemanda(1000, 0, [{ nome: 'Chuveiro A', pot: 5000 }, { nome: 'Chuveiro B', pot: 5000 }], 'bifasico', 'cemig');
    assert.equal(doisChuveiros.parcelaB.fd, 0.92);
    const dezesseisAr = Array.from({ length: 16 }, (_, i) => ({ nome: `Ar condicionado ${i}`, pot: 1000 }));
    assert.equal(N.calcularDemanda(1000, 0, dezesseisAr, 'trifasico', 'cemig').parcelaC.fd, 0.43);
    // a tabela genérica do app (referência nacional) continua por faixas acumuladas
    assert.ok(N.calcularDemanda(6000, 0, [], 'monofasico', 'prodist_nacional').parcelaA.memoria.length > 1);
});
