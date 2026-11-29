'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const DXF = require('../js/exportador-dxf.js');
const ImportadorDXF = require('../js/importador-dxf.js');

const modelo = {
    camadas: [{ nome: 'PAREDES', cor: 7 }, { nome: 'ELETRODUTOS-TETO', cor: 4, tipoLinha: 'DASHED' }, { nome: 'Pontos Iluminação', cor: 2 }],
    entidades: [
        { tipo: 'polilinha', camada: 'PAREDES', pts: [[0, 0], [4, 0], [4, -3.5], [0, -3.5]], fechada: true },
        { tipo: 'polilinha', camada: 'PAREDES', pts: [[4, 0], [7, 0], [7, -3.5], [4, -3.5]], fechada: true },
        { tipo: 'texto', camada: 'TEXTO-AMBIENTES', x: 2, y: -1.75, altura: 0.25, texto: 'SALA', alinhar: 'centro' },
        { tipo: 'texto', camada: 'TEXTO-AMBIENTES', x: 5.5, y: -1.75, altura: 0.25, texto: 'COZINHA', alinhar: 'centro' },
        { tipo: 'circulo', camada: 'Pontos Iluminação', x: 2, y: -1.2, r: 0.15 },
        { tipo: 'linha', camada: 'ELETRODUTOS-TETO', pts: [[2, -1.2], [5.5, -1.2]] },
        { tipo: 'texto', camada: 'TEXTO-AMBIENTES', x: 0, y: 1, altura: 0.3, texto: 'Ação — instalação “elétrica” ✓' }
    ]
};

test('DXF: R12 em metros, camadas com cor e tipo de linha, entidades e fim de arquivo', () => {
    const t = DXF.gerar(modelo);
    assert.match(t, /\$ACADVER\r\n  1\r\nAC1009/);
    assert.match(t, /\$INSUNITS\r\n 70\r\n6/);
    assert.match(t, /\$DWGCODEPAGE\r\n  3\r\nANSI_1252/);
    assert.match(t, /  0\r\nLAYER\r\n  2\r\nELETRODUTOS-TETO\r\n 70\r\n0\r\n 62\r\n4\r\n  6\r\nDASHED/);
    assert.match(t, /  2\r\nPONTOS_ILUMINACAO/, 'nome de camada sem acento e espaço');
    assert.equal((t.match(/\r\nPOLYLINE\r\n/g) || []).length, 2);
    assert.equal((t.match(/\r\nVERTEX\r\n/g) || []).length, 8);
    assert.equal((t.match(/\r\nSEQEND\r\n/g) || []).length, 2);
    assert.match(t, /\r\nCIRCLE\r\n/);
    assert.match(t, /\$EXTMIN\r\n 10\r\n0\r\n 20\r\n-3\.5/);
    assert.ok(t.endsWith('  0\r\nEOF\r\n'));
    // linhas sempre em pares código/valor
    assert.equal(t.trimEnd().split('\r\n').length % 2, 0);
});

test('DXF: texto em Windows-1252 com acentos; fora dele, \\U+XXXX', () => {
    const t = DXF.gerar(modelo);
    assert.ok(t.includes('Ação — instalação “elétrica” \\U+2713'));
    const bytes = DXF.gerarBytes(modelo);
    const latin = Buffer.from(bytes).toString('latin1');
    assert.ok(latin.includes('A\xe7\xe3o \x97 instala\xe7\xe3o \x93el\xe9trica\x94'), 'ç, ã, travessão e aspas em cp1252');
    assert.equal(DXF.nomeCamada('Eletrodutos (piso) 2º'), 'ELETRODUTOS_PISO_2');
});

test('DXF: o importador do próprio app lê o arquivo exportado (ida e volta)', () => {
    const r = ImportadorDXF.analisar(Buffer.from(DXF.gerarBytes(modelo)).toString('latin1'));
    assert.equal(r.unidade, 'metros');
    const comodos = r.comodos.map(c => ({ nome: c.nome, l: Math.round(Math.max(c.largura, c.comprimento) * 10) / 10, c: Math.round(Math.min(c.largura, c.comprimento) * 10) / 10 }))
        .sort((a, b) => a.nome.localeCompare(b.nome));
    assert.deepEqual(comodos, [{ nome: 'Cozinha', l: 3.5, c: 3 }, { nome: 'Sala', l: 4, c: 3.5 }]);
});
