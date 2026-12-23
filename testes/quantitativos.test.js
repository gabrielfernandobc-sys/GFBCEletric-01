// Testes dos quantitativos de materiais (js/quantitativos.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../js/quantitativos.js');

const circ = (num, tipo, polos, secaoMm2, disj, extra) => Object.assign({ num, tipo, polos, secaoMm2, disj: `${disj} A`, curva: 'C' }, extra);

test('condutores: metros por seção e cor, com fases repartidas e PE pela seção do PE', () => {
    const l = Q.condutores({
        circuitos: [circ(1, 'Iluminação', '1P', 1.5, 10), circ(2, 'TUG', '1P', 2.5, 16), circ(3, 'TUE', '2P', 6, 40), circ(4, 'TUE', '3P', 6, 32)],
        porCircuito: {
            1: { fios: { F: 40, N: 25, R: 12 } }, 2: { fios: { F: 30, N: 30, R: 0 } },
            3: { fios: { F: 20, N: 0, R: 0 } }, 4: { fios: { F: 30, N: 0, R: 0 } }
        },
        pe: { 2.5: { metros: 50.2, circuitos: new Set([2, 1]) }, 6: { metros: 20, circuitos: new Set([3, 4]) } },
        alimentadores: [{ nome: 'Alimentador geral', sistema: 'bifasico', secao: 25, secaoPE: 16, distancia: 12 }]
    });
    assert.deepEqual(l.map(c => `${c.secaoNum} ${c.cor} ${c.metros} [${c.circuitos}]`), [
        '1.5 Preto 40 [C1]', '1.5 Amarelo 12 [C1]', '1.5 Azul Claro 25 [C1]',
        '2.5 Vermelho 30 [C2]', '2.5 Azul Claro 30 [C2]', '2.5 Verde 51 [C1,C2]',
        '6 Preto 20 [C3,C4]', '6 Vermelho 20 [C3,C4]', '6 Branco / Cinza 10 [C4]', '6 Verde 20 [C3,C4]',
        '16 Verde 12 [Alimentador geral]',
        '25 Preto 12 [Alimentador geral]', '25 Vermelho 12 [Alimentador geral]', '25 Azul Claro 12 [Alimentador geral]'
    ]);
});

test('condutores: comprimento informado à mão e fase do painel de automação', () => {
    const base = { circuitos: [circ(1, 'Iluminação', '1P', 1.5, 10, { fatorComprimento: 2 })], porCircuito: { 1: { fios: { F: 0, N: 10, R: 30 } } } };
    const metros = op => Object.fromEntries(Q.condutores(Object.assign({}, base, op)).map(c => [c.funcao, c.metros]));
    assert.deepEqual(metros({}), { Retorno: 60, Neutro: 20 });
    assert.deepEqual(metros({ luzPorAtuador: new Set([1]) }), { Fase: 4, Retorno: 60, Neutro: 20 });
    assert.deepEqual(Q.condutores({}), []);
    // tomada ligada a um canal do painel: fase própria do painel até ela (distância + 0,60 m de pontas)
    const tug = { circuitos: [circ(2, 'TUG', '1P', 2.5, 16)],
        porCircuito: { 2: { fios: { F: 20, N: 20, R: 0 }, destinos: [{ tipo: 'tug', id: 'a', dist: 8 }, { tipo: 'tug', id: 'b', dist: 12 }] } } };
    const fase = ids => Q.condutores(Object.assign({ tomadasComandadas: new Set(ids) }, tug)).find(c => c.funcao === 'Fase').metros;
    assert.equal(fase([]), 20);
    assert.equal(fase(['a']), 29);                       // 20 da fase comum + 8,6
    assert.equal(fase(['a', 'b']), 24);                  // 2 no quadro + 8,6 + 12,6: sem fase comum no circuito
});

test('embalagem: rolo fechado quando o resto passa de 70 m', () => {
    assert.deepEqual([34, 100, 134, 175, 230].map(m => Q.embalagem(m).texto),
        ['34 m por metro', '1 rolo de 100 m', '1 rolo de 100 m + 34 m por metro', '2 rolos de 100 m', '2 rolos de 100 m + 30 m por metro']);
});

test('disjuntores: os do projeto, sem reserva inventada, com o geral de cada quadro e a curva do circuito', () => {
    const quadros = [
        { nome: 'Casa 1', sistema: 'bifasico', inGeral: 63, circuitos: [circ(1, 'Iluminação', '1P', 1.5, 10), circ(2, 'TUG', '1P', 2.5, 16), circ(3, 'TUE', '2P', 6, 40, { curva: 'B' })] },
        { nome: 'Casa 2', sistema: 'bifasico', inGeral: 63, circuitos: [circ(4, 'Iluminação', '1P', 1.5, 10)] }
    ];
    const resumo = l => l.map(d => `${d.qtd}x ${d.geral ? 'geral ' : ''}${d.ddr ? 'DDR ' : ''}${d.polos} ${d.corrente} A ${d.curva} [${d.circuitos}]`);
    assert.deepEqual(resumo(Q.disjuntores(quadros)), ['2x geral 2P 63 A C [Casa 1,Casa 2]', '2x 1P 10 A C [C1,C4]', '1x 1P 16 A C [C2]', '1x 2P 40 A B [C3]']);
    assert.equal(Q.disjuntores(quadros, { ddr: true }).filter(d => d.ddr).length, 3, 'DDR no lugar do disjuntor dos circuitos');
    assert.deepEqual(Q.disjuntores([]), []);
});

