'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../js/precos.js');

// Trecho de planilha de Preços de Insumos no formato por estado (até 2024)
const SINAPI_POR_ESTADO = [
    ['SISTEMA NACIONAL DE PESQUISA DE CUSTOS E ÍNDICES DA CONSTRUÇÃO CIVIL'],
    ['PREÇOS DE INSUMOS - MG - MÊS DE COLETA: 10/2026 - NÃO DESONERADO'],
    [],
    ['CODIGO  ', 'DESCRICAO DO INSUMO', 'UNIDADE DE MEDIDA', 'ORIGEM DE PRECO', '  PRECO MEDIANO R$'],
    ['00000981', 'CABO DE COBRE FLEXIVEL ISOLADO, 1,5 MM2, ANTI-CHAMA 450/750 V, PARA INSTALACOES FIXAS', 'M', 'C', '1,72'],
    ['00000982', 'CABO DE COBRE FLEXIVEL ISOLADO, 2,5 MM2, ANTI-CHAMA 450/750 V, PARA INSTALACOES FIXAS', 'M', 'C', '2,61'],
    ['00000983', 'CABO DE COBRE FLEXIVEL ISOLADO, 25 MM2, ANTI-CHAMA 450/750 V, PARA INSTALACOES FIXAS', 'M', 'C', '26,90'],
    ['00009999', 'CABO DE COBRE FLEXIVEL ISOLADO, 2,5 MM2, ANTI-CHAMA 0,6/1 KV, ISOLACAO HEPR, PARA INSTALACOES FIXAS', 'M', 'C', '4,10'],
    ['00000867', 'CABO DE COBRE NU 25 MM2 MEIO-DURO', 'M', 'C', '18,40'],
    ['00002673', 'ELETRODUTO PVC FLEXIVEL CORRUGADO, COR AMARELA, DE 25 MM', 'M', 'C', '2,95'],
    ['00002674', 'ELETRODUTO PVC FLEXIVEL CORRUGADO, REFORCADO, COR LARANJA, DE 25 MM', 'M', 'C', '4,20'],
    ['00034653', 'DISJUNTOR TIPO DIN/IEC, MONOPOLAR DE 6 ATE 32A', 'UN', 'C', '11,80'],
    ['00034709', 'DISJUNTOR TIPO DIN/IEC, BIPOLAR DE 6 ATE 32A', 'UN', 'C', '38,10'],
    ['00039444', 'INTERRUPTOR DIFERENCIAL RESIDUAL (DR), 2 POLOS, 25 A, 30 MA', 'UN', 'C', '131,00'],
    ['00038191', 'TOMADA 2P+T 10A, 250V (APENAS MODULO)', 'UN', 'C', '8,10'],
    ['00038192', 'TOMADA 2P+T 20A, 250V (APENAS MODULO)', 'UN', 'C', '9,90'],
    ['00038193', 'INTERRUPTOR SIMPLES 10A, 250V (APENAS MODULO)', 'UN', 'C', '7,40'],
    ['00038194', 'INTERRUPTOR PARALELO 10A, 250V (APENAS MODULO)', 'UN', 'C', '11,20'],
    ['00012345', 'CAIXA DE LUZ 4" X 2" EM PVC', 'UN', 'C', '2,30'],
    ['00012346', 'CAIXA OCTOGONAL 4" X 4" EM PVC, COM FUNDO MOVEL', 'UN', 'C', '4,90'],
    ['00003379', 'HASTE DE ATERRAMENTO EM ACO COM 2,40 M DE COMPRIMENTO E DN = 5/8", REVESTIDA COM CAMADA DE COBRE', 'UN', 'C', '46,00'],
    ['00020111', 'FITA ISOLANTE ADESIVA ANTICHAMA, USO ATE 750 V, EM ROLO DE 19 MM X 20 M', 'UN', 'C', '8,50'],
    ['00099999', 'CIMENTO PORTLAND COMPOSTO CP II-32', 'KG', 'C', '0,80']
];

test('preços: lê números no formato brasileiro', () => {
    assert.equal(P.lerPreco('1.234,56'), 1234.56);
    assert.equal(P.lerPreco('R$ 7,90'), 7.9);
    assert.equal(P.lerPreco(12.345), 12.35);
    assert.ok(Number.isNaN(P.lerPreco('')));
});

