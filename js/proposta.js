/* =============================================================================
   PRO-ELÉTRICA CAD — PROPOSTA COMERCIAL (funções puras)
   -----------------------------------------------------------------------------
   Totais da proposta para o cliente final (material, mão de obra, BDI e
   desconto), numeração, data de validade, escopo dos serviços a partir do
   projeto e valor por extenso em reais. Sem acesso ao DOM nem ao estado do app
   (a montagem da página fica em js/app/21-escritorio-proposta.js).

   Uso no navegador:  window.Proposta.calcularTotais({...})
   Uso no Node.js:    const Proposta = require('./js/proposta.js');
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.Proposta = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const arred = v => Math.round((Number(v) || 0) * 100) / 100;
    const limitar = (v, min, max) => Math.max(min, Math.min(max, Number(v) || 0));

    /** Valores padrão de uma proposta nova (o usuário edita no app). */
    const PADRAO = Object.freeze({
        validadeDias: 15,
        prazoExecucao: '30 dias corridos após a aprovação',
        condicoesPagamento: '40% na aprovação da proposta e 60% na conclusão dos serviços.',
        garantia: 'Garantia de 90 dias para os serviços executados.',
        descontoPct: 0,
        incluirMaterial: true,
        detalharMateriais: false,
        detalharMaoDeObra: true
    });

    /**
     * Totais da proposta. O BDI incide sobre material + mão de obra (o mesmo critério do
     * orçamento do app); o desconto incide sobre o subtotal com BDI. `incluirMaterial: false`
     * = material por conta do cliente (só a mão de obra é cobrada).
     */
    function calcularTotais(p) {
        const op = p || {};
        const incluirMaterial = op.incluirMaterial !== false;
        const material = incluirMaterial ? arred(op.material) : 0;
        const maoDeObra = arred(op.maoDeObra);
        const bdiPct = limitar(op.bdiPct, 0, 200);
        const descontoPct = limitar(op.descontoPct, 0, 100);
        const base = arred(material + maoDeObra);
        const bdi = arred(base * bdiPct / 100);
        const subtotal = arred(base + bdi);
        const desconto = arred(subtotal * descontoPct / 100);
        return { incluirMaterial, material, maoDeObra, bdiPct, bdi, subtotal, descontoPct, desconto, total: arred(subtotal - desconto) };
    }

    /** Número da proposta: ano e sequência com 3 dígitos (2026-007). */
    function numeroProposta(ano, sequencia) {
        return `${ano}-${String(Math.max(1, Math.floor(Number(sequencia) || 1))).padStart(3, '0')}`;
    }

    /** Data de validade (AAAA-MM-DD) a partir da emissão (AAAA-MM-DD) e do prazo em dias. */
    function dataValidade(emissaoISO, dias) {
        const [a, m, d] = String(emissaoISO).slice(0, 10).split('-').map(Number);
        const data = new Date(Date.UTC(a, (m || 1) - 1, d || 1));
        data.setUTCDate(data.getUTCDate() + Math.max(0, Math.floor(Number(dias) || 0)));
        return data.toISOString().slice(0, 10);
    }

    const dataBR = iso => String(iso || '').slice(0, 10).split('-').reverse().join('/');

    /** Moeda no formato brasileiro (R$ 1.234,50). */
    function reais(v) {
        const n = arred(v);
        const [int, dec] = Math.abs(n).toFixed(2).split('.');
        return `${n < 0 ? '-' : ''}R$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`;
    }

    /**
     * Valores mostrados ao cliente: o BDI vai embutido nos preços de material e de mão de obra
     * (a soma continua igual ao subtotal). Material por conta do cliente: tudo na mão de obra.
     */
    function valoresParaCliente(t) {
        if (!t.incluirMaterial) return { material: 0, maoDeObra: arred(t.subtotal) };
        const material = arred(t.material * (1 + t.bdiPct / 100));
        return { material, maoDeObra: arred(t.subtotal - material) };
    }

    /**
     * CPF ou CNPJ com os dígitos verificadores conferidos. Aceita o CNPJ alfanumérico (a partir
     * de julho de 2026: 12 letras ou números + 2 dígitos; cada caractere vale o código ASCII − 48).
     */
    function validarDocumento(texto) {
        const bruto = String(texto || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
        const valor = c => c.charCodeAt(0) - 48;
        const dv = (chars, pesos) => {
            const r = chars.reduce((s, c, i) => s + valor(c) * pesos[i], 0) % 11;
            return r < 2 ? 0 : 11 - r;
        };
        if (/^\d{11}$/.test(bruto)) {
            const d = bruto.split('').map(Number);
            if (/^(\d)\1{10}$/.test(bruto)) return { tipo: 'CPF', valido: false, formatado: bruto };
            const calc = n => { const r = (d.slice(0, n).reduce((s, v, i) => s + v * (n + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
            return { tipo: 'CPF', valido: calc(9) === d[9] && calc(10) === d[10], formatado: bruto.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') };
        }
        if (/^[0-9A-Z]{12}\d{2}$/.test(bruto)) {
            const c = bruto.split('');
            const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], p2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
            const d1 = dv(c.slice(0, 12), p1);
            const d2 = dv([...c.slice(0, 12), String(d1)], p2);
            const valido = !/^(.)\1{13}$/.test(bruto) && Number(c[12]) === d1 && Number(c[13]) === d2;
            return { tipo: 'CNPJ', valido, formatado: bruto.replace(/^(.{2})(.{3})(.{3})(.{4})(\d{2})$/, '$1.$2.$3/$4-$5') };
        }
        return { tipo: null, valido: false, formatado: String(texto || '').trim() };
    }

    // ---------------------------------------------------------------------
    // Valor por extenso
    // ---------------------------------------------------------------------
    const UNIDADES = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez',
        'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
    const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
    const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
    const ESCALAS = [['', ''], ['mil', 'mil'], ['milhão', 'milhões'], ['bilhão', 'bilhões']];

    /** 1 a 999 por extenso. */
    function ate999(n) {
        if (n === 100) return 'cem';
        const c = Math.floor(n / 100), r = n % 100;
        const partes = [];
        if (c) partes.push(CENTENAS[c]);
        if (r) partes.push(r < 20 ? UNIDADES[r] : DEZENAS[Math.floor(r / 10)] + (r % 10 ? ' e ' + UNIDADES[r % 10] : ''));
        return partes.join(' e ');
    }

    /** Inteiro (0 a 999 bilhões) por extenso. */
    function inteiroPorExtenso(n) {
        n = Math.floor(Math.abs(Number(n) || 0));
        if (n === 0) return 'zero';
        const grupos = [];
        for (let i = 0; n > 0; i++, n = Math.floor(n / 1000)) grupos.push({ valor: n % 1000, escala: i });
        const usados = grupos.filter(g => g.valor).reverse();
        let texto = '';
        usados.forEach((g, k) => {
            const [sing, plur] = ESCALAS[g.escala];
            // "mil" sem "um"; milhão/bilhão no singular só para 1
            const nucleo = (g.escala === 1 && g.valor === 1) ? '' : ate999(g.valor);
            const palavra = g.escala === 0 ? nucleo : [nucleo, g.valor === 1 ? sing : plur].filter(Boolean).join(' ');
            if (k === 0) { texto = palavra; return; }
            // "e" antes do último grupo quando ele é menor que 100 ou uma centena exata (mil e cem, mil e cinquenta)
            const ultimo = k === usados.length - 1;
            texto += (ultimo && (g.valor < 100 || g.valor % 100 === 0)) ? ' e ' + palavra : ' ' + palavra;
        });
        return texto;
    }

    /** Valor em reais por extenso: 25231.8 → "vinte e cinco mil duzentos e trinta e um reais e oitenta centavos". */
    function valorPorExtenso(valor) {
        const centavosTotal = Math.round(Math.abs(Number(valor) || 0) * 100);
        const inteiro = Math.floor(centavosTotal / 100);
        const centavos = centavosTotal % 100;
        const partes = [];
        if (inteiro > 0) {
            const txt = inteiroPorExtenso(inteiro);
            // "de reais" depois de milhão/bilhão redondos: "um milhão de reais"
            const redondo = inteiro >= 1e6 && inteiro % 1e6 === 0;
            partes.push(`${txt}${redondo ? ' de' : ''} ${inteiro === 1 ? 'real' : 'reais'}`);
        }
        if (centavos > 0) partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`);
        if (!partes.length) return 'zero real';
        return partes.join(' e ');
    }

    // ---------------------------------------------------------------------
    // Escopo dos serviços
    // ---------------------------------------------------------------------
    /**
     * Itens do escopo a partir do resumo do projeto:
     * { comodos, area, pavimentos, pontosIlum, interruptores, tugs, tues, circuitos, temIdr, temDps,
     *   categoria, sistema, aterramento, incluirPadrao, quadros, automacao: { tecnologia, dispositivos } }.
     */
    function escopoServicos(r) {
        const x = r || {};
        const n = v => Math.max(0, Math.round(Number(v) || 0));
        const plural = (q, s, p) => `${q} ${q === 1 ? s : p}`;
        const itens = [];
        if (n(x.pontosIlum) || n(x.interruptores)) {
            itens.push(`Instalação de ${plural(n(x.pontosIlum), 'ponto de iluminação', 'pontos de iluminação')} e ${plural(n(x.interruptores), 'interruptor', 'interruptores')}.`);
        }
        if (n(x.tugs) || n(x.tues)) {
            itens.push(`Instalação de ${plural(n(x.tugs), 'tomada de uso geral (TUG)', 'tomadas de uso geral (TUG)')} e ${plural(n(x.tues), 'ponto de uso específico (TUE)', 'pontos de uso específico (TUE)')}.`);
        }
        itens.push('Passagem de eletrodutos, caixas e condutores conforme o projeto e a ABNT NBR 5410.');
        if (n(x.circuitos)) {
            const prot = [x.temIdr ? 'IDR' : '', x.temDps ? 'DPS' : ''].filter(Boolean).join(' e ');
            const quadro = n(x.quadros) > 1 ? `de ${n(x.quadros)} quadros` : 'do quadro';
            itens.push(`Montagem ${quadro} de distribuição com ${plural(n(x.circuitos), 'circuito', 'circuitos')} (disjuntores${prot ? ', ' + prot : ''}) e identificação dos circuitos.`);
        }
        if (x.automacao && n(x.automacao.dispositivos)) {
            itens.push(`Automação residencial (${x.automacao.tecnologia}): instalação e configuração de ${plural(n(x.automacao.dispositivos), 'dispositivo', 'dispositivos')}, com as cenas do projeto.`);
        }
        if (x.aterramento) itens.push(`Sistema de aterramento (esquema ${x.aterramento}).`);
        if (x.incluirPadrao && x.categoria) itens.push(`Padrão de entrada categoria ${x.categoria}${x.sistema ? ' (' + x.sistema + ')' : ''}, conforme a norma da distribuidora.`);
        itens.push('Testes de continuidade, isolação e funcionamento ao final dos serviços.');
        const obra = [n(x.comodos) ? plural(n(x.comodos), 'ambiente', 'ambientes') : '', x.area ? `${String(arred(x.area)).replace('.', ',')} m²` : '',
            n(x.pavimentos) > 1 ? `${n(x.pavimentos)} pavimentos` : ''].filter(Boolean).join(', ');
        return { resumoObra: obra, itens };
    }

    return Object.freeze({ PADRAO, calcularTotais, valoresParaCliente, validarDocumento, numeroProposta, dataValidade, dataBR, reais, inteiroPorExtenso, valorPorExtenso, escopoServicos });
});