test('aparelhagem: contada nos pontos (tomada de 20 A, ligação direta, paralelo e pulsador)', () => {
    const pontos = [
        { id: 1, comodoId: 'c', tipo: 'TUG', pot: 600 }, { id: 2, comodoId: 'c', tipo: 'TUG', pot: 100 }, { id: 3, comodoId: 'c', tipo: 'TUG', pot: 100, tomada220: true },
        { id: 4, comodoId: 'c', tipo: 'TUE', nome: 'Micro-ondas', pot: 1500 }, { id: 5, comodoId: 'b', tipo: 'TUE', nome: 'Chuveiro', pot: 7500 },
        { id: 6, comodoId: 'c', tipo: 'TUE', nome: 'Forno', pot: 5000 },
        { id: 7, comodoId: 'c', tipo: 'INTERRUPTOR', nome: 'Paralelo' }, { id: 8, comodoId: 'c', tipo: 'INTERRUPTOR', nome: 'Paralelo' }, { id: 9, comodoId: 'c', tipo: 'INTERRUPTOR', nome: 'Simples' },
        { id: 10, comodoId: 'c', tipo: 'ILUM' }, { id: 11, comodoId: 'c', tipo: 'ILUM' }, { id: 99, comodoId: 'outro', tipo: 'TUG', pot: 100 }
    ];
    const op = { comodos: [{ id: 'c', area: 20 }, { id: 'b', area: 4 }], pontos, correnteDoPonto: pt => ({ 4: 16, 5: 40, 6: 25 })[pt.id] || 16, ehThreeWay: pt => pt.nome === 'Paralelo' };
    const r = Q.aparelhagem(op);
    assert.deepEqual(r, {
        tomada10: 1, tomada20: 3, ligacaoDireta: 2, conectorAguaQuente: 1, interruptorSimples: 2, interruptorParalelo: 2,
        placas: 8, placasSaidaDeFio: 2, caixas4x2: 10, caixasOctogonais: 3, luminarias: 2, luminariasPequenas: 1
    });
    // pulsador da automação ocupa a caixa, mas o módulo e a placa estão na lista da automação
    const comPulsador = Q.aparelhagem(Object.assign({}, op, { pulsadores: new Set([9]) }));
    assert.deepEqual([comPulsador.interruptorSimples, comPulsador.placas, comPulsador.caixas4x2], [1, 7, 10]);
    // tomada inteligente da automação: idem (antes a tomada comum e a placa entravam em dobro)
    const comTomada = Q.aparelhagem(Object.assign({}, op, { pulsadores: new Set([2]) }));
    assert.deepEqual([comTomada.tomada10, comTomada.placas, comTomada.caixas4x2], [0, 7, 10]);
});

test('ligação direta: aquecimento de água, motores e tudo acima de 20 A', () => {
    const direta = (nome, disj, fases) => Q.tueLigacaoDireta({ nome, fases }, disj);
    assert.deepEqual([direta('Chuveiro', 10), direta('Forno', 20), direta('Forno', 25), direta('Ar 12k', 16), direta('Bomba da piscina', 10), direta('Torno', 16, 3)], [true, false, true, false, true, true]);
});

test('preços pela corrente e pelo tamanho crescem com o dispositivo', () => {
    const cresce = l => l.every((v, i) => !i || v >= l[i - 1]);
    assert.ok(cresce([10, 32, 40, 63, 80, 100, 125, 200].map(a => Q.fatorPrecoDisjuntor(a, false))));
    assert.ok(cresce([40, 63, 80, 100, 125, 150, 200].map(a => Q.fatorPrecoDisjuntor(a, true))));
    assert.ok(cresce([40, 63, 80, 100, 125].map(a => Q.fatorPrecoIdr(a, 'AC'))));
    assert.equal(Q.fatorPrecoDisjuntor(16, false), 1);
    assert.ok(Q.fatorPrecoIdr(40, 'A') > Q.fatorPrecoIdr(40, 'AC'));
    assert.deepEqual([12, 24, 48].map(Q.fatorPrecoQuadro), [0.5, 1, 2]);
});

test('caixas de passagem: cômodo com mais de um eletroduto do quadro e cada andar acima do primeiro', () => {
    const t = (tipo, comodoId, pavimentoId, metros) => ({ tipo, comodoId, pavimentoId, metros });
    assert.equal(Q.caixasDePassagem([t('principal', 'a', 0, 5), t('principal', 'a', 0, 5), t('principal', 'b', 0, 5), t('subida', null, 0, 1), t('subida', null, 1, 4), t('subida', null, 1, 4)]), 2);
    assert.equal(Q.caixasDePassagem([]), 0);
});