test('SINAPI no formato por estado: casa os materiais pela descrição e evita os parecidos', () => {
    const r = P.casarSinapi(SINAPI_POR_ESTADO, 'MG');
    assert.equal(r.cabecalho.formato, 'por-estado');
    assert.equal(P.mesReferencia('SINAPI_Preco_Ref_Insumos_MG_202610_NaoDesonerado.xlsx'), '10/2026');
    assert.equal(P.mesReferencia('planilha.xlsx', SINAPI_POR_ESTADO), '10/2026');
    assert.equal(P.ufDoArquivo('SINAPI_Preco_Ref_Insumos_MG_202610_NaoDesonerado.xlsx'), 'MG');
    const por = k => r.encontrados.find(e => `${e.cat}/${e.chave}` === k);
    assert.deepEqual([por('cabos/1.5').preco, por('cabos/2.5').preco, por('cabos/25.0').preco], [1.72, 2.61, 26.9]);
    assert.equal(por('cabosEpr/2.5').codigo, '00009999', 'o cabo 0,6/1 kV não entra no lugar do 750 V');
    assert.equal(por('cabos/2.5').codigo, '00000982');
    assert.equal(por('eletrodutos/25').preco, 2.95, 'o reforçado fica de fora');
    assert.equal(por('aterramento/cabo_nu').preco, 18.4);
    assert.equal(por('protecao/disj1p').preco, 11.8);
    assert.equal(por('protecao/idr').preco, 131);
    assert.deepEqual([por('aparelhagem/tomada10a').preco, por('aparelhagem/tomada20a').preco], [8.1, 9.9]);
    assert.deepEqual([por('aparelhagem/interruptor_simples').preco, por('aparelhagem/interruptor_paralelo').preco], [7.4, 11.2]);
    assert.deepEqual([por('caixas/4x2').preco, por('caixas/octogonal').preco], [2.3, 4.9]);
    assert.equal(por('caixas/4x4'), undefined, 'a octogonal não vira caixa 4x4');
    assert.equal(por('aterramento/haste').preco, 46);
    assert.equal(por('insumos/fita_isolante').preco, 8.5);
    assert.ok(r.naoEncontrados.includes('Disjuntor DIN tripolar (até 50 A)'));
    assert.ok(!r.encontrados.some(e => /CIMENTO/.test(e.descricao)));
});

test('SINAPI no formato atual (estados em colunas): pede o estado e usa a coluna dele', () => {
    const linhas = [
        ['Classificação', 'Código do Insumo', 'Descrição do Insumo', 'Unidade', 'Origem de Preço', 'AC', 'MG', 'SP'],
        ['MATERIAL', 982, 'CABO DE COBRE FLEXIVEL ISOLADO, 2,5 MM2, ANTI-CHAMA 450/750 V, PARA INSTALACOES FIXAS', 'M', 'C', 3.05, 2.61, 2.7]
    ];
    assert.match(P.casarSinapi(linhas, null).erro, /escolha um destes \(AC, MG, SP\)/);
    const r = P.casarSinapi(linhas, 'SP');
    assert.equal(r.cabecalho.formato, 'estados-em-colunas');
    assert.equal(r.encontrados.find(e => e.chave === '2.5' && e.cat === 'cabos').preco, 2.7);
    assert.match(P.casarSinapi([['x', 'y']], 'MG').erro, /não reconhecida/);
});

test('planilha própria: modelo com todos os materiais e leitura do "Novo preço" (ou do preço)', () => {
    const modelo = P.linhasPlanilhaModelo(null, (cat, chave) => (cat === 'cabos' && chave === '2.5' ? 2.85 : 1));
    assert.deepEqual(modelo[0], ['Categoria', 'Chave', 'Item', 'Unidade', 'Preço atual (R$)', 'Novo preço (R$)']);
    assert.equal(modelo.length, P.ITENS.length + 1);
    const linha25 = modelo.find(l => l[0] === 'cabos' && l[1] === '2.5');
    assert.equal(linha25[4], 2.85);
    linha25[5] = '3,10';
    modelo.find(l => l[0] === 'protecao' && l[1] === 'dps')[5] = 'abc';     // inválido: ignorado
    const lido = P.lerPlanilhaPropria(modelo);
    assert.deepEqual(lido.precos.find(p => p.cat === 'cabos' && p.chave === '2.5'), { cat: 'cabos', chave: '2.5', nome: 'Cabo flexível 450/750 V 2,5 mm²', preco: 3.1 });
    assert.equal(lido.precos.length, P.ITENS.length - 1);
    // planilha do fornecedor só com Item e Preço
    const fornecedor = [['Material', 'Preço'], ['Tomada 2P+T 10 A (módulo)', 'R$ 9,40'], ['Item desconhecido', '5']];
    assert.deepEqual(P.lerPlanilhaPropria(fornecedor), { precos: [{ cat: 'aparelhagem', chave: 'tomada10a', nome: 'Tomada 2P+T 10 A (módulo)', preco: 9.4 }], ignoradas: 1 });
    assert.match(P.lerPlanilhaPropria([['a', 'b']]).erro, /modelo/);
});

test('preços: idade da tabela e aviso depois de 90 dias', () => {
    assert.equal(P.dataDaReferencia('out/2026'), '2026-10-01');
    assert.equal(P.dataDaReferencia('10/2026'), '2026-10-01');
    assert.equal(P.idadeTabelaDias('out/2026', '2026-11-29'), 59);
    assert.equal(P.tabelaDesatualizada('out/2026', '2026-11-29'), false);
    assert.equal(P.tabelaDesatualizada('out/2026', '2027-01-15'), true);
    assert.equal(P.tabelaDesatualizada('sem data', '2027-01-15'), false);
});
