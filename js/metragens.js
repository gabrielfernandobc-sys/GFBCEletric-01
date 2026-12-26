/* =============================================================================
   PRO-ELÉTRICA CAD — METRAGENS DE FIOS E ELETRODUTOS A PARTIR DO DESENHO
   -----------------------------------------------------------------------------
   Regras sem DOM (testáveis no Node). As metragens saem dos mesmos trechos que o
   diagrama unifilar desenha (js/unifilar.js → montarTrechosComodo), para que o
   desenho, a queda de tensão e a lista de compras contem a mesma instalação:

     subida     quadro → laje (ou piso) e prumada até o andar: uma vez por circuito
     principal  acima do quadro → caixa de luz de cada cômodo
     ramais     caixa de luz → interruptores, tomadas, TUEs e luzes extras
                (tomadas em sequência seguem pela parede, de caixa em caixa)

     1. medir()                 metros de eletroduto e de cada condutor por trecho
                                e por circuito; distância do quadro a cada ponto
     2. distanciaEquivalente()  comprimento usado na queda de tensão
     3. consolidar()            depois do dimensionamento: eletroduto por diâmetro,
                                proteção (PE) por seção e fios por circuito
     4. chegadasNoQuadro()      eletrodutos dos circuitos que entram na caixa do quadro

   Uso no navegador: window.Metragens    Uso no Node: require('./js/metragens.js')
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.Metragens = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const FATOR_CURVA = 1.08;          // curvas e desvios do eletroduto na laje ou no piso
    const CIRCUITOS_POR_ELETRODUTO = 3;   // premissa do agrupamento (FCA) quando o projeto não informa outra
    const TOMADA_CARREGADA_A = 10;     // aparelho comum ligado na tomada mais distante

    const circuitosDe = condutores => [...new Set((condutores || []).map(c => c.circ).filter(n => n != null))].sort((a, b) => a - b);

    /**
     * @param {Object} p
     * @param {number} p.escala  px por metro
     * @param {number} [p.circuitosPorEletroduto]  premissa do FCA: acima dela o trecho vira eletrodutos em paralelo
     * @param {Set<number>} [p.circuitosExclusivos]  circuitos em eletroduto só deles (TUEs de corrente alta)
     * @param {Array} p.comodos  [{ id, pavimentoId, luz, trechos, perfil }]; trechos = montarTrechosComodo();
     *   perfil = { pe, passagem: 'teto'|'chao', sobra, vQuadro, prumada, altura(ponto) } em metros
     * @returns {{trechos: Array, porCircuito: Object}}
     *   trechos: { tipo, comodoId, pavimentoId, pontoId, metros, condutores: [{...condutor, m}], circuitos }
     *   porCircuito[n]: { rota, fios: {F, N, R}, destinos: [{ id, tipo, dist }] }
     */
    function medir(p) {
        const E = Number(p.escala) > 0 ? Number(p.escala) : 40;
        const curva = p.fatorCurva || FATOR_CURVA;
        const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) / E;
        const trechos = [];
        const destinos = {};
        const registrarDestino = (circ, id, tipo, d) => { if (circ != null) (destinos[circ] = destinos[circ] || []).push({ id, tipo, dist: d }); };
        const maxCirc = Math.max(1, Math.round(Number(p.circuitosPorEletroduto) || CIRCUITOS_POR_ELETRODUTO));
        const exclusivos = p.circuitosExclusivos || new Set();
        const guardar = (comodo, tipo, metros, condutores, m, pontoId) => {
            // o mesmo agrupamento usado no FCA: cada eletroduto leva até `maxCirc` circuitos e a sua proteção
            const nums = circuitosDe(condutores), comuns = nums.filter(n => !exclusivos.has(n));
            const grupos = nums.filter(n => exclusivos.has(n)).map(n => [n]);
            for (let i = 0; i < comuns.length; i += maxCirc) grupos.push(comuns.slice(i, i + maxCirc));
            if (!grupos.length) grupos.push([]);
            grupos.forEach(grupo => {
                trechos.push({
                    tipo, comodoId: comodo.id, pavimentoId: comodo.pavimentoId, pontoId: pontoId != null ? pontoId : null, metros,
                    condutores: condutores.filter(c => c.circ == null || grupo.includes(c.circ))
                        .map(c => Object.assign({}, c, { m: typeof m === 'function' ? m(c) : m })),
                    circuitos: grupo
                });
            });
        };

        // subida do quadro até o andar: cada circuito sobe uma vez
        const porAndar = new Map();
        (p.comodos || []).forEach(c => {
            const k = c.pavimentoId;
            if (!porAndar.has(k)) porAndar.set(k, { comodo: c, circ: new Map() });
            const principal = (c.trechos || []).find(t => t.tipo === 'principal');
            ((principal && principal.condutores) || []).forEach((cond, i, lista) => {
                if (cond.circ == null) return;
                const circ = porAndar.get(k).circ;
                if (!circ.has(cond.circ)) circ.set(cond.circ, new Map());
                // retorno que vem do painel (automação cabeada): um por cômodo; os demais, um conjunto por circuito
                const ordem = lista.slice(0, i).filter(o => o.circ === cond.circ && o.tipo === cond.tipo).length;
                circ.get(cond.circ).set(cond.tipo === 'R' ? `R:${c.id}:${ordem}` : `${cond.tipo}:${ordem}`, cond);
            });
        });
        porAndar.forEach(({ comodo, circ }) => {
            const { vQuadro, prumada, sobra } = comodo.perfil;
            if (!circ.size) return;
            const metros = vQuadro + prumada;
            const cond = [].concat(...[...circ.values()].map(m => [...m.values()]));
            guardar({ id: null, pavimentoId: comodo.pavimentoId }, 'subida', metros, cond.concat([{ tipo: 'T' }]), metros + 2 * sobra);
        });

        (p.comodos || []).forEach(c => {
            const pf = c.perfil;
            const chao = pf.passagem === 'chao';
            const vertical = h => (chao ? h : Math.max(0, pf.pe - h));       // da laje (ou do piso) até a altura h
            const altura = pt => Math.max(0, Math.min(pf.pe, Number(pf.altura(pt)) || 0));
            const lista = c.trechos || [];
            const principal = lista.find(t => t.tipo === 'principal');
            if (!principal) return;
            const caminho = [principal.de, ...(principal.via || []), principal.para];
            let mPrincipal = 0;
            for (let i = 0; i < caminho.length - 1; i++) mPrincipal += dist(caminho[i], caminho[i + 1]);
            mPrincipal *= curva;
            if (principal.condutores.length) guardar(c, 'principal', mPrincipal, principal.condutores, mPrincipal + 2 * pf.sobra);
            const ateLuz = pf.vQuadro + pf.prumada + mPrincipal;              // quadro → caixa de luz (ou ponto no piso sob ela)

            const interruptores = lista.filter(t => t.tipo === 'interruptor');
            const convencionais = interruptores.filter(t => !t.barramento);
            const circLuz = (principal.condutores.find(k => k.circ === c.circIlum) || {}).circ;
            if (chao && circLuz != null) {
                // pelo piso, a luz é alimentada pela descida do interruptor; sem ele, por uma subida própria
                const condLuz = principal.condutores.filter(k => k.circ === circLuz && (convencionais.length ? k.tipo === 'N' : true)).concat([{ tipo: 'T' }]);
                guardar(c, 'luz', convencionais.length ? 0 : pf.pe, condLuz, pf.pe + 2 * pf.sobra);
            }

            let maiorComando = chao && !convencionais.length ? pf.pe : 0;
            interruptores.forEach(t => {
                const h = dist(t.de, t.para) * curva, alt = altura(t.para);
                const metros = h + (chao ? pf.pe : vertical(alt));
                // pelo piso: a fase sobe até o interruptor e o retorno segue dele até a luz
                guardar(c, 'interruptor', metros, t.condutores, k => (chao ? h + (k.tipo === 'R' ? pf.pe - alt : alt) : metros) + 2 * pf.sobra, t.pontoId);
                if (!t.barramento) maiorComando = Math.max(maiorComando, metros);
            });
            registrarDestino(circLuz, c.id, 'ilum', ateLuz + maiorComando);

            const acumulado = new Map();                                       // tomadas em sequência
            lista.forEach(t => {
                if (t.tipo === 'ilum') {
                    const m = dist(t.de, t.para) * curva;
                    guardar(c, 'ilum', m, t.condutores, m + 2 * pf.sobra, t.pontoId);
                } else if (t.tipo === 'tug' || t.tipo === 'tue') {
                    const anterior = acumulado.get(t.de);
                    // em sequência: pela parede (desvios em ângulo reto) e na altura das caixas
                    const m = anterior === undefined
                        ? dist(t.de, t.para) * curva + vertical(altura(t.para))
                        : (Math.abs(t.para.x - t.de.x) + Math.abs(t.para.y - t.de.y)) / E + Math.abs(altura(t.para) - altura(t.de));
                    const total = (anterior === undefined ? ateLuz : anterior) + m;
                    if (t.tipo === 'tug') acumulado.set(t.para, total);
                    guardar(c, t.tipo, m, t.condutores, m + 2 * pf.sobra, t.pontoId);
                    registrarDestino(t.circuitoPonto, t.pontoId, t.tipo, total);
                }
            });
        });

        const porCircuito = {};
        trechos.forEach(t => {
            t.circuitos.forEach(n => {
                const r = porCircuito[n] = porCircuito[n] || { rota: 0, fios: { F: 0, N: 0, R: 0 }, destinos: destinos[n] || [] };
                const doCirc = t.condutores.filter(k => k.circ === n);
                r.rota += Math.max(...doCirc.map(k => k.m));
                doCirc.forEach(k => { if (r.fios[k.tipo] !== undefined) r.fios[k.tipo] += k.m; });
            });
        });
        return { trechos, porCircuito };
    }

    /**
     * Comprimento equivalente para a queda de tensão, com a corrente de projeto inteira do circuito:
     * o que daria a mesma queda que as cargas nos seus lugares (método dos watts × metros, Σ P·d / Σ P,
     * como se todas pendessem do mesmo tronco). Nas tomadas, supõe ainda um aparelho de 10 A ligado na
     * mais distante; o restante da corrente segue distribuído.
     * @param {Array<{dist:number, pot:number}>} cargas
     * @param {{corrente:number, tomadas:boolean}} op  corrente de projeto (A) e se é circuito de tomadas
     */
    function distanciaEquivalente(cargas, op) {
        const lista = (cargas || []).filter(c => Number(c.dist) > 0);
        if (!lista.length) return 0;
        const maior = Math.max(...lista.map(c => c.dist));
        const potTotal = lista.reduce((s, c) => s + (Number(c.pot) || 0), 0);
        const media = potTotal > 0 ? lista.reduce((s, c) => s + (Number(c.pot) || 0) * c.dist, 0) / potTotal : maior;
        if (!(op && op.tomadas)) return media;
        const ib = Number(op.corrente) || 0;
        const naPonta = Math.min(ib, TOMADA_CARREGADA_A);
        return ib > 0 ? (naPonta * maior + (ib - naPonta) * media) / ib : maior;
    }

    /** Eletroduto de um trecho e a seção da sua proteção (a maior entre os circuitos que leva). */
    function dimensionarTrecho(t, circuitos, dimensionarEletroduto) {
        const circs = t.circuitos.map(n => circuitos[n]).filter(Boolean);
        const secaoPE = circs.length ? Math.max(...circs.map(c => c.secaoPE || c.secao)) : 1.5;
        const secoes = t.condutores.map(k => k.tipo === 'T' ? secaoPE : ((circuitos[k.circ] || {}).secao || 1.5));
        return { secaoPE, eletroduto: dimensionarEletroduto(secoes) };
    }

    /**
     * Eletrodutos dos circuitos que chegam à caixa do quadro: as subidas (um por grupo de circuitos e por
     * andar) e os dedicados. São os mesmos trechos da lista de materiais.
     * @param {Array} trechos      de medir()
     * @param {Object} circuitos   por número, só os do quadro: { secao, secaoPE }
     * @param {Function} dimensionarEletroduto  NBR5410.dimensionarEletrodutoPorOcupacao
     * @returns {Array<{pavimentoId, circuitos: number[], condutores: Array, secaoPE, dn, polegadas, taxa}>}
     */
    function chegadasNoQuadro(trechos, circuitos, dimensionarEletroduto) {
        return (trechos || []).filter(t => t.tipo === 'subida' || t.tipo === 'dedicado').map(t => {
            const nums = t.circuitos.filter(n => circuitos[n]);
            if (!nums.length) return null;
            const doQuadro = { circuitos: nums, condutores: t.condutores.filter(k => k.circ == null || circuitos[k.circ]) };
            const { secaoPE, eletroduto } = dimensionarTrecho(doQuadro, circuitos, dimensionarEletroduto);
            return Object.assign(doQuadro, { pavimentoId: t.pavimentoId, secaoPE, dn: eletroduto.dn, polegadas: eletroduto.polegadas, taxa: eletroduto.taxa });
        }).filter(Boolean);
    }

    /**
     * Quantidades depois do dimensionamento.
     * @param {Array} trechos      de medir()
     * @param {Object} circuitos   por número: { secao, secaoPE, fator } — fator = comprimento manual / CAD
     * @param {Function} dimensionarEletroduto  NBR5410.dimensionarEletrodutoPorOcupacao
     * @returns {{ eletrodutos: {[dn]: {metros, trechos, circuitos}}, metrosEletroduto, pe: {[secao]: {metros, circuitos}}, maxCircuitos }}
     */
    function consolidar(trechos, circuitos, dimensionarEletroduto) {
        const eletrodutos = {}, pe = {};
        let metrosEletroduto = 0, maxCircuitos = 0;
        (trechos || []).forEach(t => {
            const circs = t.circuitos.map(n => circuitos[n]).filter(Boolean);
            const fator = circs.length ? Math.max(...circs.map(c => c.fator || 1)) : 1;
            maxCircuitos = Math.max(maxCircuitos, t.circuitos.length);
            const { secaoPE, eletroduto: e } = dimensionarTrecho(t, circuitos, dimensionarEletroduto);
            t.condutores.filter(k => k.tipo === 'T').forEach(k => {
                const r = pe[secaoPE] = pe[secaoPE] || { metros: 0, circuitos: new Set() };
                r.metros += k.m * fator;
                t.circuitos.forEach(n => r.circuitos.add(n));
            });
            if (!(t.metros > 0)) return;
            const r = eletrodutos[e.dn] = eletrodutos[e.dn] || { metros: 0, trechos: 0, circuitos: new Set() };
            r.metros += t.metros * fator;
            r.trechos++;
            t.circuitos.forEach(n => r.circuitos.add(n));
            metrosEletroduto += t.metros * fator;
        });
        return { eletrodutos, metrosEletroduto, pe, maxCircuitos };
    }

    return Object.freeze({ medir, distanciaEquivalente, consolidar, chegadasNoQuadro, FATOR_CURVA, CIRCUITOS_POR_ELETRODUTO, TOMADA_CARREGADA_A });
});
