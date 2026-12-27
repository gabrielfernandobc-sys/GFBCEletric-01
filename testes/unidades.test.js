'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../js/unidades.js');
const N = require('../js/nbr5410.js');

const com = o => U.normalizar(o);

test('unidades de fábrica: nenhum texto muda', () => {
    for (const t of ['DN 25 mm (3/4")', '2.5 mm²', '8.0m × 5.0m', 'Baixa (0.30m)', '5500 W']) assert.equal(U.texto(t, U.PADRAO), t);
    assert.deepEqual(com({ cabos: 'xx', eletrodutos: 'pol', outro: 1 }), { ...U.PADRAO, eletrodutos: 'pol' });
    assert.deepEqual(com('lixo'), { ...U.PADRAO });
});

test('eletrodutos: toda medida do app tem polegada, igual à das tabelas de cálculo e das distribuidoras', () => {
    N.ELETRODUTOS_DN.forEach(e => assert.equal(U.POLEGADAS[e.dn], e.polegadas));
    const listas = Object.values(N.CONCESSIONARIAS).flatMap(c => [...(c.categorias || []), ...(c.categorias220380 || [])]).filter(c => c.tubo);
    assert.ok(listas.length > 20);
    listas.forEach(c => {
        const [, dn, pol] = /^(\d+) mm \((.+)\)$/.exec(c.tubo);
        assert.equal(U.POLEGADAS[dn], pol, c.tubo);
        assert.equal(U.texto(c.tubo, com({ eletrodutos: 'pol' })), pol);
        assert.equal(U.texto(c.tubo, com({ eletrodutos: 'mm' })), `DN ${dn} mm`);
    });
});

test('eletrodutos: textos com DN, com aspas escapadas e rótulos do quadro', () => {
    const pol = com({ eletrodutos: 'pol' }), mm = com({ eletrodutos: 'mm' });
    assert.equal(U.texto('Corrugado DN 40 mm (1.1/4") • 35%', pol), 'Corrugado 1.1/4" • 35%');
    assert.equal(U.texto('DN 25 mm (3/4&quot;)', pol), '3/4&quot;');
    assert.equal(U.texto('42% em DN 32 (máx. 40%)', pol), '42% em 1" (máx. 40%)');
    assert.equal(U.texto('DN 25 (3/4") e DN 20 mm', pol), '3/4" e 1/2"');
    assert.equal(U.texto('previsto (DN 60): use dois', pol), 'previsto (2"): use dois');
    assert.equal(U.texto('Haste 5/8" 2.40m', pol), 'Haste 5/8" 2.40m');
    assert.deepEqual([U.PADRAO, pol, mm].map(p => U.eletroduto(25, p)), ['DN 25 (3/4")', '3/4"', 'DN 25 mm']);
    assert.deepEqual([U.PADRAO, pol, mm].map(p => U.eletrodutoLinhas(25, p)), [['DN 25', '3/4"'], ['3/4"'], ['DN 25']]);
});

test('cabos: AWG ao lado do mm² em todas as seções, sem repetir e sem mexer na resistividade', () => {
    const awg = com({ cabos: 'awg' });
    N.SECOES_PADRONIZADAS.forEach(s => assert.ok(U.AWG[s], `AWG de ${s} mm²`));
    assert.equal(U.texto('2.5 mm²', awg), '2.5 mm² (≈ 14 AWG)');
    assert.equal(U.texto('Cabo 2,5 mm² azul', awg), 'Cabo 2,5 mm² (≈ 14 AWG) azul');
    assert.equal(U.texto('10.0 mm²', awg), '10.0 mm² (≈ 8 AWG)');
    assert.equal(U.texto(U.texto('6 mm²', awg), awg), '6 mm² (≈ 10 AWG)');
    assert.equal(U.texto('ρ = 0,0221 Ω·mm²/m', awg), 'ρ = 0,0221 Ω·mm²/m');
    // a equivalência fica perto da área real do AWG: d(mm) = 0,127 · 92^((36 − n)/39)
    const area = r => { const m = /^(\d+)(\/0)? (AWG|kcmil)$/.exec(r); if (m[3] === 'kcmil') return m[1] * 0.5067; const n = m[2] ? 1 - Number(m[1]) : Number(m[1]); return Math.PI / 4 * (0.127 * 92 ** ((36 - n) / 39)) ** 2; };
    Object.entries(U.AWG).forEach(([s, r]) => assert.ok(Math.abs(area(r) / s - 1) < 0.2, `${s} mm² ≈ ${r} (${area(r).toFixed(2)})`));
});

test('planta e alturas: cm e mm nas dimensões; áreas e comprimentos de cabo continuam em metros', () => {
    const cm = com({ planta: 'cm' }), alt = com({ alturas: 'cm' });
    assert.equal(U.cota(3.5, 2, { p: U.PADRAO }), '3,50 m');
    assert.equal(U.cota(3.5, 2, { p: cm }), '350 cm');
    assert.equal(U.cota(3.456, 2, { p: com({ planta: 'mm' }) }), '3456 mm');
    assert.equal(U.cota(8, 1, { p: U.PADRAO, junto: true, ponto: true }), '8.0m');
    assert.equal(U.texto('8.0m × 5.0m', cm), '800cm × 500cm');
    assert.equal(U.texto('Lavabo 0.80×1.20m', cm), 'Lavabo 80×120cm');
    assert.equal(U.texto('12.0m² (Perím: 14.0m)', cm), '12.0m² (Perím: 1400cm)');
    for (const t of ['3 × 12 m', '15 m', '20.5 m²', '2 × 0,75 mm²']) assert.equal(U.texto(t, cm), t);
    assert.equal(U.texto('Baixa (0.30m)', alt), 'Baixa (30cm)');
    assert.equal(U.texto('média 1,20 m', alt), 'média 120 cm');
    for (const t of ['1.20m²', '11,20 m', '0.80×1.20m', '2,00 mm']) assert.equal(U.texto(t, alt), t);
});

test('potência: kW e kVA a partir de 1000', () => {
    const kw = com({ potencia: 'kw' });
    assert.equal(U.texto('Chuveiro 5500W', kw), 'Chuveiro 5,5kW');
    assert.equal(U.texto('1270 VA (127V)', kw), '1,27 kVA (127V)');
    assert.equal(U.texto('12.345 W', kw), '12,35 kW');
    for (const t of ['600 VA', '1200 Watts', '1000 W/m²', '7,5 kW']) assert.equal(U.texto(t, kw), t);
});

test('profundo: linhas do Excel e blocos do Word, sem mudar o original nem os números', () => {
    const linhas = [['Item', 'DN 20 mm (1/2")', 12, null], [{ texto: '2,5 mm²', negrito: true }]];
    const r = U.profundo(linhas, com({ eletrodutos: 'pol', cabos: 'awg' }));
    assert.deepEqual(r, [['Item', '1/2"', 12, null], [{ texto: '2,5 mm² (≈ 14 AWG)', negrito: true }]]);
    assert.equal(linhas[0][1], 'DN 20 mm (1/2")');
});
