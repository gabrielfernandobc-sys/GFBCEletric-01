'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../js/nbr5410.js');

const perto = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= (tol || 1e-9), `${msg || ''} ${a} ≠ ${b}`);
const valores = faixas => faixas.map(f => [f.ate, f.fd]);

test('fatores: todo valor "norma" traz norma, revisão, tabela, página e data da conferência', () => {
    for (const [id, p] of Object.entries(N.PERFIS_FATORES)) {
        assert.equal(p.id, id);
        assert.ok(N.ORIGENS_FATOR[p.origem], `${id}: origem conhecida`);
        const itens = [p.ilumTug, ...p.grupos];
        for (const item of itens) {
            const origem = item.origem || p.origem;
            assert.ok(N.ORIGENS_FATOR[origem], `${id}: origem de ${item.id || 'ilumTug'}`);
            if (origem === 'norma') {
                assert.ok(item.tabela && Number.isInteger(item.pagina), `${id} ${item.id || 'ilumTug'}: tabela e página`);
                assert.ok(p.fonte.norma && p.fonte.revisao && /^\d{4}-\d{2}-\d{2}$/.test(p.fonte.conferidoEm) && p.fonte.arquivo, `${id}: norma, revisão, data e arquivo conferido`);
            }
        }
        // faixas de iluminação e tomadas contíguas, começando em 0; fatores entre 0 e 1
        p.ilumTug.faixas.forEach((f, i) => {
            assert.ok(f.ate > f.de && f.fd > 0 && f.fd <= 1, `${id} faixa ${i}`);
            if (i === 0) assert.equal(f.de, 0); else assert.equal(f.de, p.ilumTug.faixas[i - 1].ate, `${id} faixa ${i} contígua`);
        });
        // faixas por quantidade crescentes; toda classe de aparelho cai em algum grupo; "outros" existe
        for (const g of p.grupos) {
            if (g.regra.tipo === 'quantidade') g.regra.faixas.forEach((f, i) => {
                assert.ok(f.fd > 0 && f.fd <= 1, `${id} ${g.id}`);
                if (i > 0) assert.ok(f.ate > g.regra.faixas[i - 1].ate, `${id} ${g.id} faixa ${i}`);
            });
        }
        assert.ok(p.grupos.some(g => g.classes.includes('outros')), `${id}: grupo dos demais aparelhos`);
        const classes = p.grupos.flatMap(g => g.classes);
        assert.equal(new Set(classes).size, classes.length, `${id}: cada classe em um só grupo`);
    }
    // só há "norma" onde o PDF foi conferido: CEMIG ND-5.1 e Neoenergia DIS-NOR-030
    const normas = Object.values(N.CONCESSIONARIAS).filter(c => N.situacaoFatores(c.id).origemGeral === 'norma').map(c => c.id).sort();
    assert.deepEqual(normas, ['cemig', 'neoenergia']);
    assert.deepEqual(Object.values(N.CONCESSIONARIAS).filter(c => N.situacaoFatores(c.id).origemGeral === 'conhecido').map(c => c.id), []);
});

