/* =============================================================================
   PRO-ELÉTRICA CAD — ATUALIZAÇÃO DA TABELA DE PREÇOS (funções puras)
   -----------------------------------------------------------------------------
   - SINAPI (Caixa/IBGE): lê a planilha de "Preços de Insumos" que o usuário baixa
     no site da Caixa — formato antigo (um arquivo por estado, coluna "PREÇO
     MEDIANO") ou atual (os estados em colunas) — e casa cada material do app com
     o insumo pela descrição (bitola, diâmetro, polos...). O usuário confere a
     prévia antes de aplicar.
   - Planilha própria: modelo com os materiais do app (Categoria, Chave, Item,
     Unidade, Preço atual, Novo preço) para preencher com os preços do fornecedor.
   - Idade da tabela: aviso quando os preços têm mais de 90 dias.
   As planilhas chegam como linhas (arrays) já lidas pelo SheetJS; aqui não há DOM.

   Uso no navegador:  window.Precos.casarSinapi(linhas, 'MG')
   Uso no Node.js:    const Precos = require('./js/precos.js');
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.Precos = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const UFS = Object.freeze(['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO']);
    const LIMITE_DIAS_TABELA = 90;

    /** Texto em maiúsculas, sem acentos e com espaços simples (para comparar descrições). */
    function normalizar(t) {
        return String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
    }

    /** Preço em número: 12.5, "12,50", "1.234,56", "R$ 7,90". Inválido → NaN. */
    function lerPreco(v) {
        if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) / 100 : NaN;
        let s = String(v == null ? '' : v).replace(/R\$|\s/g, '');
        if (!s) return NaN;
        if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
        const n = Number(s);
        return isFinite(n) ? Math.round(n * 100) / 100 : NaN;
    }

    const secao = mm => new RegExp(`\\b${String(mm).replace('.', ',')} ?MM(2|²)`);   // "2,5 MM2", "16MM²"
    const bit = (mm) => String(mm).replace('.', ',');

    /**
     * Materiais do app (categoria e chave de state.tabelaPrecos) e como reconhecer o insumo na SINAPI:
     * `todos` = expressões que a descrição normalizada precisa ter; `nenhum` = que não pode ter.
     */
    const ITENS = [];
    const item = (cat, chave, nome, unidade, todos, nenhum) => ITENS.push(Object.freeze({ cat, chave, nome, unidade, todos: todos || [], nenhum: nenhum || [] }));
    ['1.5', '2.5', '4.0', '6.0', '10.0', '16.0', '25.0'].forEach(mm => {
        item('cabos', mm, `Cabo flexível 450/750 V ${bit(Number(mm))} mm²`, 'm', [/CABO/, /COBRE/, /FLEXIVEL/, /750 ?V/, secao(Number(mm))], [/0,6\/1 ?KV/, /\bNU\b/, /PP\b/, /PARALELO/, /BLINDAD/]);
        item('cabosEpr', mm, `Cabo flexível 0,6/1 kV (EPR/XLPE) ${bit(Number(mm))} mm²`, 'm', [/CABO/, /COBRE/, /0,6\/1 ?KV/, /(HEPR|EPR|XLPE)/, secao(Number(mm))], [/\bNU\b/, /MULTIPOLAR|[2-5] CONDUTORES/]);
    });
    [['20', '1/2"'], ['25', '3/4"'], ['32', '1"']].forEach(([dn]) => item('eletrodutos', dn, `Eletroduto PVC flexível corrugado ${dn} mm`, 'm', [/ELETRODUTO/, /PVC/, /CORRUGAD/, new RegExp(`\\b${dn} ?MM\\b`)], [/REFORCAD/, /PEAD/]));
    item('eletrodutos', 'luva25', 'Luva PVC para eletroduto 3/4"', 'un', [/LUVA/, /PVC/, /ELETRODUTO/, /3\/4"/]);
    item('eletrodutos', 'adaptador25', 'Bucha e arruela (adaptador) 3/4"', 'un', [/(BUCHA|ARRUELA|ADAPTADOR)/, /3\/4"/, /(ELETRODUTO|CAIXA)/]);
    item('caixas', '4x2', 'Caixa de luz 4" x 2" PVC', 'un', [/CAIXA/, /\b4 ?"? ?X ?2\b/, /PVC/], [/TAMPA/, /ESPELHO|PLACA/]);
    item('caixas', 'octogonal', 'Caixa octogonal 4" x 4" PVC (laje)', 'un', [/CAIXA/, /OCTOGONAL/, /PVC/]);
    item('caixas', '4x4', 'Caixa de luz 4" x 4" PVC', 'un', [/CAIXA/, /\b4 ?"? ?X ?4\b/, /PVC/], [/OCTOGONAL/, /TAMPA|ESPELHO|PLACA/]);
    item('protecao', 'disj1p', 'Disjuntor DIN monopolar (até 32 A)', 'un', [/DISJUNTOR/, /(DIN|IEC)/, /MONOPOLAR|UNIPOLAR|1 POLO/], [/DIFERENCIAL|\bDR\b/]);
    item('protecao', 'disj2p', 'Disjuntor DIN bipolar (até 32 A)', 'un', [/DISJUNTOR/, /(DIN|IEC)/, /BIPOLAR|2 POLOS/], [/DIFERENCIAL|\bDR\b/]);
    item('protecao', 'disj3p', 'Disjuntor DIN tripolar (até 50 A)', 'un', [/DISJUNTOR/, /(DIN|IEC)/, /TRIPOLAR|3 POLOS/], [/DIFERENCIAL|\bDR\b|CAIXA MOLDADA/]);
    item('protecao', 'qdt', 'Quadro de distribuição de embutir', 'un', [/QUADRO DE DISTRIBUICAO/, /EMBUTIR/], [/MEDICAO|MEDIDOR/]);
    item('protecao', 'idr', 'Interruptor diferencial (IDR) 2 polos 30 mA', 'un', [/(INTERRUPTOR DIFERENCIAL|DIFERENCIAL RESIDUAL|\bIDR\b|\bDR\b)/, /(2 POLOS|BIPOLAR)/, /30 ?MA/]);
    item('protecao', 'idr4p', 'Interruptor diferencial (IDR) 4 polos 30 mA', 'un', [/(INTERRUPTOR DIFERENCIAL|DIFERENCIAL RESIDUAL|\bIDR\b|\bDR\b)/, /(4 POLOS|TETRAPOLAR)/, /30 ?MA/]);
    item('protecao', 'dps', 'Dispositivo de proteção contra surtos (DPS)', 'un', [/(DPS|PROTECAO CONTRA SURTO)/], [/MODULO DE REPOSICAO/]);
    item('aparelhagem', 'tomada10a', 'Tomada 2P+T 10 A (módulo)', 'un', [/TOMADA/, /2P ?\+ ?T/, /\b10 ?A\b/], [/20 ?A/, /USB|RJ|TELEFONE|INDUSTRIAL/]);
    item('aparelhagem', 'tomada20a', 'Tomada 2P+T 20 A (módulo)', 'un', [/TOMADA/, /2P ?\+ ?T/, /\b20 ?A\b/], [/USB|RJ|TELEFONE|INDUSTRIAL/]);
    item('aparelhagem', 'interruptor_simples', 'Interruptor simples 10 A (módulo)', 'un', [/INTERRUPTOR/, /SIMPLES/], [/DIFERENCIAL|PARALELO|INTERMEDIARIO|BIPOLAR|[2-3] (TECLAS|SECOES)/]);
    item('aparelhagem', 'interruptor_paralelo', 'Interruptor paralelo (three-way) 10 A (módulo)', 'un', [/INTERRUPTOR/, /PARALELO/], [/DIFERENCIAL|[2-3] (TECLAS|SECOES)/]);
    item('aparelhagem', 'placa4x2', 'Placa/espelho 4" x 2"', 'un', [/(PLACA|ESPELHO)/, /\b4 ?"? ?X ?2\b/], [/CEGA/]);
    item('aterramento', 'haste', 'Haste de aterramento cobreada 5/8" x 2,40 m', 'un', [/HASTE/, /ATERRAMENTO/, /5\/8"/]);
    item('aterramento', 'grampo', 'Conector/grampo para haste 5/8"', 'un', [/(CONECTOR|GRAMPO)/, /HASTE/, /5\/8"/]);
    item('aterramento', 'caixa_inspecao', 'Caixa de inspeção do aterramento', 'un', [/CAIXA/, /INSPECAO/, /ATERRAMENTO/]);
    item('aterramento', 'cabo_nu', 'Cabo de cobre nu 25 mm²', 'm', [/CABO/, /COBRE/, /\bNU\b/, secao(25)]);
    item('insumos', 'fita_isolante', 'Fita isolante', 'un', [/FITA/, /ISOLANTE/], [/AUTO ?FUSAO|ALTA TENSAO/]);
    item('insumos', 'fita_auto_fusao', 'Fita de autofusão', 'un', [/FITA/, /AUTO ?FUSAO/]);
    // Itens sem insumo equivalente na SINAPI: só pela planilha própria
    const semSinapi = (cat, chave, nome, unidade) => ITENS.push(Object.freeze({ cat, chave, nome, unidade, todos: [], nenhum: [], semSinapi: true }));
    semSinapi('protecao', 'disjGeral1p', 'Disjuntor geral monopolar', 'un');
    semSinapi('protecao', 'disjGeral2p', 'Disjuntor geral bipolar', 'un');
    semSinapi('protecao', 'disjGeral3p', 'Disjuntor geral tripolar', 'un');
    [12, 18, 24, 54].forEach(n => semSinapi('protecao', `pente${n}`, `Barramento pente ${n} polos`, 'un'));
    semSinapi('protecao', 'tampa_pente', 'Tampa terminal do barramento pente', 'un');
    semSinapi('protecao', 'barra_neutro', 'Barramento de neutro 12 bornes', 'un');
    semSinapi('protecao', 'barra_pe', 'Barramento de terra 12 bornes', 'un');
    [[1, 'monopolar'], [2, 'bipolar'], [3, 'tripolar']].forEach(([n, polos]) => semSinapi('protecao', `ddr${n}p`, `Disjuntor diferencial (DDR) ${polos} 30 mA`, 'un'));
    semSinapi('aparelhagem', 'chuveiro_conector', 'Conector para chuveiro', 'un');
    semSinapi('aparelhagem', 'placa_saida_fio', 'Placa 4" x 2" com saída de fio', 'un');
    semSinapi('iluminacao', 'plafon18w', 'Plafon LED 18 W', 'un');
    semSinapi('iluminacao', 'plafon12w', 'Plafon LED 12 W', 'un');
    semSinapi('aterramento', 'bep', 'Barramento de equipotencialização (BEP)', 'un');
    semSinapi('insumos', 'conector_wago', 'Conector de emenda (alavanca)', 'un');
    semSinapi('insumos', 'terminais_ilhos', 'Terminal ilhós', 'un');
    semSinapi('insumos', 'kit_buchas', 'Bucha e parafuso', 'un');
    semSinapi('insumos', 'passa_fio', 'Passa-fio (sonda) 20 m', 'un');
    semSinapi('insumos', 'vaselina', 'Lubrificante para passagem de cabos', 'un');

    /** Cabeçalho da planilha da SINAPI: linha, colunas e formato. Devolve null se não reconhecer. */
    function detectarTabelaSinapi(linhas, uf) {
        const N = (linhas || []).length;
        for (let i = 0; i < Math.min(N, 40); i++) {
            const cel = (linhas[i] || []).map(normalizar);
            const colCodigo = cel.findIndex(c => /^COD(IGO)?( DO INSUMO)?$|^CODIGO/.test(c));
            const colDescricao = cel.findIndex(c => /DESCRI/.test(c));
            if (colCodigo < 0 || colDescricao < 0) continue;
            const colUnidade = cel.findIndex(c => /^UNID|UNIDADE/.test(c));
            const colMediano = cel.findIndex(c => /PRECO MEDIANO|PRECO/.test(c) && !/ORIGEM/.test(c));
            const ufsColunas = UFS.filter(u => cel.includes(u));
            if (ufsColunas.length >= 2) {
                const alvo = ufsColunas.includes(uf) ? uf : null;
                return { linhaCabecalho: i, colCodigo, colDescricao, colUnidade, colPreco: alvo ? cel.indexOf(alvo) : -1, formato: 'estados-em-colunas', ufsDisponiveis: ufsColunas, uf: alvo };
            }
            if (colMediano >= 0) return { linhaCabecalho: i, colCodigo, colDescricao, colUnidade, colPreco: colMediano, formato: 'por-estado', ufsDisponiveis: [], uf: uf || null };
        }
        return null;
    }

    /** Mês de referência (MM/AAAA) no nome do arquivo (…_202610_…) ou no texto das primeiras linhas. */
    function mesReferencia(nomeArquivo, linhas) {
        const m = /(?:^|[_\-\s])(20\d{2})(0[1-9]|1[0-2])(?:[_\-\s.]|$)/.exec(String(nomeArquivo || ''));
        if (m) return `${m[2]}/${m[1]}`;
        for (const l of (linhas || []).slice(0, 12)) {
            const t = normalizar((l || []).join(' '));
            const r = /(?:MES|DATA|REFERENCIA|COLETA)[^0-9]{0,30}(0[1-9]|1[0-2])\/(20\d{2})/.exec(t);
            if (r) return `${r[1]}/${r[2]}`;
        }
        return null;
    }

    /** UF no nome do arquivo antigo (SINAPI_Preco_Ref_Insumos_MG_…). */
    function ufDoArquivo(nomeArquivo) {
        const m = /(?:^|_)([A-Z]{2})(?:_|$)/.exec(String(nomeArquivo || '').toUpperCase().replace(/\.[A-Z]+$/, ''));
        return m && UFS.includes(m[1]) ? m[1] : null;
    }

    function atende(desc, it) {
        return it.todos.every(r => r.test(desc)) && !it.nenhum.some(r => r.test(desc));
    }

    /**
     * Casa os materiais do app com os insumos da SINAPI. Para cada material, fica o insumo de
     * descrição mais curta entre os que atendem (o mais genérico). Devolve
     * { cabecalho, encontrados: [{ cat, chave, nome, unidade, codigo, descricao, unidadeSinapi, preco }], naoEncontrados: [nome] }.
     */
    function casarSinapi(linhas, uf) {
        const cab = detectarTabelaSinapi(linhas, uf);
        if (!cab) return { erro: 'Planilha não reconhecida: procure o relatório de Preços de Insumos da SINAPI (colunas Código, Descrição e Preço).' };
        if (cab.colPreco < 0) return { erro: `A planilha tem os preços por estado: escolha um destes (${cab.ufsDisponiveis.join(', ')}).`, cabecalho: cab };
        const insumos = [];
        for (let i = cab.linhaCabecalho + 1; i < linhas.length; i++) {
            const l = linhas[i] || [];
            const descricao = String(l[cab.colDescricao] == null ? '' : l[cab.colDescricao]).trim();
            const preco = lerPreco(l[cab.colPreco]);
            if (!descricao || !(preco > 0)) continue;
            insumos.push({ codigo: String(l[cab.colCodigo] == null ? '' : l[cab.colCodigo]).trim(), descricao, desc: normalizar(descricao),
                unidadeSinapi: cab.colUnidade >= 0 ? String(l[cab.colUnidade] || '').trim().toUpperCase() : '', preco });
        }
        const encontrados = [];
        const naoEncontrados = [];
        ITENS.filter(it => !it.semSinapi).forEach(it => {
            const candidatos = insumos.filter(x => atende(x.desc, it) && (!x.unidadeSinapi || (it.unidade === 'm') === /^M$/.test(x.unidadeSinapi)));
            if (!candidatos.length) { naoEncontrados.push(it.nome); return; }
            const melhor = candidatos.sort((a, b) => a.desc.length - b.desc.length)[0];
            encontrados.push({ cat: it.cat, chave: it.chave, nome: it.nome, unidade: it.unidade, codigo: melhor.codigo, descricao: melhor.descricao, unidadeSinapi: melhor.unidadeSinapi, preco: melhor.preco });
        });
        return { cabecalho: cab, totalInsumos: insumos.length, encontrados, naoEncontrados };
    }

    // ---------------------------------------------------------------------
    // Planilha própria
    // ---------------------------------------------------------------------
    const CABECALHO_MODELO = Object.freeze(['Categoria', 'Chave', 'Item', 'Unidade', 'Preço atual (R$)', 'Novo preço (R$)']);

    /** Linhas da planilha modelo a partir da tabela de preços atual do projeto. */
    function linhasPlanilhaModelo(tabelaPrecos, precoDe) {
        const linhas = [CABECALHO_MODELO.slice()];
        ITENS.forEach(it => {
            const atual = precoDe ? precoDe(it.cat, it.chave) : null;
            linhas.push([it.cat, it.chave, it.nome, it.unidade, atual == null ? '' : atual, '']);
        });
        return linhas;
    }

    /**
     * Preços da planilha própria: usa "Novo preço" (ou, se vazio, "Preço"). Reconhece o item pela
     * chave (Categoria + Chave) ou pelo nome. Devolve { precos: [{ cat, chave, nome, preco }], ignoradas }.
     */
    function lerPlanilhaPropria(linhas) {
        const cabIdx = (linhas || []).findIndex(l => (l || []).some(c => /CHAVE|ITEM|MATERIAL/.test(normalizar(c))) && (l || []).some(c => /PRECO/.test(normalizar(c))));
        if (cabIdx < 0) return { erro: 'Planilha sem as colunas do modelo (Item ou Chave e Preço). Baixe o modelo pelo app.' };
        const cab = linhas[cabIdx].map(normalizar);
        const col = r => cab.findIndex(c => r.test(c));
        const cCat = col(/^CATEGORIA/), cChave = col(/^CHAVE/), cItem = col(/^(ITEM|MATERIAL|DESCRICAO)/), cNovo = col(/NOVO PRECO/), cPreco = col(/^PRECO/);
        const precos = [];
        let ignoradas = 0;
        for (let i = cabIdx + 1; i < linhas.length; i++) {
            const l = linhas[i] || [];
            if (!l.some(c => String(c == null ? '' : c).trim())) continue;
            const valor = lerPreco(cNovo >= 0 && String(l[cNovo] == null ? '' : l[cNovo]).trim() !== '' ? l[cNovo] : (cPreco >= 0 ? l[cPreco] : ''));
            const it = ITENS.find(x => (cCat >= 0 && cChave >= 0 && String(l[cCat]).trim() === x.cat && String(l[cChave]).trim() === x.chave))
                || (cItem >= 0 ? ITENS.find(x => normalizar(x.nome) === normalizar(l[cItem])) : null);
            if (!it || !(valor > 0)) { ignoradas++; continue; }
            precos.push({ cat: it.cat, chave: it.chave, nome: it.nome, preco: valor });
        }
        return { precos, ignoradas };
    }

    // ---------------------------------------------------------------------
    // Idade da tabela
    // ---------------------------------------------------------------------
    const MESES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };

    /** Data (AAAA-MM-DD) de "out/2026", "10/2026" ou de uma data ISO. */
    function dataDaReferencia(ref) {
        const t = String(ref || '').trim().toLowerCase();
        let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
        if (m) return `${m[1]}-${m[2]}-${m[3]}`;
        m = /^(0?[1-9]|1[0-2])\/(\d{4})$/.exec(t);
        if (m) return `${m[2]}-${String(m[1]).padStart(2, '0')}-01`;
        m = /^([a-zç]{3})[a-z]*\/(\d{4})$/.exec(t);
        if (m && MESES[m[1]]) return `${m[2]}-${String(MESES[m[1]]).padStart(2, '0')}-01`;
        return null;
    }

    /** Dias desde a referência da tabela; null se não houver data. */
    function idadeTabelaDias(ref, hojeISO) {
        const d = dataDaReferencia(ref);
        if (!d) return null;
        const hoje = hojeISO ? new Date(hojeISO + 'T00:00:00Z') : new Date();
        return Math.floor((hoje - new Date(d + 'T00:00:00Z')) / 86400000);
    }

    function tabelaDesatualizada(ref, hojeISO, limite) {
        const dias = idadeTabelaDias(ref, hojeISO);
        return dias != null && dias > (limite || LIMITE_DIAS_TABELA);
    }

    return Object.freeze({ UFS, LIMITE_DIAS_TABELA, ITENS, CABECALHO_MODELO, normalizar, lerPreco, detectarTabelaSinapi, mesReferencia, ufDoArquivo, casarSinapi,
        linhasPlanilhaModelo, lerPlanilhaPropria, dataDaReferencia, idadeTabelaDias, tabelaDesatualizada });
});
