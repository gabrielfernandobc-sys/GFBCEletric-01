/* =============================================================================
   PRO-ELÉTRICA CAD — QUANTITATIVOS DO PROJETO
   -----------------------------------------------------------------------------
   Regras sem DOM (testáveis no Node): o que comprar a partir do que foi medido
   e dimensionado, sem percentuais por cômodo.

     1. condutores():    metros de fio por seção e cor (circuitos + alimentadores);
     2. disjuntores():   disjuntores e DDRs de cada quadro, por polos, corrente e curva;
     3. aparelhagem():   tomadas, interruptores, placas, caixas e luminárias dos pontos;
     4. embalagem():     rolos fechados e metros avulsos;
     5. fatores de preço por corrente e por tamanho do quadro (estimativas de mercado).

   Uso no navegador: window.Quantitativos     Uso no Node: require('./js/quantitativos.js')
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.Quantitativos = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Cores da NBR 5410 (6.1.5.3): azul-claro só no neutro, verde ou verde-amarelo só na proteção.
    // As das fases e do retorno são convenção de obra.
    const CORES = Object.freeze({
        fase1:   { cor: 'Preto',          hex: '#1e293b', norma: 'NBR 5410 item 6.1.5.3.3 (fase)' },
        fase2:   { cor: 'Vermelho',       hex: '#ef4444', norma: 'NBR 5410 item 6.1.5.3.3 (fase)' },
        fase3:   { cor: 'Branco / Cinza', hex: '#94a3b8', norma: 'NBR 5410 item 6.1.5.3.3 (fase)' },
        retorno: { cor: 'Amarelo',        hex: '#eab308', norma: 'Convenção de obra (retorno da iluminação)' },
        neutro:  { cor: 'Azul Claro',     hex: '#3b82f6', norma: 'NBR 5410 item 6.1.5.3.1 (azul-claro obrigatório)' },
        pe:      { cor: 'Verde',          hex: '#10b981', norma: 'NBR 5410 item 6.1.5.3.2 (verde ou verde-amarelo obrigatório)' }
    });
    const ORDEM_CORES = ['Preto', 'Vermelho', 'Branco / Cinza', 'Amarelo', 'Azul Claro', 'Verde'];
    const USO_DO_TIPO = { 'Iluminação': 'iluminação', TUG: 'tomadas de uso geral', TUE: 'aparelhos de uso específico' };

    const numeroDeFases = polos => (polos === '3P' ? 3 : (polos === '2P' ? 2 : 1));

    /**
     * Metros de condutor por seção e cor.
     * @param {Object} p
     * @param {Array}  p.circuitos     circuitos dimensionados (num, tipo, polos, secaoMm2, fatorComprimento)
     * @param {Object} p.porCircuito   Metragens.medir().porCircuito — metros de fase, neutro e retorno
     * @param {Object} p.pe            Metragens.consolidar().pe — proteção: uma por eletroduto
     * @param {Array}  p.alimentadores [{ nome, sistema, secao, secaoPE, distancia }]
     * @param {Set}    [p.luzPorAtuador]  circuitos comandados pelo painel de automação: 2 m de fase no quadro
     * @param {Set}    [p.tomadasComandadas]  ids das tomadas ligadas a um canal do painel de automação: cada uma
     *                                        recebe a sua fase, do atuador até a caixa
     */
    function condutores(p) {
        const comandadas = p.tomadasComandadas || new Set();
        // fase comum do circuito e as fases próprias das tomadas comandadas (0,30 m de ponta em cada extremo)
        const metrosDeFase = (c, m) => {
            const comum = m.fios.F || 0, destinos = (m.destinos || []).filter(d => d.tipo === 'tug');
            const proprias = destinos.filter(d => comandadas.has(d.id));
            if (p.luzPorAtuador && p.luzPorAtuador.has(c.num)) return comum + 2;
            if (!proprias.length) return comum;
            return (proprias.length === destinos.length ? 2 : comum) + proprias.reduce((s, d) => s + d.dist + 0.6, 0);
        };
        const mapa = new Map();
        const somar = (secao, funcao, chaveCor, metros, ref, uso) => {
            if (!(metros > 0) || !(secao > 0)) return;
            const c = CORES[chaveCor], k = `${secao}|${c.cor}`;
            if (!mapa.has(k)) mapa.set(k, { secaoNum: secao, funcao, cor: c.cor, corHex: c.hex, norma: c.norma, metros: 0, circuitos: [], usos: [] });
            const r = mapa.get(k);
            r.metros += metros;
            if (!r.circuitos.includes(ref)) r.circuitos.push(ref);
            if (!r.usos.includes(uso)) r.usos.push(uso);
        };
        (p.circuitos || []).forEach(c => {
            const m = (p.porCircuito || {})[c.num];
            if (!m) return;
            const f = Number(c.fatorComprimento) || 1, s = Number(c.secaoMm2), ref = `C${c.num}`, uso = USO_DO_TIPO[c.tipo] || 'circuitos terminais';
            const n = numeroDeFases(c.polos);
            // monofásicos: iluminação em preto e tomadas em vermelho, para não se confundirem nas caixas
            const cores = n > 1 ? ['fase1', 'fase2', 'fase3'].slice(0, n) : [c.tipo === 'Iluminação' ? 'fase1' : 'fase2'];
            const fase = metrosDeFase(c, m);
            cores.forEach(k => somar(s, 'Fase', k, fase * f / n, ref, uso));
            somar(s, 'Neutro', 'neutro', (m.fios.N || 0) * f, ref, uso);
            somar(s, 'Retorno', 'retorno', (m.fios.R || 0) * f, ref, uso);
        });
        Object.keys(p.pe || {}).forEach(s => {
            const nums = Array.from(p.pe[s].circuitos || []).sort((a, b) => a - b);
            somar(Number(s), 'Proteção (PE)', 'pe', p.pe[s].metros, null, 'circuitos terminais');
            const r = mapa.get(`${Number(s)}|${CORES.pe.cor}`);
            if (r) r.circuitos = r.circuitos.filter(Boolean).concat(nums.map(n => `C${n}`));
        });
        (p.alimentadores || []).forEach(a => {
            const n = a.sistema === 'trifasico' ? 3 : (a.sistema === 'bifasico' ? 2 : 1);
            const d = Number(a.distancia) || 0;
            ['fase1', 'fase2', 'fase3'].slice(0, n).forEach(k => somar(Number(a.secao), 'Fase', k, d, a.nome, 'alimentador'));
            somar(Number(a.secao), 'Neutro', 'neutro', d, a.nome, 'alimentador');
            somar(Number(a.secaoPE), 'Proteção (PE)', 'pe', d, a.nome, 'alimentador');
        });
        return [...mapa.values()].map(r => Object.assign(r, { metros: Math.ceil(r.metros - 1e-6) }))
            .sort((a, b) => a.secaoNum - b.secaoNum || ORDEM_CORES.indexOf(a.cor) - ORDEM_CORES.indexOf(b.cor));
    }

    /**
     * Como comprar `metros` de cabo: rolos fechados e o resto por metro. Um resto grande (70 m ou mais)
     * sai mais em conta num rolo inteiro.
     */
    function embalagem(metros, rolo) {
        const r = rolo || 100;
        let rolos = Math.floor(metros / r), avulso = metros - rolos * r;
        if (avulso >= r * 0.7) { rolos++; avulso = 0; }
        const partes = [];
        if (rolos) partes.push(`${rolos} rolo${rolos > 1 ? 's' : ''} de ${r} m`);
        if (avulso) partes.push(`${avulso} m por metro`);
        return { rolos, avulso, texto: partes.join(' + ') || '—' };
    }

    /**
     * Disjuntores (e DDRs, quando a proteção diferencial é por circuito) de todos os quadros.
     * @param {Array} quadros [{ nome, sistema, inGeral, circuitos }]
     * @param {{ddr: boolean}} op
     */
    function disjuntores(quadros, op) {
        const ddr = !!(op && op.ddr), mapa = new Map();
        const somar = (geral, polos, corrente, curva, tipoDdr, ref) => {
            const k = [geral ? 0 : 1, polos, String(corrente).padStart(4, '0'), curva, tipoDdr ? 'ddr' : ''].join('|');
            if (!mapa.has(k)) mapa.set(k, { geral, polos, corrente, curva, ddr: tipoDdr, qtd: 0, circuitos: [] });
            const r = mapa.get(k);
            r.qtd++;
            r.circuitos.push(ref);
        };
        (quadros || []).forEach(q => {
            const polos = q.sistema === 'trifasico' ? '3P' : (q.sistema === 'bifasico' ? '2P' : '1P');
            somar(true, polos, Number(q.inGeral) || 0, 'C', false, q.nome);
            (q.circuitos || []).forEach(c => somar(false, c.polos || '1P', parseInt(c.disj, 10) || 0, c.curva || 'C', ddr, `C${c.num}`));
        });
        return [...mapa.keys()].sort().map(k => mapa.get(k));
    }

    // Aparelhos ligados direto no circuito, sem tomada: aquecimento de água e cocção de alta potência,
    // motores fixos e carregador veicular
    const LIGACAO_DIRETA = /chuveiro|ducha|torneira|aquecedor|boiler|cooktop|fog[ãa]o|carregador|ve[íi]cul|bomba|hidro|banheira|port[ãa]o|motor|sauna/i;
    const AGUA_QUENTE = /chuveiro|ducha|torneira|aquecedor/i;

    /** A TUE é ligada direto (sem tomada)? Acima de 20 A não existe tomada NBR 14136. */
    function tueLigacaoDireta(pt, correnteDisjuntor) {
        return LIGACAO_DIRETA.test(String(pt.nome || '')) || Number(correnteDisjuntor) > 20 || Number(pt.fases) === 3;
    }

    /**
     * Aparelhagem e caixas contadas nos pontos do projeto.
     * @param {Object} p
     * @param {Array}  p.comodos, p.pontos
     * @param {Function} p.correnteDoPonto  pt → disjuntor (A) do circuito do ponto
     * @param {Function} p.ehThreeWay       pt → é paralelo?
     * @param {Set}    [p.pulsadores]       pontos cujo módulo e placa vêm na lista da automação: interruptores
     *                                      que viram pulsadores, interruptores touch, dimmers e tomadas inteligentes
     */
    function aparelhagem(p) {
        const r = {
            tomada10: 0, tomada20: 0, ligacaoDireta: 0, conectorAguaQuente: 0, interruptorSimples: 0, interruptorParalelo: 0,
            placas: 0, placasSaidaDeFio: 0, caixas4x2: 0, caixasOctogonais: 0, luminarias: 0, luminariasPequenas: 0
        };
        const pulsadores = p.pulsadores || new Set();
        (p.comodos || []).forEach(c => {
            const pts = (p.pontos || []).filter(pt => pt.comodoId === c.id);
            pts.forEach(pt => {
                if (pt.tipo === 'TUG') {
                    r.caixas4x2++;
                    if (pulsadores.has(pt.id)) return;
                    r.placas++;
                    if (Number(pt.pot) >= 600 || pt.tomada220) r.tomada20++; else r.tomada10++;
                } else if (pt.tipo === 'TUE') {
                    r.caixas4x2++;
                    if (tueLigacaoDireta(pt, p.correnteDoPonto ? p.correnteDoPonto(pt) : 0)) {
                        r.ligacaoDireta++; r.placasSaidaDeFio++;
                        if (AGUA_QUENTE.test(String(pt.nome || ''))) r.conectorAguaQuente++;
                    } else { r.tomada20++; r.placas++; }
                }
            });
            // todo cômodo tem ao menos um ponto de luz e um comando (desenhados mesmo sem ponto lançado)
            const luzes = Math.max(1, pts.filter(pt => pt.tipo === 'ILUM').length);
            r.caixasOctogonais += luzes;
            const area = Number(c.area) || 0;
            if (area > 0 && area / luzes <= 6) r.luminariasPequenas += luzes; else r.luminarias += luzes;
            const ints = pts.filter(pt => pt.tipo === 'INTERRUPTOR');
            r.caixas4x2 += Math.max(1, ints.length);
            if (!ints.length) { r.interruptorSimples++; r.placas++; }
            ints.forEach(pt => {
                if (pulsadores.has(pt.id)) return;
                r.placas++;
                if (p.ehThreeWay && p.ehThreeWay(pt)) r.interruptorParalelo++; else r.interruptorSimples++;
            });
        });
        return r;
    }

    /** Caixas de passagem 4x4: onde o cômodo recebe mais de um eletroduto do quadro e na chegada de cada andar. */
    function caixasDePassagem(trechos) {
        const porComodo = {}, andares = new Set();
        (trechos || []).forEach(t => {
            if (t.tipo === 'principal' && t.metros > 0) porComodo[t.comodoId] = (porComodo[t.comodoId] || 0) + 1;
            if (t.tipo === 'subida') andares.add(t.pavimentoId);
        });
        return Object.values(porComodo).filter(n => n > 1).length + Math.max(0, andares.size - 1);
    }

    const faixa = (tabela, v) => { const f = tabela.find(([ate]) => v <= ate); return f ? f[1] : tabela[tabela.length - 1][1]; };
    // Preço pela corrente, em relação ao valor da tabela de referência (estimativa de mercado).
    // Acima de 100 A o disjuntor DIN dá lugar ao de caixa moldada.
    const FATOR_TERMINAL = [[32, 1], [40, 1.15], [63, 1.3], [80, 2], [100, 2.4], [125, 4.5], [160, 5.5], [Infinity, 7]];
    const FATOR_GERAL = [[63, 1], [80, 1.6], [100, 2], [125, 4], [160, 5], [200, 6.5], [Infinity, 7.5]];
    const FATOR_IDR = [[40, 1], [63, 1.15], [80, 1.6], [100, 1.9], [Infinity, 2.4]];

    const fatorPrecoDisjuntor = (corrente, geral) => faixa(geral ? FATOR_GERAL : FATOR_TERMINAL, Number(corrente) || 0);
    const fatorPrecoIdr = (corrente, tipo) => faixa(FATOR_IDR, Number(corrente) || 0) * (/^(A|F|B)$/.test(String(tipo)) ? 1.4 : 1);
    /** Caixa do quadro: o preço da tabela é o da de 24 módulos. */
    const fatorPrecoQuadro = modulos => Math.max(0.5, (Number(modulos) || 24) / 24);

    return Object.freeze({
        CORES, condutores, embalagem, disjuntores, tueLigacaoDireta, aparelhagem, caixasDePassagem,
        fatorPrecoDisjuntor, fatorPrecoIdr, fatorPrecoQuadro
    });
});