test('CEMIG ND-5.1 (mar/2026), valores conferidos no PDF: Tabelas 10, 13, 14 e 15', () => {
    const p = N.PERFIS_FATORES.cemig_nd51;
    assert.deepEqual(p.ilumTug.faixas.map(f => f.fd), [0.86, 0.81, 0.76, 0.72, 0.68, 0.64, 0.60, 0.57, 0.54, 0.52, 0.45]);
    assert.deepEqual([p.ilumTug.modo, p.ilumTug.tabela, p.ilumTug.pagina], ['total', 'Tabela 10', 73]);
    assert.deepEqual(valores(N.CEMIG_TABELA_13), [[1, 1], [2, 0.92], [3, 0.84], [4, 0.76], [5, 0.70], [6, 0.65], [7, 0.60], [8, 0.57], [9, 0.54], [10, 0.52],
        [11, 0.49], [12, 0.48], [13, 0.46], [14, 0.45], [15, 0.44], [16, 0.43], [17, 0.42], [18, 0.41], [19, 0.40], [20, 0.40], [21, 0.39], [22, 0.39], [23, 0.39],
        [24, 0.38], [25, 0.38], [30, 0.37], [40, 0.36], [50, 0.35], [60, 0.34], [9999, 0.33]]);
    // grupos b1 a b5 e c separados (item 8.2.3), todos pela Tabela 13; motores pelas Tabelas 14 e 15
    assert.deepEqual(p.grupos.map(g => [g.id, g.regra.tipo]), [['b1', 'quantidade'], ['b2', 'quantidade'], ['b3', 'quantidade'], ['b4', 'quantidade'],
        ['b5', 'quantidade'], ['c', 'quantidade'], ['d', 'motoresCemig'], ['ve', 'fixo']]);
    assert.deepEqual(N.CEMIG_TABELA_14.find(l => l[0] === 1), [1, 1.10, 1.49, 1.19, 1.04, 0.89]);
    assert.deepEqual(N.CEMIG_TABELA_14.find(l => l[0] === 0.5), [0.5, 0.66, 0.92, 0.74, 0.64, 0.55]);
    assert.deepEqual(N.CEMIG_TABELA_15.find(l => l[0] === 10), [10, 9.68, 10.76, 8.61, 7.53, 6.46]);
    assert.deepEqual(N.CEMIG_TABELA_15.find(l => l[0] === 75), [75, 62.73, 70.48, null, null, null]);
    // exemplo da própria Tabela 14: 2 motores de ½ cv + 4 de 1 cv + 1 de 2 cv (7 motores, coluna IV) = 6,12 kVA
    const motores = [0.66, 0.66, 1.10, 1.10, 1.10, 1.10, 2.07].map(kw => N.demandaMotorCemig(kw, false, 7));
    perto(motores.reduce((a, b) => a + b, 0), 6.12, 1e-9, 'exemplo da Tabela 14');
    assert.equal(N.demandaMotorCemig(1.10, false, 1), 1.49);
    assert.equal(N.demandaMotorCemig(9.68, true, 2), 8.61);
    // cálculo: chuveiros e fornos em grupos separados, cada um com o seu fator
    const d = N.calcularDemanda(1000, 0, [{ nome: 'Chuveiro A', pot: 5000 }, { nome: 'Chuveiro B', pot: 5000 }, { nome: 'Forno elétrico', pot: 2000 }, { nome: 'Cooktop', pot: 6000 }], 'bifasico', 'cemig');
    assert.deepEqual(d.grupos.map(g => [g.id, g.qtd, g.fd]), [['b1', 2, 0.92], ['b3', 2, 0.92]]);
    assert.ok(d.fatores.usados.every(f => f.origem === 'norma'));
    assert.match(d.fatores.resumo, /^CEMIG ND-5\.1, Tabela 10, Tabela 13$/);
});

