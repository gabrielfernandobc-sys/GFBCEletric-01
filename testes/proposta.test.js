'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../js/proposta.js');

test('proposta: totais com BDI sobre material e mão de obra e desconto sobre o subtotal', () => {
    assert.deepEqual(P.calcularTotais({ material: 13806.8, maoDeObra: 11425, bdiPct: 10, descontoPct: 5 }),
        { incluirMaterial: true, material: 13806.8, maoDeObra: 11425, bdiPct: 10, bdi: 2523.18, subtotal: 27754.98, descontoPct: 5, desconto: 1387.75, total: 26367.23 });
    // material por conta do cliente: só a mão de obra (e o BDI sobre ela)
    const so = P.calcularTotais({ material: 13806.8, maoDeObra: 11425, bdiPct: 10, incluirMaterial: false });
    assert.equal(so.material, 0);
    assert.equal(so.total, 12567.5);
    // limites: BDI 0–200 %, desconto 0–100 %, valores inválidos viram 0
    const lim = P.calcularTotais({ material: 'x', maoDeObra: 100, bdiPct: 999, descontoPct: -5 });
    assert.deepEqual([lim.material, lim.bdiPct, lim.descontoPct, lim.total], [0, 200, 0, 300]);
});

test('proposta: número, validade e moeda', () => {
    assert.equal(P.numeroProposta(2026, 7), '2026-007');
    assert.equal(P.numeroProposta(2026, 1234), '2026-1234');
    assert.equal(P.dataValidade('2026-11-29', 15), '2026-12-14');
    assert.equal(P.dataValidade('2026-12-20', 15), '2027-01-04');
    assert.equal(P.dataBR('2027-01-04'), '04/01/2027');
    assert.equal(P.reais(25231.8), 'R$ 25.231,80');
    assert.equal(P.reais(0.5), 'R$ 0,50');
    assert.equal(P.reais(1234567.891), 'R$ 1.234.567,89');
});

test('proposta: valor por extenso em reais', () => {
    const casos = {
        0: 'zero real', 0.01: 'um centavo', 0.5: 'cinquenta centavos', 1: 'um real', 2: 'dois reais', 1.5: 'um real e cinquenta centavos',
        16: 'dezesseis reais', 100: 'cem reais', 101: 'cento e um reais', 115: 'cento e quinze reais', 999: 'novecentos e noventa e nove reais',
        1000: 'mil reais', 1050: 'mil e cinquenta reais', 1100: 'mil e cem reais', 1234: 'mil duzentos e trinta e quatro reais',
        21000: 'vinte e um mil reais', 25231.8: 'vinte e cinco mil duzentos e trinta e um reais e oitenta centavos',
        100000: 'cem mil reais', 1000000: 'um milhão de reais', 2500000: 'dois milhões e quinhentos mil reais',
        1234567.89: 'um milhão duzentos e trinta e quatro mil quinhentos e sessenta e sete reais e oitenta e nove centavos'
    };
    for (const [v, txt] of Object.entries(casos)) assert.equal(P.valorPorExtenso(Number(v)), txt, v);
});

test('proposta: escopo dos serviços a partir do projeto', () => {
    const e = P.escopoServicos({ comodos: 9, area: 98.5, pavimentos: 1, pontosIlum: 12, interruptores: 10, tugs: 30, tues: 6, circuitos: 18,
        temIdr: true, temDps: true, aterramento: 'TN-S', categoria: 'C2', sistema: 'trifásico', incluirPadrao: true });
    assert.equal(e.resumoObra, '9 ambientes, 98,5 m²');
    assert.ok(e.itens.includes('Instalação de 12 pontos de iluminação e 10 interruptores.'));
    assert.ok(e.itens.includes('Instalação de 30 tomadas de uso geral (TUG) e 6 pontos de uso específico (TUE).'));
    assert.ok(e.itens.includes('Montagem do quadro de distribuição com 18 circuitos (disjuntores, IDR e DPS) e identificação dos circuitos.'));
    assert.ok(e.itens.some(i => /Padrão de entrada categoria C2 \(trifásico\)/.test(i)));
    const sem = P.escopoServicos({ pontosIlum: 1, interruptores: 1, tugs: 1, tues: 0, circuitos: 1 });
    assert.ok(sem.itens.includes('Instalação de 1 ponto de iluminação e 1 interruptor.'));
    assert.ok(!sem.itens.some(i => /Padrão de entrada/.test(i)));
    assert.ok(!sem.itens.some(i => /Automação|aterramento/.test(i)));
    // imóveis separados e automação incluída no orçamento aparecem no escopo
    const dois = P.escopoServicos({ circuitos: 20, quadros: 2, automacao: { tecnologia: 'Zigbee 3.0', dispositivos: 39 } });
    assert.ok(dois.itens.some(i => /^Montagem de 2 quadros de distribuição com 20 circuitos/.test(i)));
    assert.ok(dois.itens.some(i => /^Automação residencial \(Zigbee 3\.0\): .*39 dispositivos/.test(i)));
});

test('proposta: BDI embutido nos valores mostrados ao cliente, sem mudar o total', () => {
    const t = P.calcularTotais({ material: 13806.8, maoDeObra: 11425, bdiPct: 10, descontoPct: 5 });
    const v = P.valoresParaCliente(t);
    assert.deepEqual(v, { material: 15187.48, maoDeObra: 12567.5 });
    assert.equal(Math.round((v.material + v.maoDeObra) * 100) / 100, t.subtotal);
    assert.deepEqual(P.valoresParaCliente(P.calcularTotais({ material: 500, maoDeObra: 1000, bdiPct: 20, incluirMaterial: false })), { material: 0, maoDeObra: 1200 });
});

test('proposta: CPF e CNPJ (inclusive o CNPJ alfanumérico) com dígitos verificadores', () => {
    assert.deepEqual(P.validarDocumento('529.982.247-25'), { tipo: 'CPF', valido: true, formatado: '529.982.247-25' });
    assert.equal(P.validarDocumento('52998224724').valido, false);
    assert.equal(P.validarDocumento('111.111.111-11').valido, false);
    assert.deepEqual(P.validarDocumento('11222333000181'), { tipo: 'CNPJ', valido: true, formatado: '11.222.333/0001-81' });
    assert.equal(P.validarDocumento('11.222.333/0001-82').valido, false);
    // exemplo oficial do CNPJ alfanumérico (Receita Federal / Serpro)
    assert.deepEqual(P.validarDocumento('12.abc.345/01de-35'), { tipo: 'CNPJ', valido: true, formatado: '12.ABC.345/01DE-35' });
    assert.equal(P.validarDocumento('12.ABC.345/01DF-35').valido, false);
    assert.equal(P.validarDocumento('123').tipo, null);
});
