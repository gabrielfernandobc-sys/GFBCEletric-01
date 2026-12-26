// Testes das metragens de fios e eletrodutos medidas no desenho (js/metragens.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/metragens.js');
const N = require('../js/nbr5410.js');

const perto = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg || ''} ${a} ≠ ${b}`);
const f = c => ({ tipo: 'F', circ: c }), n = c => ({ tipo: 'N', circ: c }), r = c => ({ tipo: 'R', circ: c }), t = { tipo: 'T' };
const perfil = (extra) => Object.assign({ pe: 2.8, passagem: 'teto', sobra: 0.3, vQuadro: 1.2, prumada: 0, altura: pt => pt.h }, extra);

// quadro (0,0) → luz a 5 m; interruptor a 1 m da luz (h 1,10 m); tomada A a 2 m (h 0,30 m) e B a 3 m de A, em sequência
function comodo(escala, extra) {
    const q = { x: 0, y: 0 }, p = (x, y, h) => ({ x: x * escala, y: y * escala, h });
    const luz = p(5, 0), inter = p(5, 1, 1.1), a = p(7, 0, 0.3), b = p(7, 3, 0.3);
    return Object.assign({
        id: 'sala', pavimentoId: 'p0', circIlum: 1, perfil: perfil(),
        trechos: [
            { tipo: 'principal', de: q, para: luz, condutores: [f(1), n(1), f(2), n(2), t] },
            { tipo: 'interruptor', de: luz, para: inter, pontoId: 'i', condutores: [f(1), r(1)] },
            { tipo: 'tug', de: luz, para: a, pontoId: 'a', circuitoPonto: 2, condutores: [f(2), n(2), t] },
            { tipo: 'tug', de: a, para: b, pontoId: 'b', circuitoPonto: 2, condutores: [f(2), n(2), t] }
        ]
    }, extra);
}

test('medir: fios e distâncias conferidos à mão (laje, 0,30 m de ponta em cada caixa)', () => {
    const m = M.medir({ escala: 10, fatorCurva: 1, comodos: [comodo(10)] });
    // subida 1,2 + principal 5 + descida até a tomada (2 + 2,5) + 3 m pela parede, com 0,6 m de pontas por trecho
    perto(m.porCircuito[2].fios.F, 1.8 + 5.6 + 5.1 + 3.6);
    perto(m.porCircuito[2].fios.N, m.porCircuito[2].fios.F);
    // iluminação: fase até o interruptor, neutro só até a luz, retorno do interruptor
    perto(m.porCircuito[1].fios.F, 1.8 + 5.6 + 3.3);
    perto(m.porCircuito[1].fios.N, 1.8 + 5.6);
    perto(m.porCircuito[1].fios.R, 3.3);
    assert.deepEqual(m.porCircuito[2].destinos.map(d => [d.id, Math.round(d.dist * 10) / 10]), [['a', 10.7], ['b', 13.7]]);
    perto(m.trechos.reduce((s, x) => s + x.metros, 0), 1.2 + 5 + 2.7 + 4.5 + 3, 'eletroduto');
});

test('medir: o zoom do desenho não muda as metragens', () => {
    const total = e => { const m = M.medir({ escala: e, comodos: [comodo(e)] }); return m.trechos.reduce((s, x) => s + x.metros, 0) + m.porCircuito[2].fios.F; };
    perto(total(10), total(37.5));
    perto(total(10), total(160));
});

test('medir: a subida do quadro conta uma vez por circuito e por andar, não por cômodo', () => {
    const dois = M.medir({ escala: 10, comodos: [comodo(10), comodo(10, { id: 'quarto' })] });
    assert.equal(dois.trechos.filter(x => x.tipo === 'subida').length, 1);
    const andares = M.medir({ escala: 10, comodos: [comodo(10), comodo(10, { id: 'quarto', pavimentoId: 'p1', perfil: perfil({ prumada: 3 }) })] });
    const subidas = andares.trechos.filter(x => x.tipo === 'subida').map(x => x.metros);
    assert.deepEqual(subidas.map(v => Math.round(v * 10) / 10), [1.2, 4.2]);
});

test('medir: acima do agrupamento da premissa o trecho vira eletrodutos em paralelo; TUE de corrente alta vai sozinha', () => {
    const c = comodo(10);
    c.trechos = [{ tipo: 'principal', de: { x: 0, y: 0 }, para: { x: 50, y: 0 }, condutores: [1, 2, 3, 4, 5].flatMap(i => [f(i), n(i)]).concat([t]) }];
    const grupos = op => M.medir(Object.assign({ escala: 10, comodos: [c] }, op)).trechos.filter(x => x.tipo === 'principal').map(x => x.circuitos);
    assert.deepEqual(grupos({ circuitosPorEletroduto: 3 }), [[1, 2, 3], [4, 5]]);
    assert.deepEqual(grupos({ circuitosPorEletroduto: 3, circuitosExclusivos: new Set([2]) }), [[2], [1, 3, 4], [5]]);
    // cada eletroduto leva a sua proteção
    const m = M.medir({ escala: 10, circuitosPorEletroduto: 3, comodos: [c] });
    m.trechos.forEach(x => assert.equal(x.condutores.filter(k => k.tipo === 'T').length, 1));
});

test('distanciaEquivalente: Σ P·d / Σ P; nas tomadas, 10 A na mais distante', () => {
    perto(M.distanciaEquivalente([{ dist: 10, pot: 100 }, { dist: 20, pot: 300 }], { corrente: 3 }), 17.5);
    perto(M.distanciaEquivalente([{ dist: 10, pot: 600 }, { dist: 20, pot: 600 }], { corrente: 20, tomadas: true }), (10 * 20 + 10 * 15) / 20);
    perto(M.distanciaEquivalente([{ dist: 10, pot: 100 }, { dist: 20, pot: 100 }], { corrente: 5, tomadas: true }), 20);
    assert.equal(M.distanciaEquivalente([], { corrente: 5 }), 0);
});

test('consolidar: eletroduto por diâmetro e um PE por eletroduto, na maior seção dos circuitos', () => {
    const m = M.medir({ escala: 10, fatorCurva: 1, comodos: [comodo(10)] });
    const c = M.consolidar(m.trechos, { 1: { secao: 1.5, secaoPE: 1.5, fator: 1 }, 2: { secao: 2.5, secaoPE: 2.5, fator: 1 } }, N.dimensionarEletrodutoPorOcupacao);
    perto(c.metrosEletroduto, 16.4);
    perto(Object.values(c.eletrodutos).reduce((s, e) => s + e.metros, 0), 16.4);
    // PE: subida, principal e as duas tomadas (o trecho do interruptor não leva T neste desenho)
    perto(c.pe[2.5].metros, 1.8 + 5.6 + 5.1 + 3.6);
    assert.deepEqual([...c.pe[2.5].circuitos].sort(), [1, 2]);
    assert.equal(c.maxCircuitos, 2);
    // comprimento informado à mão no circuito 2 (o dobro) estica os trechos dele
    const dobro = M.consolidar(m.trechos, { 1: { secao: 1.5, fator: 1 }, 2: { secao: 2.5, fator: 2 } }, N.dimensionarEletrodutoPorOcupacao);
    perto(dobro.metrosEletroduto, 2 * (1.2 + 5 + 4.5 + 3) + 2.7);
});

test('chegadasNoQuadro: um eletroduto por grupo de circuitos e por andar, mais os dedicados; só os circuitos do quadro', () => {
    const c = id => comodo(10, { id, pavimentoId: id, trechos: [{ tipo: 'principal', de: { x: 0, y: 0 }, para: { x: 50, y: 0 }, condutores: [1, 2, 3, 4].flatMap(i => [f(i), n(i)]).concat([t]) }] });
    const { trechos } = M.medir({ escala: 10, circuitosPorEletroduto: 3, circuitosExclusivos: new Set([2]), comodos: [c('p0'), c('p1')] });
    trechos.push({ tipo: 'dedicado', pavimentoId: null, metros: 3, condutores: [f(9), n(9), t], circuitos: [9] });
    const circ = nums => Object.fromEntries(nums.map(i => [i, { secao: 2.5, secaoPE: 2.5 }]));
    const chegadas = nums => M.chegadasNoQuadro(trechos, circ(nums), N.dimensionarEletrodutoPorOcupacao);
    assert.deepEqual(chegadas([1, 2, 3, 4, 9]).map(x => [x.pavimentoId, x.circuitos]),
        [['p0', [2]], ['p0', [1, 3, 4]], ['p1', [2]], ['p1', [1, 3, 4]], [null, [9]]]);
    const outro = chegadas([3]);
    assert.deepEqual(outro.map(x => x.circuitos), [[3], [3]]);
    assert.equal(outro[0].condutores.length, 3);                 // F, N e PE: sem os fios dos outros quadros
    assert.equal(outro[0].dn, N.dimensionarEletrodutoPorOcupacao([2.5, 2.5, 2.5]).dn);
});