test('Neoenergia DIS-NOR-030 rev. 04, valores conferidos no PDF: Tabelas 6 a 10, 13, 14 e 16 e o exemplo da norma', () => {
    const p = N.PERFIS_FATORES.neoenergia_disnor030;
    assert.deepEqual(p.ilumTug.faixas.map(f => f.fd), [0.86, 0.75, 0.66, 0.59, 0.52, 0.45, 0.40, 0.35, 0.31, 0.27, 0.24]);
    assert.deepEqual([p.ilumTug.modo, p.ilumTug.tabela, p.ilumTug.pagina], ['total', 'Tabela 6', 58]);
    const g = id => p.grupos.find(x => x.id === id);
    assert.deepEqual(g('b').regra.faixas.map(f => f.fd), [1, 1, 0.84, 0.76, 0.70, 0.65, 0.60, 0.57, 0.54, 0.52, 0.49, 0.48, 0.46, 0.45, 0.44, 0.43, 0.42, 0.41, 0.40, 0.40, 0.39, 0.39, 0.39, 0.38, 0.38, 0.38]);
    assert.deepEqual(valores(g('c').regra.faixas), [[1, 1], [2, 0.72], [9999, 0.62]]);
    assert.deepEqual(valores(g('d').regra.faixas), [[1, 1], [4, 0.70], [6, 0.60], [9999, 0.50]]);
    assert.deepEqual(valores(g('e').regra.faixas), [[1, 1], [2, 0.60], [3, 0.48], [4, 0.40], [5, 0.37], [6, 0.35], [7, 0.33], [8, 0.32], [9, 0.31], [11, 0.30], [15, 0.28], [9999, 0.26]]);
    assert.deepEqual([g('f').regra, g('f').tabela], [{ tipo: 'fixo', fd: 1 }, 'item 6.27.6 (uso residencial)']);
    assert.deepEqual(g('g').regra, { tipo: 'maior', maior: 1, demais: 0.5 });
    assert.deepEqual(valores(g('i').regra.faixas), [[1, 1], [2, 0.56], [3, 0.47], [9999, 0.39]]);
    assert.deepEqual(valores(g('j').regra.faixas), [[10, 1], [20, 0.90], [30, 0.82], [40, 0.80], [50, 0.77], [9999, 0.75]]);
    assert.deepEqual(p.grupos.map(x => [x.id, x.tabela, x.pagina]).filter(x => x[0] !== 'outros'), [['b', 'Tabela 7', 59], ['c', 'Tabela 8', 59], ['d', 'Tabela 9', 59],
        ['e', 'Tabela 10', 60], ['f', 'item 6.27.6 (uso residencial)', 43], ['g', 'Tabela 14', 61], ['i', 'Tabela 16', 61], ['j', 'Tabela 13', 61]]);
    // exemplo 3 da DIS-NOR-030 (residência trifásica): a = 4,2 kW × 0,52; b = 20 kW × 0,65 (6 aparelhos);
    // d = 6 kW × 0,70 (3 aparelhos); f = ar a 1,00; g = maior motor × 1 + demais × 0,5
    const tues = [
        ...Array.from({ length: 4 }, (_, i) => ({ nome: `Chuveiro ${i + 1}`, pot: 4000 })), { nome: 'Torneira elétrica', pot: 3000 }, { nome: 'Ferro elétrico', pot: 1000 },
        { nome: 'Forno elétrico', pot: 1500 }, { nome: 'Máquina de lavar louças', pot: 2000 }, { nome: 'Secadora de roupas', pot: 2500 },
        { nome: 'Ar condicionado janela', pot: 1900 }, { nome: 'Ar condicionado janela 2', pot: 1900 },
        { nome: 'Motor trifásico 1 cv', pot: 1050 }, { nome: 'Motor trifásico 1 cv B', pot: 1050 }
    ];
    const d = N.calcularDemanda(3000, 1200, tues, 'trifasico', 'neoenergia');
    perto(d.parcelaA.demKW, 4.2 * 0.52);
    const por = id => d.grupos.find(x => x.id === id);
    assert.deepEqual([por('b').qtd, por('b').fd], [6, 0.65]);
    perto(por('b').demKW, 13);
    assert.deepEqual([por('d').qtd, por('d').fd], [3, 0.70]);
    perto(por('d').demKW, 4.2);
    assert.equal(por('f').fd, 1);
    perto(por('g').demKW, 1.05 + 0.525);
    assert.ok(d.fatores.usados.every(f => f.origem === 'norma'), JSON.stringify(d.fatores.pendentes));
    assert.match(d.parcelaA.fonte, /^Neoenergia DIS-NOR-030 \(rev\. 04, aprovada em 11\/07\/2023\), Tabela 6, pág\. 58 — conferida em 29\/11\/2026$/);
});

test('fatores sem PDF: referência do grupo econômico e, na falta, a regional; nunca "norma"', () => {
    // CPFL (SP): sem norma nem grupo com norma → referência regional do Sudeste (CEMIG ND-5.1), como referência
    const cpfl = N.resolverFatores('cpfl', 'SP');
    assert.deepEqual([cpfl.via, cpfl.regiao, cpfl.perfil.id], ['regiao', 'Sudeste', 'cemig_nd51']);
    const d = N.calcularDemanda(2000, 2000, [{ nome: 'Chuveiro', pot: 5500 }], 'bifasico', 'cpfl', '127/220', { uf: 'SP' });
    assert.ok(d.fatores.usados.length > 0 && d.fatores.usados.every(f => f.origem === 'referencia'));
    assert.equal(d.fatores.pendentes.length, d.fatores.usados.length);
    assert.match(d.parcelaA.fonte, /^Valor de referência regional \(Sudeste\), da CEMIG ND-5\.1, Tabela 10 — confira com a norma da concessionária$/);
    assert.equal(d.fatores.resumo, 'valor de referência — confira com a norma da concessionária');
    // Equatorial: a UF do projeto escolhe a região (RS → Sul, sem norma conferida: tabela nacional; MA → Nordeste)
    assert.deepEqual([N.resolverFatores('equatorial', 'RS').regiao, N.resolverFatores('equatorial', 'RS').perfil.id], ['Sul', 'nacional']);
    assert.deepEqual([N.resolverFatores('equatorial', 'MA').regiao, N.resolverFatores('equatorial', 'MA').perfil.id], ['Nordeste', 'neoenergia_disnor030']);
    // UF que a distribuidora não atende: vale a região da própria distribuidora
    assert.equal(N.resolverFatores('celesc', 'BA').regiao, 'Sul');
    // grupo econômico com norma: um membro sem norma própria usa a do grupo, como referência
    const membro = N.resolverFatores({ id: 'x', grupo: 'Neoenergia', ufs: ['SP'] }, 'SP');
    assert.deepEqual([membro.via, membro.perfil.id, membro.descrever(membro.perfil.ilumTug).origem], ['grupo', 'neoenergia_disnor030', 'referencia']);
    assert.match(membro.descrever(membro.perfil.ilumTug).fonte, /^Valor de referência do grupo Neoenergia, da Neoenergia DIS-NOR-030, Tabela 6/);
    // distribuidoras novas sem tabela própria: categorias do grupo (Enel → Enel SP) ou da região
    const enelCe = N.calcularDemanda(2000, 2000, [], 'monofasico', 'enel_ce', '220/380');
    assert.deepEqual([enelCe.categoriasOrigem.via, enelCe.categoriasOrigem.de, enelCe.fatores.regiao], ['grupo', 'enel_sp', 'Nordeste']);
    assert.equal(enelCe.fonteCategorias, null);
    assert.deepEqual([N.resolverCategorias(N.CONCESSIONARIAS.amazonas_energia).via, N.resolverCategorias(N.CONCESSIONARIAS.amazonas_energia).de.id], ['regiao', 'prodist_nacional']);
    // a própria norma conferida
    const neo = N.situacaoFatores('neoenergia');
    assert.deepEqual([neo.via, neo.origemGeral], ['distribuidora', 'norma']);
    assert.ok(neo.itens.filter(i => i.origem === 'referencia').every(i => /outros|ve/.test(i.id)));
});

