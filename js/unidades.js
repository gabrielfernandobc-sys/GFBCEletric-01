/* =============================================================================
   PRO-ELÉTRICA CAD — UNIDADES DE MEDIDA NA EXIBIÇÃO
   -----------------------------------------------------------------------------
   Regras sem DOM (testáveis no Node). O app calcula e grava sempre em mm, mm², m
   e W/VA; aqui só muda como a medida aparece. texto() reconhece as medidas já
   escritas ('DN 25 mm (3/4")', '2.5 mm²', '1200 VA', '8.0m × 5.0m') e as reescreve
   na unidade escolhida; com as opções de fábrica, devolve o texto como veio.

   Uso no navegador: window.Unidades    Uso no Node: require('./js/unidades.js')
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.Unidades = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const PADRAO = Object.freeze({ eletrodutos: 'ambos', cabos: 'mm2', planta: 'm', alturas: 'm', potencia: 'w' });

    /** Grupos da janela de configurações; a primeira opção de cada um é a de fábrica. */
    const GRUPOS = Object.freeze([
        { id: 'eletrodutos', nome: 'Eletrodutos (conduítes)', nota: 'No Brasil o corrugado é vendido por milímetro (20, 25, 32) e pedido por polegada (1/2", 3/4", 1").',
            opcoes: [{ id: 'ambos', nome: 'Milímetros e polegadas', exemplo: 'DN 25 mm (3/4")' }, { id: 'pol', nome: 'Polegadas', exemplo: '3/4"' }, { id: 'mm', nome: 'Milímetros', exemplo: 'DN 25 mm' }] },
        { id: 'cabos', nome: 'Cabos (bitola)', nota: 'A NBR 5410 e as lojas usam mm². O AWG é só uma equivalência aproximada: compre sempre pelo mm².',
            opcoes: [{ id: 'mm2', nome: 'mm²', exemplo: '2.5 mm²' }, { id: 'awg', nome: 'mm² com AWG aproximado', exemplo: '2.5 mm² (≈ 14 AWG)' }] },
        { id: 'planta', nome: 'Cotas da planta e do terreno', nota: 'Vale para o desenho, as pranchas e as medidas dos cômodos. Áreas continuam em m².',
            opcoes: [{ id: 'm', nome: 'Metros', exemplo: '3,50 m' }, { id: 'cm', nome: 'Centímetros', exemplo: '350 cm' }, { id: 'mm', nome: 'Milímetros', exemplo: '3500 mm' }] },
        { id: 'alturas', nome: 'Alturas de tomadas e interruptores', nota: '',
            opcoes: [{ id: 'm', nome: 'Metros', exemplo: '1,20 m' }, { id: 'cm', nome: 'Centímetros', exemplo: '120 cm' }] },
        { id: 'potencia', nome: 'Potência dos aparelhos e circuitos', nota: 'Em kW e kVA, só os valores a partir de 1000 mudam.',
            opcoes: [{ id: 'w', nome: 'W e VA', exemplo: '5500 W' }, { id: 'kw', nome: 'kW e kVA', exemplo: '5,5 kW' }] }
    ]);

    // Diâmetro nominal (mm) → polegadas, como nas lojas e nas normas das distribuidoras
    const POLEGADAS = Object.freeze({ 20: '1/2"', 25: '3/4"', 32: '1"', 40: '1.1/4"', 50: '1.1/2"', 60: '2"', 75: '2.1/2"', 85: '3"', 110: '4"' });
    // Seção (mm²) → bitola americana mais próxima das tabelas comerciais
    const AWG = Object.freeze({
        0.5: '20 AWG', 0.75: '18 AWG', 1.5: '16 AWG', 2.5: '14 AWG', 4: '12 AWG', 6: '10 AWG', 10: '8 AWG', 16: '6 AWG', 25: '4 AWG', 35: '2 AWG',
        50: '1/0 AWG', 70: '2/0 AWG', 95: '3/0 AWG', 120: '4/0 AWG', 150: '300 kcmil', 185: '350 kcmil', 240: '500 kcmil'
    });

    let ativas = PADRAO;

    /** Só opções conhecidas; o resto volta ao padrão. */
    function normalizar(p) {
        const o = p && typeof p === 'object' ? p : {};
        return Object.fromEntries(GRUPOS.map(g => [g.id, g.opcoes.some(x => x.id === o[g.id]) ? o[g.id] : PADRAO[g.id]]));
    }
    function definir(p) { ativas = Object.freeze(normalizar(p)); return ativas; }
    const atuais = () => ativas;
    const alteradas = p => GRUPOS.some(g => (p || ativas)[g.id] !== PADRAO[g.id]);

    const numero = t => parseFloat(String(t).replace(',', '.'));

    /** Rótulo do eletroduto: 'DN 25 (3/4")', '3/4"' ou 'DN 25 mm'. */
    function eletroduto(dn, p) {
        const u = (p || ativas).eletrodutos, pol = POLEGADAS[dn];
        if (!pol || u === 'mm') return `DN ${dn} mm`;
        return u === 'pol' ? pol : `DN ${dn} (${pol})`;
    }

    /** O mesmo rótulo em linhas curtas, para o desenho do quadro. */
    function eletrodutoLinhas(dn, p) {
        const u = (p || ativas).eletrodutos, pol = POLEGADAS[dn];
        if (!pol || u === 'mm') return [`DN ${dn}`];
        return u === 'pol' ? [pol] : [`DN ${dn}`, pol];
    }

    /** Medida da planta (em metros) na unidade escolhida: `casas` valem em metros; `op.junto` = sem espaço. */
    function cota(metros, casas, op) {
        const o = op || {}, u = (o.p || ativas).planta, esp = o.junto ? '' : ' ';
        if (u !== 'm') return `${Math.round(Number(metros) * (u === 'cm' ? 100 : 1000))}${esp}${u}`;
        const n = Number(metros).toFixed(casas === undefined ? 2 : casas);
        return `${o.ponto ? n : n.replace('.', ',')}${esp}m`;
    }

    const RE_ELETRODUTO = /(?:DN )?\b(\d{2,3})(?: mm)? \((\d[\d./ ]*)("|&quot;)\)/g;
    const RE_DN = /\bDN (\d{2,3})\b(?: mm(?!²))?/g;
    const RE_CABO = /(\d+(?:[.,]\d+)?)( ?)mm²(?! ?\(≈|\/)/g;
    const RE_AREA_AB = /(\d+(?:[.,]\d+)?)( ?m)?( ?× ?)(\d+(?:[.,]\d+)?)( ?)m(?![\w²³/])/g;
    const RE_PERIMETRO = /(Perím[^:\d]*: ?)(\d+(?:[.,]\d+)?)( ?)m(?![\w²³/])/g;
    const RE_ALTURA = /(^|[^\d.,×])(0[.,]30|1[.,]20|2[.,]00|2[.,]80)( ?)m(?![\w²³/])/g;
    const RE_POTENCIA = /(^|[^\d.,])(\d{1,3}(?:\.\d{3})+|\d{4,})( ?)(VA|W)(?![\wÀ-ú/²])/g;

    /** Reescreve as medidas de um texto pronto (tabela, aviso, dica, planilha) nas unidades escolhidas. */
    function texto(t, p) {
        const u = p || ativas;
        if (typeof t !== 'string' || !/\d/.test(t) || !alteradas(u)) return t;
        let s = t;
        if (u.eletrodutos !== 'ambos') {
            s = s.replace(RE_ELETRODUTO, (_, dn, pol, aspas) => (u.eletrodutos === 'pol' ? pol + aspas : `DN ${dn} mm`));
            if (u.eletrodutos === 'pol') s = s.replace(RE_DN, (todo, dn) => POLEGADAS[dn] || todo);
        }
        if (u.cabos === 'awg') s = s.replace(RE_CABO, (todo, v) => (AWG[numero(v)] ? `${todo} (≈ ${AWG[numero(v)]})` : todo));
        if (u.planta !== 'm') {
            const c = (v, esp) => cota(numero(v), 2, { p: u, junto: !esp });
            // "8.0m × 5.0m" ou "0.80×1.20m"; "3 × 12 m" (quantidade × comprimento) fica como está
            s = s.replace(RE_AREA_AB, (todo, a, m, x, b, esp) => (m || (/[.,]/.test(a) && /[.,]/.test(b)) ? `${m ? c(a, esp) : Math.round(numero(a) * (u.planta === 'cm' ? 100 : 1000))}${x}${c(b, esp)}` : todo));
            s = s.replace(RE_PERIMETRO, (_, r, v, esp) => r + c(v, esp));
        }
        if (u.alturas === 'cm') s = s.replace(RE_ALTURA, (_, antes, v, esp) => `${antes}${Math.round(numero(v) * 100)}${esp}cm`);
        if (u.potencia === 'kw') {
            s = s.replace(RE_POTENCIA, (todo, antes, v, esp, un) => {
                const n = Number(v.replace(/\./g, ''));
                return n < 1000 ? todo : `${antes}${String(Math.round(n / 10) / 100).replace('.', ',')}${esp}k${un}`;
            });
        }
        return s;
    }

    /** texto() em todos os textos de uma lista ou de um objeto (linhas do Excel, blocos do Word), sem mudar o original. */
    function profundo(v, p) {
        if (typeof v === 'string') return texto(v, p);
        if (Array.isArray(v)) return v.map(x => profundo(x, p));
        if (v && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, profundo(x, p)]));
        return v;
    }

    return Object.freeze({ PADRAO, GRUPOS, POLEGADAS, AWG, normalizar, definir, atuais, alteradas, eletroduto, eletrodutoLinhas, cota, texto, profundo });
});