test('regiões, UFs e grupos: toda UF tem distribuidora sugerida que a atende', () => {
    assert.equal(N.UFS.length, 27);
    assert.deepEqual([...new Set(Object.values(N.REGIAO_DA_UF))].sort(), [...N.REGIOES].sort());
    for (const uf of N.UFS) {
        const lista = N.distribuidorasDaUf(uf);
        assert.ok(lista.length > 0, uf);
        for (const id of lista) assert.ok(N.CONCESSIONARIAS[id].ufs.includes(uf), `${id} atende ${uf}`);
        assert.equal(N.distribuidoraSugerida(uf), lista[0]);
    }
    assert.deepEqual([N.distribuidoraSugerida('MG'), N.distribuidoraSugerida('BA'), N.distribuidoraSugerida('CE'), N.distribuidoraSugerida('SC'), N.distribuidoraSugerida('XX')],
        ['cemig', 'neoenergia', 'enel_ce', 'celesc', 'prodist_nacional']);
    // todas as distribuidoras (menos a referência nacional) têm grupo econômico cadastrado ou null, UFs válidas e aparecem em alguma região
    const porRegiao = N.distribuidorasPorRegiao();
    assert.deepEqual(porRegiao.map(r => r.regiao), N.REGIOES);
    for (const c of Object.values(N.CONCESSIONARIAS)) {
        if (c.id === 'prodist_nacional') continue;
        assert.ok(c.grupo === null || N.GRUPOS_ECONOMICOS[c.grupo], `${c.id}: grupo ${c.grupo}`);
        assert.ok(c.ufs.every(u => N.REGIAO_DA_UF[u]), c.id);
        assert.ok(porRegiao.some(r => r.distribuidoras.includes(c.id)), c.id);
    }
});

test('classe dos aparelhos para os grupos de demanda', () => {
    const casos = {
        'Chuveiro Elétrico Convencional 220V': 'chuveiro', 'Torneira Elétrica Cozinha 127V': 'torneira', 'Boiler 200 L': 'aquecedorAcumulacao',
        'Aquecedor de passagem': 'aquecedorPassagem', 'Forno Elétrico de Embutir Padrão (50L)': 'forno', 'Micro-ondas': 'microondas', 'Forno Micro-ondas': 'microondas',
        'Cooktop por Indução 4 Bocas': 'fogao', 'Fogão elétrico': 'fogao', 'Lava-Louças Grande 14 Serviços': 'lavaLouca', 'Máquina de lavar louças': 'lavaLouca', 'Máquina Lava e Seca Front Load 220V': 'lavaRoupa',
        'Secadora de Roupas por Bomba de Calor': 'secadora', 'Ar Condicionado Split Inverter 12.000 BTU': 'arCond', 'Motor Portão Eletrônico Garagem 220V': 'motor',
        'Triturador de Alimentos de Pia 1 cv 220V': 'motor', 'Bomba d\'água 1 cv': 'bomba', 'Banheira de hidromassagem': 'hidromassagem',
        'Carregador Veicular Wallbox 7 kW (32 A / 220V)': 've', 'Ferro elétrico': 'ferro', 'Cafeteira expresso': 'cafeteira', 'Smart TV 55"/65" 4K LED': 'outros',
        'Secador de Cabelo Portátil 2.000 W': 'outros'
    };
    for (const [nome, classe] of Object.entries(casos)) assert.equal(N.classeAparelhoDemanda(nome), classe, nome);
});
