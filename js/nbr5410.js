/* =============================================================================
   PRO-ELÉTRICA CAD — NÚCLEO DE CÁLCULO NBR 5410
   -----------------------------------------------------------------------------
   Regras de dimensionamento de circuitos terminais e de demanda, isoladas da
   interface. Nenhuma função aqui acessa o DOM nem o objeto global `state`:
   tudo entra por parâmetro e sai por retorno, para poder ser testado e
   auditado de forma independente.

   Uso no navegador:  <script src="js/nbr5410.js"></script>  →  window.NBR5410
   Uso no Node.js:    const NBR5410 = require('./js/nbr5410.js');
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.NBR5410 = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // =========================================================================
    // 1. CONSTANTES NORMATIVAS
    // =========================================================================

    // Resistividade do cobre a 70 °C (temperatura de serviço em regime contínuo
    // do PVC), em Ω·mm²/m — NBR 5410 Anexo J / Tabela 35.
    const RESISTIVIDADE_COBRE_70C = 0.0221;

    // Seções nominais comerciais de condutores de cobre (mm²).
    const SECOES_PADRONIZADAS = [1.5, 2.5, 4.0, 6.0, 10.0, 16.0, 25.0, 35.0, 50.0, 70.0, 95.0, 120.0];

    // Capacidade de condução de corrente Iz (A) — NBR 5410 Tabela 36,
    // método de referência B1 (condutores isolados em eletroduto embutido em
    // alvenaria), cobre, isolação PVC 70 °C, 2 condutores carregados, 30 °C.
    // Valores de referência: devem ser corrigidos por FCA (Tabela 42) e FCT (Tabela 40).
    const IZ_METODO_B1 = {
        1.5: 17.5, 2.5: 24, 4.0: 32, 6.0: 41, 10.0: 57, 16.0: 76,
        25.0: 101, 35.0: 125, 50.0: 151, 70.0: 192, 95.0: 232, 120.0: 269
    };

    // Isolação EPR/XLPE (90 °C), método B1, 30 °C — NBR 5410 Tabela 37 (cabos 0,6/1 kV).
    const IZ_METODO_B1_EPR = {
        1.5: 23, 2.5: 31, 4.0: 42, 6.0: 54, 10.0: 75, 16.0: 100,
        25.0: 133, 35.0: 164, 50.0: 198, 70.0: 253, 95.0: 306, 120.0: 354
    };
    const IZ_METODO_B1_3C_EPR = {
        1.5: 20, 2.5: 28, 4.0: 37, 6.0: 48, 10.0: 66, 16.0: 88,
        25.0: 117, 35.0: 144, 50.0: 175, 70.0: 222, 95.0: 269, 120.0: 312
    };

    // Mesmo método B1 (PVC 70 °C, 30 °C), 3 condutores carregados — alimentadores
    // bifásicos (F+F+N) e trifásicos (F+F+F) — NBR 5410 Tabela 36, coluna 3.
    const IZ_METODO_B1_3C = {
        1.5: 15.5, 2.5: 21, 4.0: 28, 6.0: 36, 10.0: 50, 16.0: 68,
        25.0: 89, 35.0: 110, 50.0: 134, 70.0: 171, 95.0: 207, 120.0: 239
    };

    // Queda de tensão máxima desde o ponto de entrega da rede pública de BT até
    // qualquer ponto de utilização (alimentador + circuito terminal) — item 6.2.7.1 c).
    const QUEDA_TENSAO_TOTAL_MAX_PCT = 5.0;

    // Correntes nominais comerciais de disjuntores termomagnéticos (A) — NBR NM 60898.
    const DISJUNTORES_PADRONIZADOS = [10, 16, 20, 25, 32, 40, 50, 63, 70, 80, 100, 125];

    // Fator de correção de agrupamento (FCA) — NBR 5410 Tabela 42, item 1
    // (feixe de circuitos em eletroduto ou em conduto fechado). Chave: nº de circuitos.
    const FCA_TABELA_42 = [
        { ate: 1, fca: 1.00 }, { ate: 2, fca: 0.80 }, { ate: 3, fca: 0.70 }, { ate: 4, fca: 0.65 },
        { ate: 5, fca: 0.60 }, { ate: 6, fca: 0.57 }, { ate: 7, fca: 0.54 }, { ate: 8, fca: 0.52 },
        { ate: 11, fca: 0.50 }, { ate: 15, fca: 0.45 }, { ate: 19, fca: 0.41 }, { ate: Infinity, fca: 0.38 }
    ];

    // Fator de correção de temperatura (FCT) para isolação PVC, temperatura
    // ambiente (instalações não subterrâneas) — NBR 5410 Tabela 40.
    const FCT_TABELA_40_PVC = [
        { ate: 10, fct: 1.22 }, { ate: 15, fct: 1.17 }, { ate: 20, fct: 1.12 }, { ate: 25, fct: 1.06 },
        { ate: 30, fct: 1.00 }, { ate: 35, fct: 0.94 }, { ate: 40, fct: 0.87 }, { ate: 45, fct: 0.79 },
        { ate: 50, fct: 0.71 }, { ate: 55, fct: 0.61 }, { ate: 60, fct: 0.50 }
    ];

    // FCT para isolação EPR/XLPE (90 °C), temperatura ambiente — NBR 5410 Tabela 40.
    const FCT_TABELA_40_EPR = [
        { ate: 10, fct: 1.15 }, { ate: 15, fct: 1.12 }, { ate: 20, fct: 1.08 }, { ate: 25, fct: 1.04 },
        { ate: 30, fct: 1.00 }, { ate: 35, fct: 0.96 }, { ate: 40, fct: 0.91 }, { ate: 45, fct: 0.87 },
        { ate: 50, fct: 0.82 }, { ate: 55, fct: 0.76 }, { ate: 60, fct: 0.71 }
    ];

    // Isolação dos condutores: temperatura máxima em serviço contínuo (NBR 5410 Tabela 35)
    const ISOLACOES = Object.freeze({
        pvc: Object.freeze({ id: 'pvc', rotulo: 'PVC 70 °C', temperaturaServico: 70 }),
        epr: Object.freeze({ id: 'epr', rotulo: 'EPR/XLPE 90 °C', temperaturaServico: 90 })
    });

    // Queda de tensão no método detalhado:
    //  - resistividade do cobre recozido a 20 °C (padrão IACS, NBR 5111 / IEC 60028) corrigida para a
    //    temperatura de serviço da isolação: ρθ = ρ20 · [1 + α20 · (θ − 20)];
    //  - reatância indutiva dos condutores em eletroduto, ≈ 0,08 mΩ/m (valor usual, p. ex. UTE C 15-105),
    //    considerada a partir de 25 mm², quando passa a pesar frente à resistência;
    //  - fator de potência da carga: 1 nas resistivas (chuveiro, torneira, aquecedor), 0,95 nas demais.
    const RESISTIVIDADE_COBRE_20C = 0.017241;
    const COEF_TEMPERATURA_COBRE = 0.00393;
    const REATANCIA_CONDUTOR_OHM_M = 0.00008;
    const SECAO_MINIMA_REATANCIA = 25;
    const METODOS_QUEDA = Object.freeze({
        simplificado: 'Simplificado: ΔV = 2·ρ·L·Ib/S (monofásico) ou √3·ρ·L·Ib/S (trifásico), ρ = 0,0221 Ω·mm²/m',
        detalhado: 'Detalhado: ΔV = k·L·Ib·(ρθ/S·cos φ + X·sen φ), ρθ na temperatura de serviço da isolação e X = 0,08 mΩ/m a partir de 25 mm²'
    });

    // Premissas padrão do projeto (ajustáveis por projeto na interface).
    // 3 circuitos no trecho de eletroduto mais carregado (saída do quadro) é a
    // premissa usual em projetos residenciais.
    // sobraCaixaM: sobra de condutor deixada em cada caixa (m por extremidade do trecho);
    // reservaCabosPct: reserva de compra sobre a metragem (perdas, emendas e cortes)
    // redeTensao: '127/220' (padrão, inclusive para projetos antigos) ou '220/380';
    // metodoQueda: 'simplificado' (2ρLI/S e √3ρLI/S com ρ a 70 °C) ou 'detalhado' (ver calcularQuedaTensao)
    // tueEletrodutoProprio: aparelhos de 25 A ou mais (chuveiro, cooktop...) em eletroduto só deles, como
    // se faz na obra — sem o fator de agrupamento, a seção bate com a tabela do fabricante
    const PARAMETROS_PADRAO = Object.freeze({ circuitosAgrupados: 3, tueEletrodutoProprio: true, temperaturaAmbiente: 30, sobraCaixaM: 0.30, reservaCabosPct: 10, redeTensao: '127/220', metodoQueda: 'simplificado', isolacao: 'pvc' });

    // Tensões nominais das redes de baixa tensão das distribuidoras (PRODIST, Módulo 8):
    // 127/220 V (Sudeste, Centro-Oeste e boa parte do país) e 220/380 V (Nordeste, parte do Sul,
    // DF e outras regiões). fn = fase-neutro, ff = fase-fase.
    const REDES_TENSAO = Object.freeze({
        '127/220': Object.freeze({ id: '127/220', fn: 127, ff: 220, rotulo: '127/220 V' }),
        '220/380': Object.freeze({ id: '220/380', fn: 220, ff: 380, rotulo: '220/380 V' })
    });

    // Alturas de instalação (m do piso acabado) usadas no app: tomada baixa, média (bancada,
    // interruptor) e alta (chuveiro, ar-condicionado); luz no teto.
    const ALTURAS_PONTO = Object.freeze({ baixa: 0.30, media: 1.20, alta: 2.00 });
    const ALTURA_CENTRO_QUADRO = 1.50;

    // Disjuntor mínimo adotado em qualquer circuito (A).
    const DISJUNTOR_MINIMO = 10;
    // Tomadas de uso geral: 16 A. Um disjuntor de 10 A desarma com um secador ou um ferro de passar, e os
    // condutores mínimos de 2,5 mm² (Tabela 47) já permitem 16 A com três circuitos no eletroduto.
    const DISJUNTOR_MINIMO_TUG = 16;
    // A partir deste disjuntor a TUE segue em eletroduto próprio (premissa tueEletrodutoProprio)
    const DISJUNTOR_ELETRODUTO_PROPRIO = 25;

    // Diâmetro externo (mm) de cabos flexíveis de cobre 750 V, classe 5, isolação PVC
    // (NBR NM 247-3). Valores típicos de catálogos de fabricantes nacionais; o
    // diâmetro real varia por marca — confira o catálogo do cabo especificado.
    const DIAMETRO_EXTERNO_CABO_MM = {
        1.5: 3.0, 2.5: 3.6, 4.0: 4.2, 6.0: 4.8, 10.0: 6.3, 16.0: 7.6,
        25.0: 9.4, 35.0: 10.9, 50.0: 12.9, 70.0: 15.0, 95.0: 17.0, 120.0: 19.2
    };

    // Eletrodutos de PVC flexível corrugado (NBR 15465): diâmetro nominal e
    // diâmetro interno típico (mm). Valores aproximados de catálogo — confira o
    // fabricante; o corrugado tem o menor diâmetro interno entre os tipos usuais.
    const ELETRODUTOS_DN = [
        { dn: 20, polegadas: '1/2"', diametroInterno: 15.4 },
        { dn: 25, polegadas: '3/4"', diametroInterno: 19.0 },
        { dn: 32, polegadas: '1"', diametroInterno: 24.7 },
        { dn: 40, polegadas: '1.1/4"', diametroInterno: 31.4 },
        { dn: 50, polegadas: '1.1/2"', diametroInterno: 40.0 },
        { dn: 60, polegadas: '2"', diametroInterno: 50.0 }
    ];

    // Queda de tensão máxima em circuitos terminais (%) — NBR 5410 item 6.2.7.
    const QUEDA_TENSAO_MAX_PCT = 4.0;

    // Seções mínimas de condutores (mm²) — NBR 5410 Tabela 47.
    const SECAO_MINIMA_ILUMINACAO = 1.5;
    const SECAO_MINIMA_FORCA = 2.5;

    // Limites de potência por circuito usados na divisão automática de circuitos.
    const LIMITE_POT_ILUMINACAO_VA = 1200; // ~9,4 A a 127 V (disjuntor 10 A / cabo 1,5 mm²)
    const LIMITE_POT_TUG_VA = 2200;        // ~17,3 A a 127 V (disjuntor 20 A / cabo 2,5 mm²)

    // Fator de potência residencial normativo adotado no cálculo de demanda.
    const FATOR_POTENCIA_RESIDENCIAL = 0.95;

    // Fator de demanda aplicado às cargas que não são aquecimento nem ar-condicionado.
    const FD_OUTRAS_CARGAS = 0.70;
    // Recarga de veículo elétrico: cada ponto à corrente nominal (IEC 60364-7-722.311 / NBR 17019)
    const FD_RECARGA_VEICULAR = 1.0;
    const ehRecargaVeicular = nome => /carregador|wallbox|recarga veicular|ve[ií]culo el[eé]trico/i.test(nome || '');

    // Tolerância numérica: correntes (A), capacidades de condução (A) e quedas de tensão (%)
    // são comparadas com 2 casas decimais. Assim, um ponto de 16 A por fase calculado como
    // 16,00005 A (arredondamento da potência em W) fica no disjuntor de 16 A, e não no de 20 A.
    const CASAS_TOLERANCIA = 2;

    // =========================================================================
    // 2. FUNÇÕES AUXILIARES
    // =========================================================================

    /**
     * Arredonda para `casas` decimais (padrão: 2, a tolerância das comparações normativas).
     * O 1e-9 compensa a representação binária (16,005 × 100 = 1600,4999…).
     */
    function arredondar(valor, casas) {
        const f = Math.pow(10, casas === undefined ? CASAS_TOLERANCIA : casas);
        const v = Number(valor) || 0;
        return Math.sign(v) * Math.round(Math.abs(v) * f + 1e-9) / f;
    }

    /** Iz (A) da seção no método B1, sem correções. Lança erro para seção fora da tabela. */
    function izMetodoB1(secaoMm2) {
        const iz = IZ_METODO_B1[secaoMm2];
        if (iz === undefined) throw new Error(`Seção ${secaoMm2} mm² não consta da Tabela 36 (método B1).`);
        return iz;
    }

    /** FCA da Tabela 42 para o número de circuitos agrupados no mesmo eletroduto. */
    function fatorAgrupamento(circuitosAgrupados) {
        const n = Math.max(1, Math.round(Number(circuitosAgrupados) || 1));
        return FCA_TABELA_42.find(l => n <= l.ate).fca;
    }

    /** Isolação ('pvc' | 'epr'), padrão PVC 70 °C. */
    function obterIsolacao(isolacao) {
        return ISOLACOES[String(isolacao || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 3)] || ISOLACOES.pvc;
    }

    /**
     * FCT da Tabela 40 (ambiente; PVC ou EPR/XLPE). Temperaturas intermediárias usam a linha
     * imediatamente superior (a favor da segurança); acima de 60 °C usa a última linha.
     */
    function fatorTemperatura(temperaturaAmbiente, isolacao) {
        const t = Number(temperaturaAmbiente);
        if (!isFinite(t)) return 1.00;
        const tabela = obterIsolacao(isolacao).id === 'epr' ? FCT_TABELA_40_EPR : FCT_TABELA_40_PVC;
        const linha = tabela.find(l => t <= l.ate);
        return linha ? linha.fct : tabela[tabela.length - 1].fct;
    }

    /** Iz da Tabela 36 (PVC) ou 37 (EPR/XLPE), método B1, sem correções. */
    function izTabela(secaoMm2, condutoresCarregados, isolacao) {
        const epr = obterIsolacao(isolacao).id === 'epr';
        const tabela = condutoresCarregados === 3 ? (epr ? IZ_METODO_B1_3C_EPR : IZ_METODO_B1_3C) : (epr ? IZ_METODO_B1_EPR : IZ_METODO_B1);
        const iz = tabela[secaoMm2];
        if (iz === undefined) throw new Error(`Seção ${secaoMm2} mm² não consta da Tabela ${epr ? 37 : 36} (B1, ${condutoresCarregados === 3 ? 3 : 2} condutores).`);
        return iz;
    }

    /** Iz corrigida = Iz(B1) × FCA × FCT (isolação PVC, padrão, ou EPR/XLPE). */
    function izCorrigida(secaoMm2, fca, fct, condutoresCarregados, isolacao) {
        // circuito trifásico (3 fases carregadas): coluna de 3 condutores da Tabela 36/37
        return izTabela(secaoMm2, condutoresCarregados === 3 ? 3 : 2, isolacao) * fca * fct;
    }

    /** Altura do ponto (m): 'teto'/luz = pé-direito; baixa 0,30; media 1,20; alta 2,00. */
    function alturaDoPonto(altura, peDireito) {
        const pe = Number(peDireito) || 2.8;
        if (altura === 'teto') return pe;
        return ALTURAS_PONTO[altura] !== undefined ? ALTURAS_PONTO[altura] : ALTURAS_PONTO.media;
    }

    /**
     * Trecho vertical do eletroduto até uma caixa na altura `alturaM`, conforme a passagem dos cabos:
     *   'teto' — pela laje (padrão das construções brasileiras tradicionais): o eletroduto corre
     *            embutido na laje e desce pela parede até a caixa → pé-direito − altura;
     *   'chao' — pelo piso/contrapiso: sobe da laje de piso até a caixa → altura.
     */
    function trechoVertical(passagem, peDireito, alturaM) {
        const pe = Number(peDireito) || 2.8;
        const h = Math.max(0, Math.min(pe, Number(alturaM) || 0));
        return passagem === 'chao' ? h : pe - h;
    }

    /** Carga trifásica (3F): campo fases = 3 ou "trifásico"/"3F" no nome do aparelho. */
    function ehCargaTrifasica(ponto) {
        if (!ponto) return false;
        if (Number(ponto.fases) === 3) return true;
        return /trif[aá]sic|(^|[^a-z0-9])3f([^a-z0-9]|$)/i.test(String(ponto.nome || ''));
    }

    /**
     * Corrente de projeto da carga (A): monofásica ou bifásica Ib = P / (V · cos φ);
     * trifásica equilibrada Ib = P / (√3 · V · cos φ), com V a tensão entre fases.
     * Sem `fp`, cos φ = 1 (potência já em VA).
     */
    function correnteDaCarga(potW, tensaoV, fases, fp) {
        const P = Number(potW) || 0, V = Number(tensaoV) || 220;
        const cosFi = Number(fp) > 0 && Number(fp) <= 1 ? Number(fp) : 1;
        return Number(fases) === 3 ? P / (Math.sqrt(3) * V * cosFi) : P / (V * cosFi);
    }

    /** Rede de BT pelo id ('127/220' | '220/380') ou pelas premissas; padrão 127/220 V. */
    function obterRede(rede) {
        if (rede && typeof rede === 'object' && rede.fn) return rede;
        const id = rede && typeof rede === 'object' ? rede.redeTensao : rede;
        return REDES_TENSAO[String(id || '').replace(/\s|v/gi, '')] || REDES_TENSAO['127/220'];
    }

    /**
     * Polos do circuito da carga na rede: trifásica → 3P (3F+N, tensão entre fases);
     * tensão fase-fase → 2P (F+F); demais → 1P (F+N). Na rede 127/220 V um aparelho de 220 V
     * é bifásico (F+F); na 220/380 V ele é ligado entre fase e neutro (F+N).
     */
    function polosDaCarga(tensaoV, fases, rede) {
        const r = obterRede(rede);
        if (Number(fases) === 3) return '3P';
        return Number(tensaoV) >= r.ff - 1 ? '2P' : '1P';
    }

    /** Corrente por fase escrita no nome do aparelho ("… (16 A por fase)"), ou null. */
    function correntePorFaseNoNome(nome) {
        const m = String(nome || '').match(/(\d+(?:[.,]\d+)?)\s*A\s+por\s+fase/i);
        return m ? parseFloat(m[1].replace(',', '.')) : null;
    }

    /**
     * Tensão (V) de uma carga na rede escolhida. Os cadastros do app (modelos, catálogo,
     * atalhos) são escritos na convenção 127/220 V; na rede 220/380 V:
     *   TUG, iluminação, interruptor e aparelhos de 127 V → 220 V (F+N);
     *   aparelhos de 220 V → 220 V (F+N); trifásicos → 380 V entre fases.
     * De volta à rede 127/220 V: TUG/iluminação → 127 V, 380 V → 220 V, trifásicos → 220 V.
     * TUG com `tomada220` fica em 220 V nas duas redes (F+F em 127/220 V, F+N em 220/380 V).
     * @param {Object} carga {tipo, tensao, fases, tomada220}
     */
    function tensaoNaRede(carga, rede) {
        const r = obterRede(rede);
        const c = carga || {};
        const v = Number(c.tensao) || 0;
        if (ehCargaTrifasica(c)) return r.ff;
        // tomada de 220 V marcada no ponto: entre fases (2P) na rede 127/220 V, fase-neutro na 220/380 V
        if (c.tipo === 'TUG' && c.tomada220) return 220;
        if (c.tipo === 'TUG' || c.tipo === 'ILUM' || c.tipo === 'INTERRUPTOR' || c.tipo === 'Iluminação') return r.fn;
        if (r.fn === 220) return v >= 380 ? 380 : 220;     // 127 e 220 V → F+N; 380 V → F+F
        return v >= 220 ? 220 : (v > 0 ? 127 : 220);       // 380 V → 220 V (F+F); padrão 220 V
    }

    /**
     * Potência (W) de uma carga trifásica limitada em `correnteFase` A por fase: √3 · V_ff · I.
     * Carregador de 11 kW limitado a 16 A: 6 097 W em 127/220 V e 10 531 W em 220/380 V.
     */
    function potenciaTrifasicaPorCorrente(correnteFase, rede) {
        return Math.round(Math.sqrt(3) * obterRede(rede).ff * (Number(correnteFase) || 0));
    }

    /**
     * Potência máxima (VA) por circuito na divisão automática, mantendo as mesmas correntes da
     * rede 127/220 V (≈ 9,4 A na iluminação e ≈ 17,3 A nas TUGs): na rede 220/380 V os limites
     * crescem na razão 220/127 (arredondados a 100 VA para baixo).
     */
    function limitesPotenciaCircuito(rede) {
        const r = obterRede(rede);
        const k = r.fn / 127;
        return {
            iluminacao: Math.floor(LIMITE_POT_ILUMINACAO_VA * k / 100) * 100,
            tug: Math.floor(LIMITE_POT_TUG_VA * k / 100) * 100
        };
    }

    /**
     * Reparte as cargas (pontos ou cômodos, na ordem em que estão na planta) em circuitos: o menor
     * número de circuitos em que nenhum passa do limite, com o mais carregado o mais leve possível.
     * Uma carga sozinha acima do limite fica em circuito próprio.
     * @param {Array<{pot:number}>} itens   @param {number} limite VA por circuito
     * @returns {Array<Array>} itens de cada circuito, na ordem dada
     */
    function repartirEmCircuitos(itens, limite) {
        const lista = itens || [];
        if (!lista.length) return [];
        const acum = [0];
        lista.forEach((it, i) => { acum.push(acum[i] + (Number(it.pot) || 0)); });
        const n = lista.length;
        // melhor[k][j]: menor "circuito mais carregado" possível com os j primeiros itens em k circuitos
        const melhor = [null, acum.map(v => ({ maior: v, inicio: 0 }))];
        for (let k = 1; ; k++) {
            if (melhor[k][n].maior <= limite || k === n) {
                const partes = [];
                for (let kk = k, fim = n; kk > 0; kk--) {
                    const ini = kk === 1 ? 0 : melhor[kk][fim].inicio;
                    partes.unshift(lista.slice(ini, fim));
                    fim = ini;
                }
                return partes.filter(x => x.length);
            }
            const linha = acum.map(() => ({ maior: Infinity, inicio: 0 }));
            for (let j = k + 1; j <= n; j++) {
                for (let ini = k; ini < j; ini++) {
                    const maior = Math.max(melhor[k][ini].maior, acum[j] - acum[ini]);
                    if (maior < linha[j].maior) linha[j] = { maior, inicio: ini };
                }
            }
            melhor.push(linha);
        }
    }

    /** Seção mínima do condutor de proteção (PE) — NBR 5410 Tabela 58. */
    function secaoProtecao(secaoFaseMm2) {
        if (secaoFaseMm2 <= 16) return secaoFaseMm2;
        if (secaoFaseMm2 <= 35) return 16;
        const metade = secaoFaseMm2 / 2;
        return SECOES_PADRONIZADAS.find(s => s >= metade) || secaoFaseMm2;
    }

    /** Formata a seção como no restante do app: 2.5 → "2.5 mm²", 6 → "6 mm²". */
    function formatarSecao(secaoMm2) {
        return `${secaoMm2.toFixed(1).replace('.0', '')} mm²`;
    }

    /** Cargas resistivas (curva B): chuveiro, torneira, aquecedor, boiler. */
    function ehCargaResistiva(nome) {
        const n = (nome || '').toLowerCase();
        return n.includes('chuveiro') || n.includes('torneira') || n.includes('aquecedor') || n.includes('boiler');
    }

    /**
     * cos φ adotado para um aparelho cadastrado pela potência ativa (W): 1 nas cargas
     * resistivas e nos carregadores veiculares (cadastrados pela corrente, P = V · I, com
     * cos φ ≈ 1); 0,95 nas demais — o mesmo fator da demanda (kVA = kW / 0,95).
     */
    function fatorPotenciaCarga(nome) {
        const n = (nome || '').toLowerCase();
        if (ehCargaResistiva(n) || n.includes('carregador veicular') || n.includes('wallbox') || correntePorFaseNoNome(n) !== null) return 1;
        return FATOR_POTENCIA_RESIDENCIAL;
    }

    /**
     * Cabo e disjuntor iniciais de um circuito TUE em função da corrente de projeto.
     * @param {number} ib Corrente de projeto (A)
     * @returns {{cabo: string, disj: string}}
     */
    function selecionarProtecaoTUE(ibBruto) {
        const ib = arredondar(ibBruto);
        let cabo = '2.5 mm²';
        let disj = '20 A';
        if (ib <= 12) { cabo = '2.5 mm²'; disj = '16 A'; }
        else if (ib <= 17.5) { cabo = '2.5 mm²'; disj = '20 A'; }
        else if (ib <= 24) { cabo = '4.0 mm²'; disj = '25 A'; }
        else if (ib <= 32) { cabo = '6.0 mm²'; disj = '32 A'; }
        else if (ib <= 40) { cabo = '10.0 mm²'; disj = '40 A'; }   // Ib ≤ In: o disjuntor nunca abaixo da corrente
        else if (ib <= 50) { cabo = '16.0 mm²'; disj = '50 A'; }
        else { cabo = '25.0 mm²'; disj = '63 A'; }
        return { cabo, disj };
    }

    /** Resistividade do cobre (Ω·mm²/m) na temperatura θ (°C): ρ20 · [1 + α20 · (θ − 20)]. */
    function resistividadeCobre(temperaturaC) {
        return RESISTIVIDADE_COBRE_20C * (1 + COEF_TEMPERATURA_COBRE * ((Number(temperaturaC) || 20) - 20));
    }

    /**
     * Queda de tensão no circuito.
     *   Simplificado (padrão):
     *     monofásico (fase-neutro ou fase-fase, ida e volta): ΔV = 2 · ρ · L · Ib / S
     *     trifásico equilibrado (entre fases):               ΔV = √3 · ρ · L · Ib / S,  ρ = 0,0221
     *   Detalhado (opcoes.metodo = 'detalhado'):
     *     ΔV = k · L · Ib · (ρθ / S · cos φ + X · sen φ), k = 2 ou √3, ρθ na temperatura de serviço
     *     da isolação (70 °C PVC, 90 °C EPR/XLPE) e X = 0,08 mΩ/m a partir de 25 mm²
     *   Duas fases e neutro equilibrado (opcoes.duasFasesNeutro, bifásico de rede trifásica, fases
     *   a 120°): o neutro leva a corrente de uma fase (|I_R + I_S| = Ib) e a queda fase-neutro é a
     *   projeção de Z · (2 · I_R + I_S) = √3 · Ib · Z ∠∓30° sobre a tensão da fase:
     *     simplificado: ΔV = 1,5 · ρ · L · Ib / S  (tensaoV = fase-neutro)
     *     detalhado:    ΔV = √3 · L · Ib · max[R · cos(φ ∓ 30°) + X · sen(φ ∓ 30°)] — a pior das duas fases
     * @param {number} [fases=1] 3 para circuito trifásico
     * @param {Object} [opcoes] { metodo: 'simplificado'|'detalhado', isolacao: 'pvc'|'epr', fp: 0..1, k, duasFasesNeutro }
     * @returns {{volts: number, pct: number, metodo: string, rho: number, reatancia: number, fp: number}}
     */
    function calcularQuedaTensao(ib, comprimentoM, secaoMm2, tensaoV, fases, opcoes) {
        const op = opcoes || {};
        const k = op.duasFasesNeutro ? 1.5 : (op.k !== undefined ? op.k : (Number(fases) === 3 ? Math.sqrt(3) : 2));
        if (op.metodo !== 'detalhado') {
            const volts = (k * RESISTIVIDADE_COBRE_70C * comprimentoM * ib) / secaoMm2;
            return { volts, pct: (volts / tensaoV) * 100, metodo: 'simplificado', rho: RESISTIVIDADE_COBRE_70C, reatancia: 0, fp: 1 };
        }
        const rho = resistividadeCobre(obterIsolacao(op.isolacao).temperaturaServico);
        const fp = Math.min(1, Math.max(0, op.fp === undefined ? 1 : Number(op.fp)));
        const sen = Math.sqrt(1 - fp * fp);
        const x = secaoMm2 >= SECAO_MINIMA_REATANCIA ? REATANCIA_CONDUTOR_OHM_M : 0;
        const r = rho / secaoMm2;
        let volts;
        if (op.duasFasesNeutro) {
            const phi = Math.acos(fp), d = Math.PI / 6;
            const pior = Math.max(r * Math.cos(phi - d) + x * Math.sin(phi - d), r * Math.cos(phi + d) + x * Math.sin(phi + d));
            volts = Math.sqrt(3) * comprimentoM * ib * pior;
        } else {
            volts = k * comprimentoM * ib * (r * fp + x * sen);
        }
        return { volts, pct: (volts / tensaoV) * 100, metodo: 'detalhado', rho, reatancia: x, fp };
    }

    /** Taxa máxima de ocupação do eletroduto — NBR 5410 item 6.2.11.1.6. */
    function taxaMaximaOcupacao(numCondutores) {
        if (numCondutores <= 1) return 0.53;
        if (numCondutores === 2) return 0.31;
        return 0.40;
    }

    /** Área da seção transversal externa de um condutor (mm²). */
    function areaExternaCondutor(secaoMm2) {
        const d = DIAMETRO_EXTERNO_CABO_MM[secaoMm2];
        if (d === undefined) throw new Error(`Diâmetro externo do cabo de ${secaoMm2} mm² não cadastrado.`);
        return Math.PI * d * d / 4;
    }

    /**
     * TUE entre fases (2P) que também precisa de neutro: só quando o nome do aparelho diz
     * ("com neutro", "2F+N", "127/220 V"). Ar-condicionado, forno e chuveiro de 220 V vendidos no
     * Brasil funcionam com duas fases e proteção, sem neutro.
     */
    function tueComNeutro(nome) {
        return /neutro|(2\s*f|f\s*\+\s*f)\s*\+\s*n|127\s*\/\s*220/i.test(String(nome || '')) && !/sem neutro/i.test(String(nome || ''));
    }

    /**
     * Ar-condicionado/climatizador pelo nome do aparelho. "ar" só conta como
     * palavra inteira ("Ar 12k BTU", "Ar-condicionado"), para "lavar", "secar",
     * "Lugar" etc. não serem confundidos.
     */
    function ehArCondicionado(nome) {
        const n = (nome || '').toLowerCase();
        return /(^|[^a-zà-ú])ar([^a-zà-ú]|$)/.test(n) || n.includes('condicionado') || n.includes('climatizador') || n.includes('split');
    }

    /**
     * Condutores que o circuito leva no eletroduto (lista de seções em mm²),
     * coerente com o quantitativo de materiais do app:
     *   Iluminação: F + N + Retorno + PE   |   1P: F + N + PE   |   2P: F + F + PE
     *   TUE 2P de ar-condicionado/forno: + N (comando 127 V)
     *   3P (trifásico): F + F + F + N + PE (carregador veicular e eletrônica pedem o neutro)
     */
    function condutoresDoCircuito(circ, secaoFase, secaoPE) {
        const pe = secaoPE !== undefined ? secaoPE : secaoProtecao(secaoFase);
        const nome = (circ.nome || '').toLowerCase();
        if (circ.tipo === 'Iluminação') return [secaoFase, secaoFase, secaoFase, pe];
        if (circ.polos === '3P') return [secaoFase, secaoFase, secaoFase, secaoFase, pe];
        if (circ.polos === '2P') {
            const lista = [secaoFase, secaoFase, pe];
            if (circ.tipo === 'TUE' && tueComNeutro(nome)) lista.push(secaoFase);
            return lista;
        }
        return [secaoFase, secaoFase, pe];
    }

    /**
     * Menor eletroduto cuja área interna comporta os condutores dentro da taxa
     * máxima de ocupação. Retorna o DN, a taxa obtida e se atende.
     */
    function dimensionarEletrodutoPorOcupacao(secoesCondutores) {
        const areaCondutores = secoesCondutores.reduce((soma, sec) => soma + areaExternaCondutor(sec), 0);
        const taxaMax = taxaMaximaOcupacao(secoesCondutores.length);
        let escolhido = ELETRODUTOS_DN.find(e => areaCondutores <= taxaMax * Math.PI * e.diametroInterno * e.diametroInterno / 4);
        const atende = !!escolhido;
        if (!escolhido) escolhido = ELETRODUTOS_DN[ELETRODUTOS_DN.length - 1];
        const areaInterna = Math.PI * escolhido.diametroInterno * escolhido.diametroInterno / 4;
        const taxa = areaCondutores / areaInterna;
        return {
            dn: escolhido.dn,
            polegadas: escolhido.polegadas,
            diametroInterno: escolhido.diametroInterno,
            numCondutores: secoesCondutores.length,
            areaCondutores,
            areaInterna,
            taxa,
            taxaMax,
            atende,
            rotulo: `DN ${escolhido.dn} mm (${escolhido.polegadas}) • ${Math.round(taxa * 100)}%`
        };
    }

    /**
     * DN do eletroduto do alimentador: o maior entre a taxa de ocupação e o mínimo da distribuidora.
     * @param {{sistema, secao, secaoPE, tubo}} a  tubo = eletroduto da categoria, ex.: '32 mm (1")'
     */
    function dnEletrodutoAlimentador(a) {
        const n = a.sistema === 'trifasico' ? 4 : (a.sistema === 'bifasico' ? 3 : 2);
        const calculado = dimensionarEletrodutoPorOcupacao(Array(n).fill(a.secao).concat([a.secaoPE])).dn;
        const exigido = parseInt(String(a.tubo || '').replace(/^\D+/, ''), 10) || 0;
        return (ELETRODUTOS_DN.find(e => e.dn >= Math.max(calculado, exigido)) || { dn: calculado }).dn;
    }

    /**
     * Eletroduto do trecho compartilhado (ex.: saída do quadro) com os `n`
     * circuitos de maior área de condutores — coerente com a premissa de FCA.
     */
    function dimensionarTrechoAgrupado(circuitos, n) {
        const qtd = Math.max(1, Math.round(Number(n) || 1));
        const ordenados = (circuitos || [])
            .filter(c => Array.isArray(c.condutores) && c.condutores.length)
            .map(c => ({ c, area: c.condutores.reduce((s, sec) => s + areaExternaCondutor(sec), 0) }))
            .sort((a, b) => b.area - a.area)
            .slice(0, qtd);
        if (ordenados.length === 0) return null;
        const secoes = [].concat(...ordenados.map(o => o.c.condutores));
        return Object.assign(dimensionarEletrodutoPorOcupacao(secoes), {
            circuitos: ordenados.map(o => o.c.num)
        });
    }

    /** Circuito em área molhada ou de potência (IDR 30 mA obrigatório — item 5.1.3.2.2). */
    function ehAreaMolhadaOuPotencia(circ) {
        const nomeLower = (circ.nome || '').toLowerCase();
        return circ.tipo === 'TUE' || nomeLower.includes('cozinha') || nomeLower.includes('banheiro') ||
            nomeLower.includes('serviço') || nomeLower.includes('lavanderia') || nomeLower.includes('extern');
    }

    // =========================================================================
    // 3. DIMENSIONAMENTO DE CIRCUITO TERMINAL
    // =========================================================================

    /** TUE de corrente alta em eletroduto exclusivo (premissa do projeto): não entra no agrupamento. */
    function usaEletrodutoProprio(circ, opcoes) {
        const op = Object.assign({}, PARAMETROS_PADRAO, opcoes || {});
        if (!op.tueEletrodutoProprio || !circ || circ.tipo !== 'TUE') return false;
        const maiorAbaixo = DISJUNTORES_PADRONIZADOS.filter(d => d < DISJUNTOR_ELETRODUTO_PROPRIO).pop();
        return arredondar(Number(circ.ibVal) || 0) > maiorAbaixo;
    }

    /**
     * Dimensiona disjuntor, seção, queda de tensão, condutor de proteção,
     * eletroduto e IDR de um circuito terminal.
     *
     * Critérios (NBR 5410):
     *   1. Disjuntor: menor corrente nominal comercial In ≥ Ib (mín. 10 A).
     *      (tomadas de uso geral: 16 A).
     *   2. Seção: menor seção ≥ mínima da Tabela 47 com Iz × FCA × FCT ≥ In
     *      (Ib ≤ In ≤ Iz — item 5.3.4; para disjuntores NBR NM 60898, I2 = 1,45·In,
     *      logo a condição I2 ≤ 1,45·Iz fica atendida).
     *   3. Queda de tensão ≤ 4% (item 6.2.7): aumenta a seção até atender.
     *
     * Entrada (campos de `circ`): tipo ('Iluminação' | 'TUG' | 'TUE'), nome,
     *   tensao (V), ibVal (A), rota (m, fio lançado), distanciaCritica (m, comprimento usado na
     *   queda de tensão; sem ela usa a rota)
     * Opções: { circuitosAgrupados, temperaturaAmbiente } (padrão: 3 circuitos, 30 °C)
     *
     * Saída: o próprio `circ`, com cabo/disj definidos e os campos
     *   secaoMm2, bitola, disjuntor, fca, fct, izCorrigida, secaoPE,
     *   deltaVVolts, deltaVPct, quedaTensaoOk, quedaStatus, eletroduto,
     *   requerIdr, idrTag, ampacidadeOk, conforme, alertas[].
     */
    function dimensionarCircuito(circ, opcoes) {
        const op = Object.assign({}, PARAMETROS_PADRAO, opcoes || {});
        const isolacao = obterIsolacao(op.isolacao);
        circ.eletrodutoProprio = usaEletrodutoProprio(circ, op);
        const fca = circ.eletrodutoProprio ? 1 : fatorAgrupamento(op.circuitosAgrupados);
        const fct = fatorTemperatura(op.temperaturaAmbiente, isolacao.id);
        // Ib com a tolerância de 2 casas: é este valor que se compara com In e Iz
        // (a queda de tensão usa a corrente sem arredondar)
        const ibReal = Number(circ.ibVal) || 0;
        const ib = arredondar(ibReal);
        const alertas = [];

        // 1. Disjuntor
        const maiorDisj = DISJUNTORES_PADRONIZADOS[DISJUNTORES_PADRONIZADOS.length - 1];
        let inDisj = DISJUNTORES_PADRONIZADOS.find(d => d >= Math.max(ib, circ.tipo === 'TUG' ? DISJUNTOR_MINIMO_TUG : DISJUNTOR_MINIMO));
        if (inDisj === undefined) {
            inDisj = maiorDisj;
            alertas.push(`Corrente de projeto ${ib.toFixed(1)} A acima do maior disjuntor previsto (${maiorDisj} A): divida a carga em mais circuitos.`);
        }

        // 2. Seção pela capacidade de condução corrigida (trifásico: 3 condutores carregados)
        const fases = circ.polos === '3P' ? 3 : 1;
        const carregados = fases === 3 ? 3 : 2;
        const secaoMin = (circ.tipo === 'Iluminação') ? SECAO_MINIMA_ILUMINACAO : SECAO_MINIMA_FORCA;
        let idx = SECOES_PADRONIZADAS.findIndex(s => s >= secaoMin && arredondar(izCorrigida(s, fca, fct, carregados, isolacao.id)) >= inDisj);
        if (idx === -1) {
            idx = SECOES_PADRONIZADAS.length - 1;
            alertas.push(`Nenhuma seção até ${SECOES_PADRONIZADAS[idx]} mm² atende In ${inDisj} A com FCA ${fca.toFixed(2)} × FCT ${fct.toFixed(2)}.`);
        }

        // 3. Queda de tensão (método das premissas: simplificado, padrão, ou detalhado)
        const distParaDeltaV = circ.distanciaCritica || circ.rota;
        const opQueda = { metodo: op.metodoQueda, isolacao: isolacao.id, fp: fatorPotenciaCarga(circ.nome) };
        let queda = calcularQuedaTensao(ibReal, distParaDeltaV, SECOES_PADRONIZADAS[idx], circ.tensao, fases, opQueda);
        while (arredondar(queda.pct) > QUEDA_TENSAO_MAX_PCT && idx < SECOES_PADRONIZADAS.length - 1) {
            idx++;
            queda = calcularQuedaTensao(ibReal, distParaDeltaV, SECOES_PADRONIZADAS[idx], circ.tensao, fases, opQueda);
        }
        const quedaOk = arredondar(queda.pct) <= QUEDA_TENSAO_MAX_PCT;
        if (!quedaOk) {
            alertas.push(`Queda de tensão de ${queda.pct.toFixed(1)}% excede 4% mesmo com ${SECOES_PADRONIZADAS[idx]} mm²: reduza o comprimento ou divida o circuito.`);
        }

        const secaoNum = SECOES_PADRONIZADAS[idx];
        const iz = izCorrigida(secaoNum, fca, fct, carregados, isolacao.id);

        circ.disj = `${inDisj} A`;
        circ.cabo = formatarSecao(secaoNum);
        circ.secaoMm2 = secaoNum;
        circ.bitola = secaoNum;
        circ.disjuntor = inDisj;
        circ.fca = fca;
        circ.fct = fct;
        circ.izCorrigida = iz;
        circ.secaoPE = secaoProtecao(secaoNum);
        circ.deltaVVolts = queda.volts;
        circ.deltaVPct = queda.pct;
        circ.metodoQueda = queda.metodo;
        circ.isolacao = isolacao.id;
        circ.quedaTensaoOk = quedaOk;
        circ.quedaStatus = quedaOk
            ? `${queda.pct.toFixed(1)}% (OK ≤ 4%)`
            : `${queda.pct.toFixed(1)}% (EXCEDE 4%)`;

        // 4. Eletroduto pela taxa de ocupação (item 6.2.11.1.6) com os condutores do circuito
        circ.condutores = condutoresDoCircuito(circ, secaoNum, circ.secaoPE);
        circ.eletrodutoInfo = dimensionarEletrodutoPorOcupacao(circ.condutores);
        circ.eletrodutoDN = circ.eletrodutoInfo.dn;
        circ.eletroduto = circ.eletrodutoInfo.rotulo;
        if (!circ.eletrodutoInfo.atende) {
            alertas.push(`Condutores ocupam ${Math.round(circ.eletrodutoInfo.taxa * 100)}% do maior eletroduto previsto (DN ${circ.eletrodutoInfo.dn}): use dois eletrodutos ou eletrocalha.`);
        }

        // 5. Proteção diferencial-residual (IDR 30 mA — item 5.1.3.2.2)
        circ.requerIdr = true;
        circ.idrTag = ehAreaMolhadaOuPotencia(circ) ? 'IDR 30mA (Obrigatório)' : 'IDR 30mA (Geral)';

        // 6. Verificação final Ib ≤ In ≤ Iz (corrigida)
        circ.ibProjeto = ib;
        circ.ampacidadeOk = (ib <= inDisj && inDisj <= arredondar(iz));
        circ.conforme = circ.ampacidadeOk && quedaOk && circ.eletrodutoInfo.atende;
        circ.alertas = alertas;

        return circ;
    }

    // =========================================================================
    // 4. BANCO DE DADOS DE CONCESSIONÁRIAS / DISTRIBUIDORAS (NBR 5410 ITEM 9.5.2)
    // =========================================================================
    const CONCESSIONARIAS = {
        cpfl: {
            id: 'cpfl',
            grupo: 'CPFL Energia',
            nome: 'CPFL Energia / RGE',
            norma: 'GED 13 / NTD 01',
            ufs: ['SP', 'RS'],
            tensao: '127/220V',
            descricao: 'CPFL Paulista, CPFL Piratininga, CPFL Santa Cruz e RGE Sul. Fornecimento em Baixa Tensão.',
            categorias: [
                { id: 'M1', tipo: 'Monofásico', kvaMax: 8.0, disj: '40 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'M2', tipo: 'Monofásico', kvaMax: 10.0, disj: '50 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'B1', tipo: 'Bifásico', kvaMax: 15.0, disj: '50 A', cabo: '10.0 mm²', tubo: '32 mm (1")' },
                { id: 'B2', tipo: 'Bifásico', kvaMax: 20.0, disj: '63 A', cabo: '16.0 mm²', tubo: '32 mm (1")' },
                { id: 'B3', tipo: 'Bifásico', kvaMax: 25.0, disj: '70 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'C1', tipo: 'Trifásico', kvaMax: 28.0, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'C2', tipo: 'Trifásico', kvaMax: 38.0, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'C3', tipo: 'Trifásico', kvaMax: 48.0, disj: '80 A', cabo: '35.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'C4', tipo: 'Trifásico', kvaMax: 60.0, disj: '100 A', cabo: '50.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'C5', tipo: 'Trifásico', kvaMax: 75.0, disj: '125 A', cabo: '70.0 mm²', tubo: '60 mm (2")' }
            ]
        },
        cemig: {
            id: 'cemig',
            grupo: 'Cemig',
            fatores: 'cemig_nd51',          // fatores conferidos (PERFIS_FATORES)
            nome: 'CEMIG Distribuição',
            norma: 'ND-5.1 / ND-5.2',
            ufs: ['MG'],
            tensao: '127/220V',
            descricao: 'Norma de Distribuição ND-5.1 (Fornecimento a Edificações Individuais) e ND-5.2 (Coletivas) - Minas Gerais.',
            fonteCategorias: 'CEMIG ND-5.1 (revisão mar/2026, vigência 23/03/2026), Tabelas 1, 2, 10 e 13',
            // Tabela 1: monofásico (A1) e bifásico (B1) pela carga instalada; Tabela 2: trifásico (C1 a C6)
            // pela demanda provável. Cabo: ramal de entrada em cobre PVC 70 °C; eletroduto: PVC (diâmetro nominal).
            categorias: [
                { id: 'A1', tipo: 'Monofásico', kwMax: 8, disj: '63 A', cabo: '16.0 mm²', tubo: '32 mm (1")' },
                { id: 'B1', tipo: 'Bifásico', kwMax: 16, disj: '63 A', cabo: '16.0 mm²', tubo: '32 mm (1")' },
                { id: 'C1', tipo: 'Trifásico', kvaMax: 24.0, disj: '63 A', cabo: '16.0 mm²', tubo: '32 mm (1")' },
                { id: 'C2', tipo: 'Trifásico', kvaMax: 30.5, disj: '80 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'C3', tipo: 'Trifásico', kvaMax: 38.1, disj: '100 A', cabo: '35.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'C4', tipo: 'Trifásico', kvaMax: 47.6, disj: '125 A', cabo: '50.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'C5', tipo: 'Trifásico', kvaMax: 57.1, disj: '150 A', cabo: '70.0 mm²', tubo: '60 mm (2")' },
                { id: 'C6', tipo: 'Trifásico', kvaMax: 75.0, disj: '200 A', cabo: '95.0 mm²', tubo: '75 mm (2.1/2")' }
            ]
        },
        enel_sp: {
            id: 'enel_sp',
            grupo: 'Enel',
            nome: 'ENEL Distribuição São Paulo',
            norma: 'NTC 8410 / CNS-OMBR-ENG-21',
            ufs: ['SP'],
            tensao: '115/230V ou 127/220V',
            descricao: 'Regulamentação Técnica para Conexão de Instalações de Consumidores em BT - Região Metropolitana de SP.',
            categorias: [
                { id: 'M1', tipo: 'Monofásico', kvaMax: 10.0, disj: '50 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'B1', tipo: 'Bifásico', kvaMax: 16.0, disj: '50 A', cabo: '10.0 mm²', tubo: '32 mm (1")' },
                { id: 'B2', tipo: 'Bifásico', kvaMax: 22.0, disj: '63 A', cabo: '16.0 mm²', tubo: '32 mm (1")' },
                { id: 'T1', tipo: 'Trifásico', kvaMax: 30.0, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T2', tipo: 'Trifásico', kvaMax: 40.0, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T3', tipo: 'Trifásico', kvaMax: 50.0, disj: '80 A', cabo: '35.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'T4', tipo: 'Trifásico', kvaMax: 65.0, disj: '100 A', cabo: '50.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'T5', tipo: 'Trifásico', kvaMax: 75.0, disj: '125 A', cabo: '70.0 mm²', tubo: '60 mm (2")' }
            ]
        },
        copel: {
            id: 'copel',
            grupo: 'Copel',
            nome: 'COPEL Distribuição',
            norma: 'NTC 901100 / NTC 901110',
            ufs: ['PR'],
            tensao: '127/220V',
            descricao: 'Norma Técnica Copel para Atendimento a Edificações de Baixa Tensão Individuais e Coletivas - Paraná.',
            categorias: [
                { id: 'Cat. 1', tipo: 'Monofásico', kvaMax: 8.0, disj: '40 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'Cat. 2', tipo: 'Bifásico', kvaMax: 16.0, disj: '50 A', cabo: '10.0 mm²', tubo: '32 mm (1")' },
                { id: 'Cat. 3', tipo: 'Bifásico', kvaMax: 22.0, disj: '63 A', cabo: '16.0 mm²', tubo: '32 mm (1")' },
                { id: 'Cat. 4', tipo: 'Trifásico', kvaMax: 30.0, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'Cat. 5', tipo: 'Trifásico', kvaMax: 40.0, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'Cat. 6', tipo: 'Trifásico', kvaMax: 50.0, disj: '80 A', cabo: '35.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'Cat. 7', tipo: 'Trifásico', kvaMax: 65.0, disj: '100 A', cabo: '50.0 mm²', tubo: '50 mm (1.1/2")' }
            ]
        },
        light: {
            id: 'light',
            grupo: 'Light',
            nome: 'LIGHT Serviços de Eletricidade',
            norma: 'Recon-BT (Regulamento de Conexão)',
            ufs: ['RJ'],
            tensao: '127/220V',
            descricao: 'Recon BT - Regulamentação para Fornecimento de Energia Elétrica em Tensão Secundária - Rio de Janeiro.',
            categorias: [
                { id: 'Recon M', tipo: 'Monofásico', kvaMax: 8.0, disj: '40 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'Recon B', tipo: 'Bifásico', kvaMax: 18.0, disj: '50 A', cabo: '10.0 mm²', tubo: '32 mm (1")' },
                { id: 'Recon B2', tipo: 'Bifásico', kvaMax: 24.0, disj: '63 A', cabo: '16.0 mm²', tubo: '32 mm (1")' },
                { id: 'Recon T1', tipo: 'Trifásico', kvaMax: 32.0, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'Recon T2', tipo: 'Trifásico', kvaMax: 42.0, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'Recon T3', tipo: 'Trifásico', kvaMax: 52.0, disj: '80 A', cabo: '35.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'Recon T4', tipo: 'Trifásico', kvaMax: 68.0, disj: '100 A', cabo: '50.0 mm²', tubo: '50 mm (1.1/2")' }
            ]
        },
        neoenergia: {
            id: 'neoenergia',
            grupo: 'Neoenergia',
            fatores: 'neoenergia_disnor030',
            nome: 'NEOENERGIA (Coelba / Pernambuco / Cosern / Elektro / Brasília)',
            norma: 'DIS-NOR-030 / NT-01',
            ufs: ['BA', 'PE', 'RN', 'SP', 'MS', 'DF'],
            tensao: '127/220V ou 220/380V',
            descricao: 'Norma Técnica de Fornecimento em Baixa Tensão do Grupo Neoenergia.',
            // Tabelas oficiais: DIS-NOR-030 rev. 04 (11/07/2023), Anexo I, Tabela 1 e Quadro 1.
            // Monofásico e bifásico pela carga instalada (kW); trifásico pela demanda (kVA), com carga até 75 kW.
            // Cabo: ramal de distribuição do cliente em cobre PVC (T2: XLPE/HEPR; o ramal de entrada é fornecido
            // pela distribuidora nas categorias menores). Eletroduto: mínimo da Tabela 2 (PVC ou aço inox).
            // B1 é a ligação bifásica urbana em 220/127 V.
            fonteCategorias: 'Neoenergia DIS-NOR-030 rev. 04 (11/07/2023), Anexo I – Tabela 1',
            categorias: [
                { id: 'M0', tipo: 'Monofásico', kwMax: 5, disj: '40 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'M1', tipo: 'Monofásico', kwMax: 10, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'B1', tipo: 'Bifásico', kwMax: 18, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T0', tipo: 'Trifásico', kwMax: 75, kvaMax: 18, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T1', tipo: 'Trifásico', kwMax: 75, kvaMax: 25, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T2', tipo: 'Trifásico', kwMax: 75, kvaMax: 38, disj: '100 A', cabo: '50.0 mm²', tubo: '60 mm (2")' },
                { id: 'T3', tipo: 'Trifásico', kwMax: 75, kvaMax: 47.6, disj: '125 A', cabo: '95.0 mm²', tubo: '75 mm (2.1/2")' },
                { id: 'T4', tipo: 'Trifásico', kwMax: 75, kvaMax: 75, disj: '200 A', cabo: '240.0 mm²', tubo: '110 mm (4")' }
            ],
            // Rede 380/220 V (Coelba, Celpe e Cosern): sem bifásico urbano — de M2/M3 passa a trifásico
            categorias220380: [
                { id: 'M2', tipo: 'Monofásico', kwMax: 8, disj: '40 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'M3', tipo: 'Monofásico', kwMax: 15, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T5', tipo: 'Trifásico', kwMax: 75, kvaMax: 32, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T6', tipo: 'Trifásico', kwMax: 75, kvaMax: 42, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T7', tipo: 'Trifásico', kwMax: 75, kvaMax: 52.7, disj: '80 A', cabo: '35.0 mm²', tubo: '60 mm (2")' },
                { id: 'T8', tipo: 'Trifásico', kwMax: 75, kvaMax: 75, disj: '125 A', cabo: '95.0 mm²', tubo: '75 mm (2.1/2")' }
            ]
        },
        equatorial: {
            id: 'equatorial',
            grupo: 'Equatorial',
            nome: 'EQUATORIAL Energia',
            norma: 'NT.001 / NT-BT',
            ufs: ['MA', 'PA', 'PI', 'AL', 'AP', 'GO', 'RS'],
            tensao: '127/220V ou 220/380V',
            descricao: 'Equatorial Maranhão, Pará, Piauí, Alagoas, Amapá (CEA), Goiás e CEEE Equatorial (RS).',
            categorias: [
                { id: 'M', tipo: 'Monofásico', kvaMax: 8.0, disj: '40 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'B', tipo: 'Bifásico', kvaMax: 18.0, disj: '50 A', cabo: '10.0 mm²', tubo: '32 mm (1")' },
                { id: 'T1', tipo: 'Trifásico', kvaMax: 30.0, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T2', tipo: 'Trifásico', kvaMax: 40.0, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T3', tipo: 'Trifásico', kvaMax: 50.0, disj: '80 A', cabo: '35.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'T4', tipo: 'Trifásico', kvaMax: 65.0, disj: '100 A', cabo: '50.0 mm²', tubo: '50 mm (1.1/2")' }
            ]
        },
        energisa: {
            id: 'energisa',
            grupo: 'Energisa',
            nome: 'ENERGISA',
            norma: 'NDU-001',
            ufs: ['MT', 'MS', 'PB', 'SE', 'TO', 'RO', 'AC', 'MG', 'RJ', 'SP', 'PR'],
            tensao: '127/220V ou 220/380V',
            descricao: 'Norma de Distribuição Unificada NDU-001 - Grupo Energisa.',
            categorias: [
                { id: 'M', tipo: 'Monofásico', kvaMax: 8.0, disj: '40 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'B', tipo: 'Bifásico', kvaMax: 18.0, disj: '50 A', cabo: '10.0 mm²', tubo: '32 mm (1")' },
                { id: 'T1', tipo: 'Trifásico', kvaMax: 30.0, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T2', tipo: 'Trifásico', kvaMax: 40.0, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T3', tipo: 'Trifásico', kvaMax: 50.0, disj: '80 A', cabo: '35.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'T4', tipo: 'Trifásico', kvaMax: 65.0, disj: '100 A', cabo: '50.0 mm²', tubo: '50 mm (1.1/2")' }
            ]
        },
        celesc: {
            id: 'celesc',
            grupo: 'Celesc',
            nome: 'CELESC Distribuição',
            norma: 'N-120.0001',
            ufs: ['SC'],
            tensao: '220/380V',
            redeCategorias: '220/380',      // categorias abaixo cadastradas para a rede 220/380 V
            descricao: 'Norma Técnica Celesc de Fornecimento em Tensão Secundária - Santa Catarina.',
            categorias: [
                { id: 'M', tipo: 'Monofásico', kvaMax: 10.0, disj: '40 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'B', tipo: 'Bifásico', kvaMax: 20.0, disj: '50 A', cabo: '10.0 mm²', tubo: '32 mm (1")' },
                { id: 'T1', tipo: 'Trifásico', kvaMax: 32.0, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T2', tipo: 'Trifásico', kvaMax: 42.0, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T3', tipo: 'Trifásico', kvaMax: 54.0, disj: '80 A', cabo: '35.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'T4', tipo: 'Trifásico', kvaMax: 70.0, disj: '100 A', cabo: '50.0 mm²', tubo: '50 mm (1.1/2")' }
            ]
        },
        edp: {
            id: 'edp',
            grupo: 'EDP',
            nome: 'EDP São Paulo / Espírito Santo',
            norma: 'NTU-01 (Fornecimento BT)',
            ufs: ['SP', 'ES'],
            tensao: '127/220V',
            descricao: 'Norma Técnica Unificada EDP - Vale do Paraíba, Alto Tietê e Espírito Santo.',
            categorias: [
                { id: 'M', tipo: 'Monofásico', kvaMax: 8.0, disj: '40 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'B', tipo: 'Bifásico', kvaMax: 18.0, disj: '50 A', cabo: '10.0 mm²', tubo: '32 mm (1")' },
                { id: 'T1', tipo: 'Trifásico', kvaMax: 30.0, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T2', tipo: 'Trifásico', kvaMax: 40.0, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T3', tipo: 'Trifásico', kvaMax: 50.0, disj: '80 A', cabo: '35.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'T4', tipo: 'Trifásico', kvaMax: 65.0, disj: '100 A', cabo: '50.0 mm²', tubo: '50 mm (1.1/2")' }
            ]
        },
        enel_rj: {
            id: 'enel_rj',
            grupo: 'Enel',
            nome: 'ENEL Distribuição Rio',
            norma: 'CNC-OMBR-MAT-18-0165-EDRJ',
            ufs: ['RJ'],
            tensao: '127/220V',
            descricao: 'Fornecimento de energia elétrica em tensão secundária - Enel Rio (RJ, exceto a área da Light).'
        },
        enel_ce: {
            id: 'enel_ce',
            grupo: 'Enel',
            nome: 'ENEL Distribuição Ceará',
            norma: 'CNC-OMBR-MAT-18-0124-EDCE',
            ufs: ['CE'],
            tensao: '220/380V',
            descricao: 'Fornecimento de energia elétrica em tensão secundária de distribuição - Enel Ceará.'
        },
        amazonas_energia: {
            id: 'amazonas_energia',
            grupo: null,
            nome: 'AMAZONAS ENERGIA',
            norma: 'Norma de fornecimento em baixa tensão',
            ufs: ['AM'],
            tensao: '127/220V',
            descricao: 'Distribuidora do Amazonas.'
        },
        roraima_energia: {
            id: 'roraima_energia',
            grupo: null,
            nome: 'RORAIMA ENERGIA',
            norma: 'Norma de fornecimento em baixa tensão',
            ufs: ['RR'],
            tensao: '127/220V',
            descricao: 'Distribuidora de Roraima.'
        },
        prodist_nacional: {
            id: 'prodist_nacional',
            grupo: null,
            fatores: 'nacional',
            nome: 'PADRÃO NACIONAL (PRODIST ANEEL / CODI / ABNT)',
            norma: 'PRODIST Módulo 3 / NBR 5410',
            ufs: ['outros'],
            tensao: '127/220V ou 220/380V',
            descricao: 'Método Oficial de Referência Nacional Consolidado ANEEL / CODI para demais regiões.',
            categorias: [
                { id: 'M', tipo: 'Monofásico', kvaMax: 8.0, disj: '40 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'B', tipo: 'Bifásico', kvaMax: 18.0, disj: '50 A', cabo: '10.0 mm²', tubo: '32 mm (1")' },
                { id: 'T1', tipo: 'Trifásico', kvaMax: 30.0, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T2', tipo: 'Trifásico', kvaMax: 40.0, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T3', tipo: 'Trifásico', kvaMax: 50.0, disj: '80 A', cabo: '35.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'T4', tipo: 'Trifásico', kvaMax: 65.0, disj: '100 A', cabo: '50.0 mm²', tubo: '50 mm (1.1/2")' }
            ]
        }
    };

    const FASES_DO_TIPO = Object.freeze({ 'Monofásico': 1, 'Bifásico': 2, 'Trifásico': 3 });
    /** kVA que o disjuntor geral deixa passar: fases × tensão fase-neutro × In. */
    const kvaDoDisjuntor = (cat, vfn) => Math.floor((FASES_DO_TIPO[cat.tipo] || 1) * vfn * (parseFloat(cat.disj) || 0) / 100) / 10;
    // Limite da baixa tensão (REN ANEEL 1000/2021): acima de 75 kW o atendimento é em média tensão
    const LIMITE_BT_KVA = 75;

    // Tabelas de referência (sem norma conferida): o limite de kVA não passa do que o disjuntor geral
    // conduz, o cabo suporta o disjuntor e a lista vai até o limite da baixa tensão.
    Object.values(CONCESSIONARIAS).forEach(conc => {
        if (!conc.categorias || conc.fonteCategorias) return;
        const vfn = conc.redeCategorias === '220/380' ? 220 : 127;
        const tri = conc.categorias.filter(c => c.tipo === 'Trifásico');
        const maiorIn = Math.max(...tri.map(c => parseFloat(c.disj) || 0));
        [[125, 50, '50 mm (1.1/2")'], [150, 70, '60 mm (2")'], [200, 95, '75 mm (2.1/2")']].forEach(([corrente, secao, tubo]) => {
            const ultima = conc.categorias[conc.categorias.length - 1];
            if (corrente <= maiorIn || kvaDoDisjuntor(ultima, vfn) >= LIMITE_BT_KVA) return;
            conc.categorias.push({ id: `Ref. ${corrente} A`, tipo: 'Trifásico', kvaMax: LIMITE_BT_KVA, disj: `${corrente} A`, cabo: `${secao}.0 mm²`, tubo });
        });
        conc.categorias.forEach(c => {
            c.kvaMax = Math.min(c.kvaMax, kvaDoDisjuntor(c, vfn), LIMITE_BT_KVA);
            const carregados = c.tipo === 'Monofásico' ? 2 : 3;
            const secao = SECOES_PADRONIZADAS.find(s => s >= parseFloat(c.cabo) && izTabela(s, carregados, 'pvc') >= parseFloat(c.disj));
            if (secao) c.cabo = `${secao.toFixed(1)} mm²`;
        });
    });

    // =========================================================================
    // 4a. FATORES DE DEMANDA: ORIGEM, PERFIS, GRUPOS ECONÔMICOS E REGIÕES
    // =========================================================================
    // Cada fator tem uma origem, sempre nesta prioridade: norma > conhecido > referência.
    //  - norma: conferido no PDF oficial (norma, revisão, tabela, página e data da conferência);
    //  - conhecido: publicado pela distribuidora ou de uso consolidado, ainda não conferido no PDF;
    //  - referência: sem dado da distribuidora — vem do grupo econômico ou, na falta, da região.
    // NUNCA marque "norma" sem ter conferido o valor no PDF; ao conferir, acrescente o teste que trava
    // os valores (testes/fatores-demanda.test.js).
    const ORIGENS_FATOR = Object.freeze({
        norma: Object.freeze({ id: 'norma', prioridade: 3, rotulo: 'Norma conferida', explicacao: 'conferido no PDF oficial da norma da distribuidora' }),
        conhecido: Object.freeze({ id: 'conhecido', prioridade: 2, rotulo: 'Valor conhecido', explicacao: 'publicado pela distribuidora ou de uso consolidado, ainda não conferido no PDF' }),
        referencia: Object.freeze({ id: 'referencia', prioridade: 1, rotulo: 'Valor de referência', explicacao: 'sem dado da distribuidora — confira com a norma da concessionária' })
    });

    const REGIAO_DA_UF = Object.freeze({
        AC: 'Norte', AM: 'Norte', AP: 'Norte', PA: 'Norte', RO: 'Norte', RR: 'Norte', TO: 'Norte',
        AL: 'Nordeste', BA: 'Nordeste', CE: 'Nordeste', MA: 'Nordeste', PB: 'Nordeste', PE: 'Nordeste', PI: 'Nordeste', RN: 'Nordeste', SE: 'Nordeste',
        DF: 'Centro-Oeste', GO: 'Centro-Oeste', MS: 'Centro-Oeste', MT: 'Centro-Oeste',
        ES: 'Sudeste', MG: 'Sudeste', RJ: 'Sudeste', SP: 'Sudeste',
        PR: 'Sul', RS: 'Sul', SC: 'Sul'
    });
    const REGIOES = Object.freeze(['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul']);
    const UFS = Object.freeze(Object.keys(REGIAO_DA_UF).sort());

    /** Distribuidora sugerida para cada UF (a primeira da lista), na ordem de maior área atendida; o usuário confirma. */
    const DISTRIBUIDORAS_DA_UF = Object.freeze({
        AC: ['energisa'], AL: ['equatorial'], AM: ['amazonas_energia'], AP: ['equatorial'], BA: ['neoenergia'], CE: ['enel_ce'],
        DF: ['neoenergia'], ES: ['edp'], GO: ['equatorial'], MA: ['equatorial'], MG: ['cemig', 'energisa'], MS: ['energisa', 'neoenergia'],
        MT: ['energisa'], PA: ['equatorial'], PB: ['energisa'], PE: ['neoenergia'], PI: ['equatorial'], PR: ['copel', 'energisa'],
        RJ: ['light', 'enel_rj', 'energisa'], RN: ['neoenergia'], RO: ['energisa'], RR: ['roraima_energia'], RS: ['cpfl', 'equatorial'],
        SC: ['celesc'], SE: ['energisa'], SP: ['cpfl', 'enel_sp', 'neoenergia', 'edp', 'energisa'], TO: ['energisa']
    });

    // faixas por quantidade de aparelhos a partir de uma lista (1, 2, 3...; o último vale "acima de")
    const porQuantidade = lista => lista.map((fd, i) => ({ ate: i === lista.length - 1 ? 9999 : i + 1, fd }));
    const umAUm = lista => lista.map((fd, i) => ({ ate: i + 1, fd }));     // 1, 2, 3... (continua com outras faixas)
    const faixasIlum = lista => lista.map((fd, i) => ({ de: i, ate: i === lista.length - 1 ? 999 : i + 1, fd }));

    // CEMIG ND-5.1, Tabela 13 (1 a 25 aparelhos e faixas acima)
    const CEMIG_TABELA_13 = Object.freeze(umAUm([1.00, 0.92, 0.84, 0.76, 0.70, 0.65, 0.60, 0.57, 0.54, 0.52, 0.49, 0.48, 0.46, 0.45, 0.44,
        0.43, 0.42, 0.41, 0.40, 0.40, 0.39, 0.39, 0.39, 0.38, 0.38]).concat([
        { ate: 30, fd: 0.37 }, { ate: 40, fd: 0.36 }, { ate: 50, fd: 0.35 }, { ate: 60, fd: 0.34 }, { ate: 9999, fd: 0.33 }]));
    // CEMIG ND-5.1, Tabelas 14 (motores monofásicos) e 15 (trifásicos): [CV, kW absorvidos, demanda kVA com
    // 1 motor (I), 2 motores (II), 3 a 5 (III), mais de 5 (IV)]; null = a tabela só traz a coluna I
    const CEMIG_TABELA_14 = Object.freeze([
        [0.25, 0.39, 0.62, 0.50, 0.43, 0.37], [0.33, 0.52, 0.73, 0.58, 0.51, 0.44], [0.5, 0.66, 0.92, 0.74, 0.64, 0.55],
        [0.75, 0.89, 1.24, 0.99, 0.87, 0.74], [1, 1.10, 1.49, 1.19, 1.04, 0.89], [1.5, 1.58, 1.93, 1.54, 1.35, 1.16],
        [2, 2.07, 2.44, 1.95, 1.71, 1.46], [3, 3.07, 3.20, 2.56, 2.24, 1.92], [4, 3.98, 4.15, 3.32, 2.91, 2.49],
        [5, 4.91, 5.22, 4.18, 3.65, 3.13], [7.5, 7.46, 7.94, 6.35, 5.56, 4.76], [10, 9.44, 10.04, 8.03, 7.03, 6.02],
        [12.5, 12.10, 13.01, 10.41, 9.11, 7.81]]);
    const CEMIG_TABELA_15 = Object.freeze([
        [0.17, 0.25, 0.37, 0.30, 0.26, 0.22], [0.25, 0.33, 0.48, 0.38, 0.34, 0.29], [0.33, 0.41, 0.56, 0.45, 0.39, 0.34],
        [0.5, 0.57, 0.72, 0.58, 0.50, 0.43], [0.75, 0.82, 1.08, 0.86, 0.76, 0.65], [1, 1.13, 1.38, 1.10, 0.97, 0.83],
        [1.5, 1.58, 2.03, 1.62, 1.42, 1.22], [2, 1.94, 2.40, 1.92, 1.68, 1.44], [3, 2.91, 3.64, 2.91, 2.55, 2.18],
        [4, 3.82, 4.96, 3.97, 3.47, 2.98], [5, 4.78, 5.62, 4.50, 3.93, 3.37], [6, 5.45, 6.49, 5.19, 4.54, 3.89],
        [7.5, 6.90, 8.12, 6.50, 5.68, 4.87], [10, 9.68, 10.76, 8.61, 7.53, 6.46], [12.5, 11.79, 13.25, 10.60, 9.28, 7.95],
        [15, 13.63, 14.98, 11.98, 10.49, 8.99], [20, 18.40, 20.67, 16.54, 14.47, 12.40], [25, 22.44, 24.66, 19.73, 17.26, 14.80],
        [30, 26.93, 29.59, 23.67, 20.71, 17.76], [50, 44.34, 49.27, null, null, null], [60, 51.35, 57.70, null, null, null],
        [75, 62.73, 70.48, null, null, null]]);

    const VE_NBR17019 = Object.freeze({ id: 've', nome: 'Recarga de veículos elétricos', classes: ['ve'], parcela: 'e', regra: { tipo: 'fixo', fd: FD_RECARGA_VEICULAR },
        origem: 'referencia', tabela: 'NBR 17019 / IEC 60364-7-722 (cada ponto a plena carga)', semNormaDistribuidora: true });

    /**
     * Perfis de fatores de demanda. `ilumTug.modo`: 'total' = um só fator sobre toda a carga, pela faixa em
     * que ela cai (CEMIG e Neoenergia); 'faixas' = fatores acumulados faixa a faixa. Grupos de aparelhos:
     * `classes` (classeAparelhoDemanda), `parcela` do memorial (b aparelhos, c ar-condicionado, d motores e
     * demais, e recarga de VE) e `regra`: quantidade (faixas por nº de aparelhos), fixo, maior (maior
     * aparelho × demais) ou motoresCemig (Tabelas 14 e 15 da ND-5.1).
     */
    const PERFIS_FATORES = Object.freeze({
        nacional: {
            id: 'nacional', nome: 'Referência nacional do app (tabela genérica)', origem: 'referencia',
            fonte: { norma: 'Tabela genérica de referência do PRO-ELÉTRICA' },
            ilumTug: { modo: 'faixas', faixas: faixasIlum([0.86, 0.75, 0.65, 0.55, 0.50, 0.45, 0.40, 0.35, 0.31, 0.27, 0.24]), tabela: 'faixas acumuladas' },
            grupos: [
                { id: 'aquecimento', nome: 'Aquecimento (chuveiros, torneiras, aquecedores, fornos e fogões)', classes: ['chuveiro', 'torneira', 'aquecedorPassagem', 'aquecedorAcumulacao', 'forno', 'fogao'], parcela: 'b',
                    regra: { tipo: 'quantidade', faixas: porQuantidade([1.00, 0.75, 0.70, 0.65, 0.60, 0.55, 0.50, 0.45, 0.40, 0.38]) }, tabela: 'por nº de aparelhos' },
                { id: 'arCond', nome: 'Condicionadores de ar', classes: ['arCond'], parcela: 'c', regra: { tipo: 'quantidade', faixas: porQuantidade([1.00, 1.00, 0.86, 0.80, 0.75, 0.70, 0.65, 0.60]) }, tabela: 'por nº de aparelhos' },
                VE_NBR17019,
                { id: 'outros', nome: 'Demais aparelhos e motores', classes: ['outros', 'motor', 'bomba', 'hidromassagem', 'lavaRoupa', 'secadora', 'lavaLouca', 'microondas', 'ferro', 'cafeteira'], parcela: 'd',
                    regra: { tipo: 'fixo', fd: FD_OUTRAS_CARGAS }, tabela: 'fator fixo' }
            ]
        },
        cemig_nd51: {
            id: 'cemig_nd51', nome: 'CEMIG ND-5.1', origem: 'norma',
            fonte: { norma: 'CEMIG ND-5.1', revisao: 'revisão mar/2026, vigência 23/03/2026', conferidoEm: '2026-11-29', arquivo: 'ND-5.1 (PDF oficial, 205 páginas)' },
            // Tabela 10 (unidades residenciais): um só fator, o da faixa em que cai a carga total
            ilumTug: { modo: 'total', faixas: faixasIlum([0.86, 0.81, 0.76, 0.72, 0.68, 0.64, 0.60, 0.57, 0.54, 0.52, 0.45]), tabela: 'Tabela 10', pagina: 73 },
            // item 8.2.3: a Tabela 13 vale separadamente para cada grupo de aparelhos (b1 a b5) e para o ar (c);
            // motores pelas Tabelas 14 e 15 (demanda individual)
            grupos: [
                { id: 'b1', nome: 'Chuveiros, torneiras e cafeteiras (b1)', classes: ['chuveiro', 'torneira', 'cafeteira'], parcela: 'b', regra: { tipo: 'quantidade', faixas: CEMIG_TABELA_13 }, tabela: 'Tabela 13 (item 8.2.3, b1)', pagina: 76 },
                { id: 'b2', nome: 'Aquecedores de água de acumulação e de passagem (b2)', classes: ['aquecedorPassagem', 'aquecedorAcumulacao'], parcela: 'b', regra: { tipo: 'quantidade', faixas: CEMIG_TABELA_13 }, tabela: 'Tabela 13 (item 8.2.3, b2)', pagina: 76 },
                { id: 'b3', nome: 'Fornos, fogões e aparelhos tipo grill (b3)', classes: ['forno', 'fogao'], parcela: 'b', regra: { tipo: 'quantidade', faixas: CEMIG_TABELA_13 }, tabela: 'Tabela 13 (item 8.2.3, b3)', pagina: 76 },
                { id: 'b4', nome: 'Máquinas de lavar e secar, lava-louças e ferro (b4)', classes: ['lavaRoupa', 'secadora', 'lavaLouca', 'ferro'], parcela: 'b', regra: { tipo: 'quantidade', faixas: CEMIG_TABELA_13 }, tabela: 'Tabela 13 (item 8.2.3, b4)', pagina: 76 },
                { id: 'b5', nome: 'Demais aparelhos (b5)', classes: ['outros', 'microondas'], parcela: 'd', regra: { tipo: 'quantidade', faixas: CEMIG_TABELA_13 }, tabela: 'Tabela 13 (item 8.2.3, b5)', pagina: 76 },
                { id: 'c', nome: 'Condicionadores de ar (c)', classes: ['arCond'], parcela: 'c', regra: { tipo: 'quantidade', faixas: CEMIG_TABELA_13 }, tabela: 'Tabela 13 (item 8.2.3, c)', pagina: 76 },
                { id: 'd', nome: 'Motores, bombas e hidromassagem (d)', classes: ['motor', 'bomba', 'hidromassagem'], parcela: 'd', regra: { tipo: 'motoresCemig' }, tabela: 'Tabelas 14 e 15', pagina: 77 },
                VE_NBR17019
            ]
        },
        neoenergia_disnor030: {
            id: 'neoenergia_disnor030', nome: 'Neoenergia DIS-NOR-030', origem: 'norma',
            fonte: { norma: 'Neoenergia DIS-NOR-030', revisao: 'rev. 04, aprovada em 11/07/2023', conferidoEm: '2026-11-29', arquivo: 'DIS-NOR-030 rev. 04 (PDF oficial, 134 páginas)' },
            // Tabela 6 com um só fator sobre toda a carga (exemplo do item 6.28: 4,2 kW × 0,52)
            ilumTug: { modo: 'total', faixas: faixasIlum([0.86, 0.75, 0.66, 0.59, 0.52, 0.45, 0.40, 0.35, 0.31, 0.27, 0.24]), tabela: 'Tabela 6', pagina: 58 },
            grupos: [
                { id: 'b', nome: 'Chuveiros, torneiras, aquecedores de passagem e ferros (b)', classes: ['chuveiro', 'torneira', 'aquecedorPassagem', 'ferro'], parcela: 'b',
                    regra: { tipo: 'quantidade', faixas: porQuantidade([1.00, 1.00, 0.84, 0.76, 0.70, 0.65, 0.60, 0.57, 0.54, 0.52, 0.49, 0.48, 0.46, 0.45, 0.44, 0.43, 0.42, 0.41, 0.40, 0.40, 0.39, 0.39, 0.39, 0.38, 0.38, 0.38]) }, tabela: 'Tabela 7', pagina: 59 },
                { id: 'c', nome: 'Aquecedor central ou de acumulação (boiler) (c)', classes: ['aquecedorAcumulacao'], parcela: 'b', regra: { tipo: 'quantidade', faixas: porQuantidade([1.00, 0.72, 0.62]) }, tabela: 'Tabela 8', pagina: 59 },
                { id: 'd', nome: 'Secadora, forno elétrico, lava-louças e micro-ondas (d)', classes: ['forno', 'secadora', 'lavaLouca', 'microondas'], parcela: 'b',
                    regra: { tipo: 'quantidade', faixas: [{ ate: 1, fd: 1.00 }, { ate: 4, fd: 0.70 }, { ate: 6, fd: 0.60 }, { ate: 9999, fd: 0.50 }] }, tabela: 'Tabela 9', pagina: 59 },
                { id: 'e', nome: 'Fogões elétricos e cooktops (e)', classes: ['fogao'], parcela: 'b',
                    regra: { tipo: 'quantidade', faixas: umAUm([1.00, 0.60, 0.48, 0.40, 0.37, 0.35, 0.33, 0.32, 0.31]).concat([{ ate: 11, fd: 0.30 }, { ate: 15, fd: 0.28 }, { ate: 9999, fd: 0.26 }]) }, tabela: 'Tabela 10', pagina: 60 },
                // item 6.27.6: uso residencial com fator 1,00 (a Tabela 12 vale para uso comercial)
                { id: 'f', nome: 'Condicionadores de ar (f)', classes: ['arCond'], parcela: 'c', regra: { tipo: 'fixo', fd: 1.00 }, tabela: 'item 6.27.6 (uso residencial)', pagina: 43 },
                { id: 'g', nome: 'Motores (g)', classes: ['motor'], parcela: 'd', regra: { tipo: 'maior', maior: 1.00, demais: 0.50 }, tabela: 'Tabela 14', pagina: 61 },
                { id: 'i', nome: 'Bombas e hidromassagem (i)', classes: ['bomba', 'hidromassagem'], parcela: 'd', regra: { tipo: 'quantidade', faixas: porQuantidade([1.00, 0.56, 0.47, 0.39]) }, tabela: 'Tabela 16', pagina: 61 },
                { id: 'j', nome: 'Recarga individual de veículos elétricos (j)', classes: ['ve'], parcela: 'e',
                    regra: { tipo: 'quantidade', faixas: [{ ate: 10, fd: 1.00 }, { ate: 20, fd: 0.90 }, { ate: 30, fd: 0.82 }, { ate: 40, fd: 0.80 }, { ate: 50, fd: 0.77 }, { ate: 9999, fd: 0.75 }] }, tabela: 'Tabela 13', pagina: 61 },
                // a DIS-NOR-030 não traz fator para estes aparelhos: critério do app (referência)
                { id: 'outros', nome: 'Demais aparelhos (sem fator na DIS-NOR-030)', classes: ['outros', 'lavaRoupa', 'cafeteira'], parcela: 'd', regra: { tipo: 'fixo', fd: FD_OUTRAS_CARGAS },
                    origem: 'referencia', tabela: 'fator do app (a norma não traz fator para estes aparelhos)', semNormaDistribuidora: true }
            ]
        }
    });

    /** Grupo econômico: perfil de fatores que vale de referência para as distribuidoras do grupo sem norma própria. */
    const GRUPOS_ECONOMICOS = Object.freeze({
        'Neoenergia': { perfil: 'neoenergia_disnor030' },       // DIS-NOR-030 é a norma unificada do grupo
        'Cemig': { perfil: 'cemig_nd51' },
        'Equatorial': { perfil: null }, 'Energisa': { perfil: null }, 'Enel': { perfil: null }, 'CPFL Energia': { perfil: null },
        'EDP': { perfil: null }, 'Light': { perfil: null }, 'Copel': { perfil: null }, 'Celesc': { perfil: null }
    });

    /**
     * Referência regional (quando nem a distribuidora nem o grupo têm fatores): a norma conferida de maior
     * alcance na região — Sudeste: CEMIG ND-5.1; Nordeste e Centro-Oeste: Neoenergia DIS-NOR-030 (Coelba,
     * Pernambuco e Cosern; Brasília e Elektro MS). Norte e Sul ainda não têm norma conferida: tabela nacional.
     */
    const REFERENCIA_REGIONAL = Object.freeze({ 'Norte': 'nacional', 'Nordeste': 'neoenergia_disnor030', 'Centro-Oeste': 'neoenergia_disnor030', 'Sudeste': 'cemig_nd51', 'Sul': 'nacional' });

    /** Classe do aparelho (TUE) para os grupos de demanda, pelo nome. */
    function classeAparelhoDemanda(nome) {
        const n = String(nome || '').toLowerCase();
        if (ehRecargaVeicular(n)) return 've';
        if (/secadora/.test(n)) return 'secadora';
        if (/lava-?lou[cç]|lavar lou[cç]/.test(n)) return 'lavaLouca';
        if (/lavadora|lava e seca|m[aá]quina de lavar|tanquinho/.test(n)) return 'lavaRoupa';
        if (ehArCondicionado(n)) return 'arCond';
        if (/hidromassagem|banheira|ofur[oô]/.test(n)) return 'hidromassagem';
        if (/bomba|pressurizador|recalque/.test(n)) return 'bomba';
        if (/chuveiro|ducha/.test(n)) return 'chuveiro';
        if (/torneira/.test(n)) return 'torneira';
        if (/boiler|acumula/.test(n)) return 'aquecedorAcumulacao';
        if (/aquecedor/.test(n)) return 'aquecedorPassagem';
        if (/micro-?ondas/.test(n)) return 'microondas';
        if (/cooktop|fog[aã]o/.test(n)) return 'fogao';
        if (/forno|grill|air ?fryer/.test(n)) return 'forno';
        if (/ferro (el[eé]trico|de passar)|^ferro\b/.test(n)) return 'ferro';
        if (/cafeteira/.test(n)) return 'cafeteira';
        if (/motor|port[aã]o|triturador|compressor/.test(n)) return 'motor';
        return 'outros';
    }

    function fdPorQuantidade(faixas, qtd) {
        for (const f of faixas) if (qtd <= f.ate) return f.fd;
        return faixas[faixas.length - 1].fd;
    }

    /** Demanda individual (kVA) de um motor pelas Tabelas 14/15 da ND-5.1, pela potência absorvida e pelo nº de motores. */
    function demandaMotorCemig(potKW, trifasico, totalMotores) {
        const tabela = trifasico ? CEMIG_TABELA_15 : CEMIG_TABELA_14;
        const coluna = totalMotores <= 1 ? 2 : (totalMotores === 2 ? 3 : (totalMotores <= 5 ? 4 : 5));
        const linha = tabela.find(l => potKW <= l[1] + 1e-9);
        if (linha) return linha[coluna] === null ? linha[2] : linha[coluna];
        const ultima = tabela[tabela.length - 1];       // acima da tabela: proporcional à maior linha
        return (ultima[coluna] === null ? ultima[2] : ultima[coluna]) * potKW / ultima[1];
    }

    function regiaoDe(conc, uf) {
        const ufOk = uf && REGIAO_DA_UF[uf] && (!conc || !conc.ufs || conc.ufs.includes(uf) || conc.ufs.includes('outros')) ? uf : null;
        const daConc = conc && conc.ufs ? conc.ufs.find(u => REGIAO_DA_UF[u]) : null;
        const escolhida = ufOk || daConc || (uf && REGIAO_DA_UF[uf] ? uf : null);
        return { uf: escolhida, regiao: escolhida ? REGIAO_DA_UF[escolhida] : null };
    }

    /**
     * Fatores de demanda que valem para a distribuidora (e UF do projeto): os próprios (norma ou conhecido),
     * senão a referência do grupo econômico, senão a referência regional. Devolve o perfil, por onde veio
     * (`via`: distribuidora | grupo | regiao | nacional) e o texto de fonte de cada fator.
     */
    function resolverFatores(concOuId, uf) {
        const conc = typeof concOuId === 'string' ? CONCESSIONARIAS[concOuId] : concOuId;
        const { regiao, uf: ufUsada } = regiaoDe(conc, uf);
        let via = 'nacional', perfilId = 'nacional';
        if (conc && conc.fatores && PERFIS_FATORES[conc.fatores]) { via = 'distribuidora'; perfilId = conc.fatores; }
        else if (conc && conc.grupo && GRUPOS_ECONOMICOS[conc.grupo] && GRUPOS_ECONOMICOS[conc.grupo].perfil) { via = 'grupo'; perfilId = GRUPOS_ECONOMICOS[conc.grupo].perfil; }
        else if (regiao && REFERENCIA_REGIONAL[regiao]) { via = 'regiao'; perfilId = REFERENCIA_REGIONAL[regiao]; }
        const perfil = PERFIS_FATORES[perfilId];
        const proprio = via === 'distribuidora';
        const viaTexto = via === 'grupo' ? `do grupo ${conc.grupo}` : (via === 'regiao' ? `regional (${regiao})` : (via === 'nacional' ? 'nacional' : ''));
        const CONFIRA = 'confira com a norma da concessionária';
        const descrever = item => {
            const origem = proprio ? (item.origem || perfil.origem) : 'referencia';
            const local = [item.tabela, item.pagina ? `pág. ${item.pagina}` : null].filter(Boolean).join(', ');
            const daNorma = perfil.fonte && perfil.fonte.revisao ? `${perfil.fonte.norma} (${perfil.fonte.revisao})` : perfil.fonte.norma;
            let fonte;
            if (origem === 'norma') fonte = `${daNorma}, ${local} — conferida em ${String(perfil.fonte.conferidoEm).split('-').reverse().join('/')}`;
            else if (origem === 'conhecido') fonte = `${daNorma}, ${local} — valor conhecido, ainda não conferido no PDF; ${CONFIRA}`;
            else if (item.semNormaDistribuidora) fonte = `Valor de referência: ${item.tabela} — ${CONFIRA}`;
            else if (perfil.id === 'nacional') fonte = `Valor de referência ${viaTexto ? viaTexto + ' ' : ''}(tabela genérica do app) — ${CONFIRA}`;
            else fonte = `Valor de referência ${viaTexto}, da ${perfil.fonte.norma}, ${item.tabela} — ${CONFIRA}`;
            return { origem, fonte, curta: origem === 'norma' ? `${perfil.fonte.norma.replace(/^(CEMIG|Neoenergia) /, '')}, ${item.tabela}` : `valor de referência — ${CONFIRA}` };
        };
        return { perfil, via, viaTexto, regiao, uf: ufUsada, grupo: conc ? conc.grupo : null, descrever };
    }

    /** Distribuidoras organizadas por região e UF (para listas e para a sugestão no Novo Projeto). */
    function distribuidorasDaUf(uf) {
        return (DISTRIBUIDORAS_DA_UF[uf] || []).filter(id => CONCESSIONARIAS[id]);
    }
    function distribuidoraSugerida(uf) {
        return distribuidorasDaUf(uf)[0] || 'prodist_nacional';
    }
    function distribuidorasPorRegiao() {
        return REGIOES.map(regiao => ({
            regiao,
            ufs: UFS.filter(u => REGIAO_DA_UF[u] === regiao),
            distribuidoras: Object.values(CONCESSIONARIAS).filter(c => c.ufs.some(u => REGIAO_DA_UF[u] === regiao)).map(c => c.id)
        }));
    }

    /** Situação de todos os fatores da distribuidora (origem de cada um), para o modal, o "Sobre" e as pendências. */
    function situacaoFatores(concOuId, uf) {
        const r = resolverFatores(concOuId, uf);
        const itens = [Object.assign({ id: 'ilumTug', nome: 'Iluminação e tomadas' }, r.descrever(r.perfil.ilumTug))]
            .concat(r.perfil.grupos.map(g => Object.assign({ id: g.id, nome: g.nome }, r.descrever(g))));
        const contagem = { norma: 0, conhecido: 0, referencia: 0 };
        itens.forEach(i => { contagem[i.origem]++; });
        const origemGeral = contagem.norma > 0 && contagem.referencia === 0 && contagem.conhecido === 0 ? 'norma'
            : (r.via === 'distribuidora' && r.perfil.origem === 'norma' ? 'norma' : (r.via === 'distribuidora' && r.perfil.origem === 'conhecido' ? 'conhecido' : 'referencia'));
        return { via: r.via, viaTexto: r.viaTexto, perfil: r.perfil.id, perfilNome: r.perfil.nome, regiao: r.regiao, grupo: r.grupo, origemGeral, itens, contagem };
    }

    /** Categorias de atendimento: as da distribuidora; sem tabela própria, as do grupo e, na falta, as da referência regional. */
    function resolverCategorias(conc, uf) {
        if (conc.categorias) return { categorias: conc.categorias, via: 'distribuidora', de: conc };
        const membros = Object.values(CONCESSIONARIAS).filter(c => c.categorias && c.grupo && c.grupo === conc.grupo);
        const doGrupo = membros.find(c => c.fonteCategorias) || membros[0];
        if (doGrupo) return { categorias: doGrupo.categorias, via: 'grupo', de: doGrupo };
        const { regiao } = regiaoDe(conc, uf);
        const perfil = REFERENCIA_REGIONAL[regiao] || 'nacional';
        const base = Object.values(CONCESSIONARIAS).find(c => c.fatores === perfil && c.categorias) || CONCESSIONARIAS.prodist_nacional;
        return { categorias: base.categorias, via: 'regiao', de: base, regiao };
    }

    // =========================================================================
    // 4b. DISTRIBUIÇÃO DOS CIRCUITOS NAS FASES (BALANCEAMENTO DE CARGAS)
    // =========================================================================

    /**
     * Distribui os circuitos nas fases disponíveis equilibrando a carga (VA).
     * Heurística "maior primeiro": circuitos ordenados por potência decrescente;
     * 1P vai para a fase menos carregada; 2P (220 V entre fases) vai para o par de
     * fases que resulta na menor carga máxima (no trifásico: R+S, S+T ou R+T),
     * desempatando pela menor soma dos quadrados das cargas.
     * Um circuito 2P soma metade da potência em cada fase do par.
     *
     * @param {Array<{potVal:number, polos:string}>} circuitos
     * @param {string} sistema 'monofasico' | 'bifasico' | 'trifasico'
     * @returns {{fases: string[], cargaPorFase: Object, desequilibrio: number, sistema: string}}
     *          fases[i] é a fase do circuito i ('R', 'S', 'T', 'R + S', 'S + T', 'R + T');
     *          desequilibrio = (maior − menor) / maior carga de fase (0 a 1).
     */
    function distribuirFases(circuitos, sistema) {
        const sist = normalizarSistema(sistema);
        const fases = sist === 'trifasico' ? ['R', 'S', 'T'] : (sist === 'monofasico' ? ['R'] : ['R', 'S']);
        const pares = sist === 'trifasico' ? [['R', 'S'], ['S', 'T'], ['R', 'T']] : [['R', 'S']];
        const carga = {};
        fases.forEach(f => { carga[f] = 0; });
        const lista = circuitos || [];
        const ordem = lista.map((c, i) => i).sort((a, b) => ((Number(lista[b].potVal) || 0) - (Number(lista[a].potVal) || 0)) || (a - b));
        const resultado = new Array(lista.length);

        ordem.forEach(i => {
            const c = lista[i];
            const pot = Number(c.potVal) || 0;
            if (c.polos === '3P' && fases.length === 3) {
                // trifásico equilibrado: um terço da potência em cada fase
                fases.forEach(f => { carga[f] += pot / 3; });
                resultado[i] = fases.join(' + ');
                return;
            }
            if ((c.polos === '2P' || c.polos === '3P') && fases.length >= 2) {
                // critério: menor carga máxima; empate → menor soma dos quadrados (mais equilibrado)
                let melhor = pares[0], melhorMax = Infinity, melhorQuad = Infinity;
                pares.forEach(par => {
                    const novas = fases.map(f => carga[f] + (par.includes(f) ? pot / 2 : 0));
                    const maxCarga = Math.max(...novas);
                    const quad = novas.reduce((soma, v) => soma + v * v, 0);
                    if (maxCarga < melhorMax - 1e-9 || (Math.abs(maxCarga - melhorMax) <= 1e-9 && quad < melhorQuad - 1e-9)) {
                        melhorMax = maxCarga; melhorQuad = quad; melhor = par;
                    }
                });
                melhor.forEach(f => { carga[f] += pot / 2; });
                resultado[i] = melhor.join(' + ');
            } else {
                const f = fases.reduce((a, b) => (carga[b] < carga[a] - 1e-9 ? b : a));
                carga[f] += pot;
                resultado[i] = f;
            }
        });

        const valores = fases.map(f => carga[f]);
        const maior = Math.max(...valores), menor = Math.min(...valores);
        return { fases: resultado, cargaPorFase: carga, desequilibrio: maior > 0 ? (maior - menor) / maior : 0, sistema: sist };
    }

    // =========================================================================
    // 5. CÁLCULO DE DEMANDA DA EDIFICAÇÃO (PADRÃO DE ENTRADA)
    // =========================================================================

    /** Redes (ids) atendidas pela distribuidora, pelo campo `tensao` do cadastro. */
    function redesDaConcessionaria(conc) {
        const t = String((conc && conc.tensao) || '127/220');
        const lista = [];
        if (/127\s*\/\s*220/.test(t)) lista.push('127/220');
        if (/220\s*\/\s*380/.test(t)) lista.push('220/380');
        return lista.length ? lista : ['127/220'];
    }

    /**
     * Categorias de atendimento da distribuidora na rede escolhida. As tabelas cadastradas valem
     * para a rede de referência (`redeCategorias`, padrão 127/220 V); na outra rede, o limite de
     * demanda de cada categoria (mesmo disjuntor e mesmo cabo) é escalado pela razão das tensões
     * fase-neutro — estimativa a confirmar na norma da distribuidora (marcada `estimada`).
     */
    function categoriasNaRede(concOriginal, rede, uf) {
        const r = obterRede(rede);
        // sem tabela própria: a do grupo econômico ou a da referência regional (resolverCategorias)
        const conc = concOriginal.categorias ? concOriginal : resolverCategorias(concOriginal, uf).de;
        // tabela própria da distribuidora para a rede 220/380 V (ex.: Neoenergia DIS-NOR-030)
        if (r.id === '220/380' && Array.isArray(conc.categorias220380)) return conc.categorias220380;
        const base = obterRede(conc.redeCategorias || '127/220');
        if (r.id === base.id) return conc.categorias;
        const k = r.fn / base.fn;
        const escala = v => (v === undefined ? undefined : Math.round(v * k * 2) / 2);
        const lista = conc.categorias.map(c => Object.assign({}, c, {
            kvaMax: c.kvaMax === undefined ? undefined : Math.min(escala(c.kvaMax), kvaDoDisjuntor(c, r.fn), LIMITE_BT_KVA),
            kwMax: escala(c.kwMax), estimada: true
        }));
        // a primeira categoria que chega ao limite da baixa tensão é a última da lista
        const fim = lista.findIndex(c => c.kvaMax >= LIMITE_BT_KVA);
        return fim < 0 ? lista : lista.slice(0, fim + 1);
    }

    /** Normaliza o sistema de alimentação para 'monofasico' | 'bifasico' | 'trifasico'. */
    function normalizarSistema(sistema) {
        const s = String(sistema || 'bifasico').toLowerCase();
        return s.includes('tri') ? 'trifasico' : (s.includes('mono') ? 'monofasico' : 'bifasico');
    }

    /**
     * Por que cada distribuidora ainda não foi conferida com a norma oficial (as conferidas têm
     * `fonteCategorias`). Fica no app para o "Sobre" e para quem for completar a conferência.
     */
    const PENDENCIAS_NORMAS = Object.freeze({
        cpfl: 'O site da CPFL/RGE bloqueia o download automático da GED 13 (proteção contra robôs).',
        energisa: 'O site da Energisa bloqueia o download automático da NDU 001 (proteção contra robôs).',
        celesc: 'O servidor da Celesc recusa a conexão automática para baixar a N-321.0001 (edição de dez/2025).',
        enel_sp: 'O site da Enel só entrega a CNC-OMBR-MAT-24-1569-EDBR em navegador com JavaScript.',
        copel: 'A edição vigente da NTC 901100 não foi localizada no site da Copel.',
        light: 'A edição vigente do RECON-BT não foi localizada no site da Light.',
        edp: 'A norma vigente de fornecimento em baixa tensão não foi localizada no site da EDP.',
        equatorial: 'A NT.001 vigente não foi localizada no site da Equatorial.',
        enel_rj: 'O site de documentos da Enel (eneldistribuicao.com.br) não está acessível daqui: falta o PDF da CNC-OMBR-MAT-18-0165-EDRJ.',
        enel_ce: 'O site de documentos da Enel (eneldistribuicao.com.br) não está acessível daqui: falta o PDF da CNC-OMBR-MAT-18-0124-EDCE.',
        amazonas_energia: 'A norma de fornecimento em baixa tensão da Amazonas Energia não foi localizada.',
        roraima_energia: 'A norma de fornecimento em baixa tensão da Roraima Energia não foi localizada.',
        prodist_nacional: 'Padrão genérico de referência: não corresponde à norma de uma distribuidora.'
    });

    /** Situação dos dados da distribuidora: conferidos com a norma oficial (fonte) ou de referência. */
    function situacaoNorma(concOuId) {
        const conc = typeof concOuId === 'string' ? CONCESSIONARIAS[concOuId] : concOuId;
        if (!conc) return { verificada: false, fonte: null, pendencia: null };
        return { verificada: !!conc.fonteCategorias, fonte: conc.fonteCategorias || null, pendencia: conc.fonteCategorias ? null : (PENDENCIAS_NORMAS[conc.id] || 'Valores de referência.') };
    }

    /**
     * Calcula a demanda da edificação e a categoria de atendimento da concessionária.
     * @param {number} totIlum Potência total de iluminação (VA)
     * @param {number} totTug  Potência total de TUGs (VA)
     * @param {Array<{nome: string, pot: number}>} tues Pontos de uso específico
     * @param {string} sistema 'monofasico' | 'bifasico' | 'trifasico'
     * @param {string} concessionariaId chave de CONCESSIONARIAS (padrão: cpfl)
     * @param {string} [rede='127/220'] rede de BT ('127/220' | '220/380'): define as categorias
     */
    function calcularDemanda(totIlum, totTug, tues, sistema, concessionariaId, rede, opcoes) {
        const conc = CONCESSIONARIAS[concessionariaId] || CONCESSIONARIAS.cpfl;
        const uf = opcoes && opcoes.uf ? String(opcoes.uf).toUpperCase() : null;
        const redeObj = obterRede(rede);
        const categorias = categoriasNaRede(conc, redeObj, uf);
        const origemCategorias = resolverCategorias(conc, uf);
        const fatores = resolverFatores(conc, uf);
        const perfil = fatores.perfil;

        // Parcela a: iluminação e TUGs (kW) — por faixas acumuladas ou um só fator sobre o total
        const potIlumTugKW = (totIlum + totTug) / 1000.0;
        let demandaIlumTugKW = 0;
        let restanteKW = potIlumTugKW;
        const memoriaParcelaA = [];
        const tabelaA = perfil.ilumTug.faixas;
        if (perfil.ilumTug.modo === 'total' && potIlumTugKW > 0) {
            const faixa = tabelaA.find(f => potIlumTugKW <= f.ate + 1e-9) || tabelaA[tabelaA.length - 1];
            demandaIlumTugKW = potIlumTugKW * faixa.fd;
            memoriaParcelaA.push({ faixa: `${faixa.de.toFixed(1)} a ${faixa.ate === 999 ? 'acima' : faixa.ate.toFixed(1)} kW (fator sobre toda a carga)`, potencia: potIlumTugKW, fd: faixa.fd, demanda: demandaIlumTugKW });
            restanteKW = 0;
        }
        tabelaA.forEach(faixa => {
            if (restanteKW <= 0) return;
            const kwNestaFaixa = Math.min(restanteKW, faixa.ate - faixa.de);
            const demFaixa = kwNestaFaixa * faixa.fd;
            demandaIlumTugKW += demFaixa;
            memoriaParcelaA.push({ faixa: `${faixa.de.toFixed(1)} a ${faixa.ate === 999 ? 'acima' : faixa.ate.toFixed(1)} kW`, potencia: kwNestaFaixa, fd: faixa.fd, demanda: demFaixa });
            restanteKW -= kwNestaFaixa;
        });
        const fonteA = fatores.descrever(perfil.ilumTug);

        // Aparelhos (TUEs): cada um vai para o grupo do perfil pela classe (chuveiro, forno, motor...)
        const grupos = perfil.grupos.map(g => Object.assign({}, g, fatores.descrever(g), { itens: [], potKW: 0, qtd: 0, demKW: 0, fd: 0 }));
        const resto = grupos.find(g => g.classes.includes('outros'));
        (tues || []).forEach(pt => {
            const classe = classeAparelhoDemanda(pt.nome);
            const g = grupos.find(x => x.classes.includes(classe)) || resto;
            const kw = (Number(pt.pot) || 0) / 1000.0;
            g.itens.push({ nome: pt.nome, potKW: kw, classe, trifasico: pt.polos === '3P' || /trif[aá]sic/i.test(pt.nome || '') });
            g.potKW += kw;
            g.qtd++;
        });
        grupos.forEach(g => {
            if (!g.qtd) return;
            const r = g.regra;
            if (r.tipo === 'quantidade') { g.fd = fdPorQuantidade(r.faixas, g.qtd); g.demKW = g.potKW * g.fd; }
            else if (r.tipo === 'fixo') { g.fd = r.fd; g.demKW = g.potKW * r.fd; }
            else if (r.tipo === 'maior') {
                // o maior com o fator do maior; os demais (mesmo de potência igual) com o fator dos demais
                const ordem = g.itens.map(i => i.potKW).sort((a, b) => b - a);
                g.demKW = ordem[0] * r.maior + ordem.slice(1).reduce((s2, v) => s2 + v, 0) * r.demais;
                g.fd = g.potKW > 0 ? g.demKW / g.potKW : 0;
            } else if (r.tipo === 'motoresCemig') {
                // Tabelas 14/15 dão kVA por motor; a soma em kW usa o fator de potência do cálculo
                g.demandaKVA = g.itens.reduce((s2, i) => s2 + demandaMotorCemig(i.potKW, i.trifasico, g.qtd), 0);
                g.demKW = g.demandaKVA * FATOR_POTENCIA_RESIDENCIAL;
                g.fd = g.potKW > 0 ? g.demKW / g.potKW : 0;
            }
        });
        const usados = grupos.filter(g => g.qtd > 0);
        const somaParcela = letra => {
            const gs = usados.filter(g => g.parcela === letra);
            const potKW = gs.reduce((s2, g) => s2 + g.potKW, 0), demKW = gs.reduce((s2, g) => s2 + g.demKW, 0);
            const qtd = gs.reduce((s2, g) => s2 + g.qtd, 0);
            return { potKW, demKW, qtd, fd: gs.length === 1 ? gs[0].fd : (potKW > 0 ? demKW / potKW : 0), itens: gs.reduce((l, g) => l.concat(g.itens), []), grupos: gs };
        };
        const parcelaB = somaParcela('b'), parcelaC = somaParcela('c'), parcelaD = somaParcela('d'), parcelaE = somaParcela('e');
        const potAquecKW = parcelaB.potKW, potArCondKW = parcelaC.potKW, potOutrasKW = parcelaD.potKW, potVeKW = parcelaE.potKW;
        const demandaAquecKW = parcelaB.demKW, demandaArKW = parcelaC.demKW, demandaOutrasKW = parcelaD.demKW, demandaVeKW = parcelaE.demKW;

        // Demanda total
        const demandaTotalKW = demandaIlumTugKW + demandaAquecKW + demandaArKW + demandaOutrasKW + demandaVeKW;
        const cargaInstaladaTotalKW = potIlumTugKW + potAquecKW + potArCondKW + potOutrasKW + potVeKW;
        const fatorDemandaGlobal = cargaInstaladaTotalKW > 0 ? (demandaTotalKW / cargaInstaladaTotalKW) : 0.6;
        const demandaTotalkVA = demandaTotalKW / FATOR_POTENCIA_RESIDENCIAL;

        // fatores efetivamente usados neste projeto e os que ainda não são da norma conferida
        const fatoresUsados = [Object.assign({ id: 'ilumTug', nome: 'Iluminação e tomadas', tabela: perfil.ilumTug.tabela, pagina: perfil.ilumTug.pagina }, fonteA)]
            .concat(usados.map(g => ({ id: g.id, nome: g.nome, origem: g.origem, fonte: g.fonte, curta: g.curta, tabela: g.tabela, pagina: g.pagina })));
        const fatoresPendentes = fatoresUsados.filter(f => f.origem !== 'norma');
        const fonteFatoresResumo = fatoresPendentes.length === fatoresUsados.length
            ? 'valor de referência — confira com a norma da concessionária'
            : `${perfil.fonte.norma}, ${[...new Set(fatoresUsados.filter(f => f.origem === 'norma').map(f => String(f.tabela).replace(/\s*\(.*\)$/, '')))].join(', ')}${fatoresPendentes.length ? ' (demais fatores: valor de referência — confira com a norma da concessionária)' : ''}`;

        // Categoria de atendimento: a menor categoria do sistema escolhido em que a demanda cabe no
        // limite de kVA da tabela E cuja corrente por fase cabe no disjuntor da categoria (Ib ≤ In,
        // item 5.3.4.1, com a tolerância de 2 casas). Se nenhuma servir, migra (mono → bi → tri);
        // por fim, a maior categoria (excedeCategorias). As tabelas de kVA das distribuidoras nem
        // sempre batem com In × V: só o kVA deixava o disjuntor geral abaixo da corrente de demanda.
        const sistLimpo = normalizarSistema(sistema);
        const tipoAlvo = sistLimpo === 'trifasico' ? 'Trifásico' : (sistLimpo === 'monofasico' ? 'Monofásico' : 'Bifásico');
        const fasesDoTipo = tipo => tipo === 'Trifásico' ? 3 : (tipo === 'Bifásico' ? 2 : 1);
        const ibFaseCategoria = cat => demandaTotalkVA * 1000 / (fasesDoTipo(cat.tipo) * redeObj.fn);
        // limites da tabela: demanda (kVA) e/ou carga instalada (kW), conforme a distribuidora
        const atende = cat => (cat.kvaMax === undefined || demandaTotalkVA <= cat.kvaMax + 1e-9)
            && (cat.kwMax === undefined || cargaInstaladaTotalKW <= cat.kwMax + 1e-9)
            && arredondar(ibFaseCategoria(cat)) <= (parseFloat(cat.disj) || 0);
        const ordemTipos = sistLimpo === 'monofasico' ? ['Monofásico', 'Bifásico', 'Trifásico']
            : (sistLimpo === 'bifasico' ? ['Bifásico', 'Trifásico'] : ['Trifásico']);
        let categoriaAtend = null;
        for (const tipo of ordemTipos) {
            categoriaAtend = categorias.find(cat => cat.tipo === tipo && atende(cat)) || null;
            if (categoriaAtend) break;
        }
        const excedeCategorias = !categoriaAtend;
        if (!categoriaAtend) {
            categoriaAtend = categorias[categorias.length - 1];
        }
        const sistemaCategoria = categoriaAtend.tipo === 'Trifásico' ? 'trifasico' : (categoriaAtend.tipo === 'Monofásico' ? 'monofasico' : 'bifasico');
        // corrente por fase no sistema escolhido (para explicar a migração)
        const ibFaseSistema = demandaTotalkVA * 1000 / (fasesDoTipo(tipoAlvo) * redeObj.fn);
        const maiorDoSistema = categorias.filter(cat => cat.tipo === tipoAlvo).slice(-1)[0] || null;

        return {
            concessionaria: conc,
            cargaInstaladaTotalKW,
            demandaTotalKW,
            demandaTotalkVA,
            fatorDemandaGlobal,
            parcelaA: { potKW: potIlumTugKW, demKW: demandaIlumTugKW, memoria: memoriaParcelaA, modo: perfil.ilumTug.modo, origem: fonteA.origem, fonte: fonteA.fonte, tabela: perfil.ilumTug.tabela },
            parcelaB,
            parcelaC,
            parcelaD,
            parcelaE: Object.assign(parcelaE, { fd: parcelaE.qtd ? parcelaE.fd : FD_RECARGA_VEICULAR }),
            grupos: usados,
            fatores: { via: fatores.via, viaTexto: fatores.viaTexto, perfil: perfil.id, perfilNome: perfil.nome, regiao: fatores.regiao, uf: fatores.uf, grupo: fatores.grupo, usados: fatoresUsados, pendentes: fatoresPendentes, resumo: fonteFatoresResumo },
            categoriasOrigem: { via: origemCategorias.via, de: origemCategorias.de.id, verificada: !!origemCategorias.de.fonteCategorias && origemCategorias.via === 'distribuidora' },
            categoriaAtend,
            sistemaCategoria,
            migrouSistema: sistemaCategoria !== sistLimpo,
            excedeCategorias,
            ibFaseCategoria: ibFaseCategoria(categoriaAtend),
            ibFaseSistema,
            maiorDisjuntorSistema: maiorDoSistema ? parseFloat(maiorDoSistema.disj) || 0 : 0,
            categorias,
            rede: redeObj,
            atendeRede: redesDaConcessionaria(conc).includes(redeObj.id),
            categoriasEstimadas: categorias.some(c => c.estimada),
            distribuidoraVerificada: !!conc.fonteCategorias && !categorias.some(c => c.estimada),
            fonteCategorias: categorias.some(c => c.estimada) || !conc.categorias ? null : (conc.fonteCategorias || null)
        };
    }

    // =========================================================================
    // 5b. PREVISÃO MÍNIMA DE TOMADAS (ITEM 9.5.2.2) E ALIMENTADOR
    // =========================================================================

    /**
     * Classe do ambiente pelo nome, para as regras de 9.5.2.2.1 / 9.5.2.2.2.
     * 'banheiro' | 'cozinha_servico' | 'varanda' | 'sala_dormitorio' | 'outro'
     */
    function classificarAmbiente(nome) {
        const n = String(nome || '').toLowerCase();
        if (/banh|lavabo|\bwc\b|bwc|sanit/.test(n)) return 'banheiro';
        if (/cozinha|copa|servi[çc]o|lavand|gourmet|churrasq|\ba\.?\s*s\.?$/.test(n)) return 'cozinha_servico';
        if (/varanda|sacada|terra[çc]o|alpendre|varand/.test(n)) return 'varanda';
        if (/sala|dormit|quarto|su[íi]te|escrit|estar|jantar|home|living|tv/.test(n)) return 'sala_dormitorio';
        return 'outro';
    }

    /**
     * Quantidade mínima de pontos de tomada (TUG) — NBR 5410 item 9.5.2.2.1.
     * @param {string} nome nome do cômodo   @param {number} area m²   @param {number} perimetro m
     */
    function tomadasMinimas(nome, area, perimetro) {
        const classe = classificarAmbiente(nome);
        const per = Number(perimetro) || 0, a = Number(area) || 0;
        if (classe === 'banheiro') return 1;                                   // a) junto ao lavatório
        if (classe === 'cozinha_servico') return Math.max(2, Math.ceil(per / 3.5)); // b) 1 / 3,5 m; 2 acima da bancada
        if (classe === 'varanda') return 1;                                    // c)
        if (classe === 'sala_dormitorio') return Math.max(1, Math.ceil(per / 5)); // d) 1 / 5 m
        if (a <= 6) return 1;                                                  // e) até 6 m²: 1 ponto
        return Math.max(1, Math.ceil(per / 5));                                // e) acima de 6 m²: 1 / 5 m
    }

    /**
     * Potência mínima (VA) de cada ponto de tomada do ambiente — item 9.5.2.2.2:
     * banheiros, cozinhas, copas, áreas de serviço e lavanderias: 600 VA até 3 pontos
     * e 100 VA nos excedentes (com mais de 6 pontos no conjunto desses ambientes,
     * admite-se 600 VA até 2 pontos); demais: 100 VA.
     */
    function potenciasTomadas(nome, qtd, totalConjuntoMolhado) {
        const classe = classificarAmbiente(nome);
        const n = Math.max(0, Math.round(Number(qtd) || 0));
        if (classe !== 'banheiro' && classe !== 'cozinha_servico') return new Array(n).fill(100);
        const ate = (Number(totalConjuntoMolhado) || 0) > 6 ? 2 : 3;
        return Array.from({ length: n }, (_, i) => (i < ate ? 600 : 100));
    }

    /*
     * Destinação de cada ponto de tomada (TUG) pelo uso do ambiente — prática de projeto
     * residencial brasileira, alinhada à ordem de potenciasTomadas: nos ambientes molhados
     * os primeiros pontos (600 VA) são os da bancada e os excedentes (100 VA) os demais.
     * Alturas: baixa 0,30 m, media 1,20 m (bancadas, TV na parede), alta 2,00 m.
     */
    const D = (destino, altura) => ({ destino, altura });
    const DESTINOS_TOMADA = {
        banheiro: { bancada: [D('Bancada do lavatório (secador / barbeador)', 'media'), D('Bancada – escova elétrica / chapinha', 'media')],
            demais: [D('Exaustor', 'alta'), D('Espelho com iluminação / toalheiro', 'media')] },
        lavabo: { bancada: [D('Bancada do lavatório', 'media')], demais: [D('Uso geral', 'baixa')] },
        cozinha: {
            bancada: [D('Bancada – micro-ondas', 'media'), D('Bancada – eletroportáteis (liquidificador / air fryer)', 'media'),
                D('Bancada – cafeteira / torradeira', 'media')],
            demais: [D('Geladeira', 'baixa'), D('Depurador / coifa', 'alta'), D('Fogão (acendimento automático)', 'baixa'),
                D('Filtro / purificador de água', 'media'), D('Freezer / adega', 'baixa'), D('Lava-louças', 'baixa')],
            reserva: D('Bancada – reserva', 'media') },
        gourmet: {
            bancada: [D('Bancada – grill / eletroportáteis', 'media'), D('Bancada – liquidificador / cafeteira', 'media'),
                D('Bancada – panela elétrica / reserva', 'media')],
            demais: [D('Frigobar / cervejeira', 'baixa'), D('Coifa da churrasqueira', 'alta'), D('Som / TV da varanda', 'media')],
            reserva: D('Uso geral', 'baixa') },
        servico: {
            bancada: [D('Máquina de lavar roupas', 'media'), D('Ferro de passar / bancada', 'media'), D('Secadora / tanquinho', 'media')],
            demais: [D('Freezer', 'baixa'), D('Aspirador / uso geral', 'baixa')],
            reserva: D('Uso geral', 'baixa') },
        dormitorio: { demais: [D('Cabeceira – lado esquerdo', 'baixa'), D('Cabeceira – lado direito', 'baixa'), D('TV', 'media'),
            D('Escrivaninha / penteadeira', 'baixa'), D('Uso geral (aspirador / ventilador)', 'baixa')] },
        escritorio: { demais: [D('Mesa – computador / monitor', 'baixa'), D('Mesa – notebook / carregadores', 'baixa'),
            D('Impressora', 'baixa'), D('Roteador / modem', 'baixa'), D('Uso geral (aspirador)', 'baixa')] },
        jantar: { demais: [D('Aparador / buffet', 'baixa'), D('Mesa (rechaud / eletroportáteis)', 'baixa'), D('Uso geral (aspirador)', 'baixa')] },
        sala: { demais: [D('TV / painel', 'media'), D('Rack – home theater / videogame', 'baixa'), D('Lateral do sofá (abajur / carregadores)', 'baixa'),
            D('Roteador / modem', 'baixa'), D('Uso geral (aspirador)', 'baixa'), D('Lateral do sofá – lado oposto', 'baixa')] },
        varanda: { demais: [D('Uso geral externa (com tampa)', 'baixa'), D('Ventilador / iluminação decorativa', 'alta')] },
        garagem: { demais: [D('Bancada de ferramentas', 'media'), D('Aspirador / lavadora de alta pressão', 'baixa'), D('Uso geral', 'baixa')] },
        circulacao: { demais: [D('Uso geral (aspirador / enceradeira)', 'baixa')] },
        closet: { demais: [D('Vaporizador / ferro de passar', 'media'), D('Uso geral', 'baixa')] },
        despensa: { demais: [D('Freezer / eletroportáteis', 'baixa'), D('Uso geral', 'baixa')] },
        outro: { demais: [D('Uso geral', 'baixa')] }
    };

    /** Perfil de uso do ambiente para a destinação das tomadas (mais fino que classificarAmbiente). */
    function perfilUsoAmbiente(nome) {
        const n = String(nome || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        const classe = classificarAmbiente(nome);
        if (classe === 'banheiro') return /lavabo/.test(n) ? 'lavabo' : 'banheiro';
        if (classe === 'cozinha_servico') {
            if (/cozinha|copa/.test(n)) return 'cozinha';               // "Cozinha Gourmet" continua cozinha
            if (/gourmet|churrasq/.test(n)) return 'gourmet';
            if (/lavand|servico|\ba\.?\s*s\.?$/.test(n)) return 'servico';
            return 'cozinha';
        }
        if (classe === 'varanda') return 'varanda';
        if (/escrit|office|estud|bibliot/.test(n)) return 'escritorio';
        if (/quarto|dormit|suite/.test(n)) return 'dormitorio';
        if (/jantar/.test(n)) return 'jantar';
        if (classe === 'sala_dormitorio') return 'sala';
        if (/garag|abrigo|estacion/.test(n)) return 'garagem';
        if (/closet/.test(n)) return 'closet';
        if (/despensa|deposito/.test(n)) return 'despensa';
        if (/circul|corredor|hall|escada|entrada/.test(n)) return 'circulacao';
        return 'outro';
    }

    /**
     * Destinação sugerida de cada ponto de tomada do ambiente, na mesma ordem e
     * quantidade de potenciasTomadas(nome, qtd, totalConjuntoMolhado).
     * @returns {{destino: string, altura: string}[]} destinos únicos no ambiente
     */
    function destinacoesTomadas(nome, qtd, totalConjuntoMolhado) {
        const perfil = DESTINOS_TOMADA[perfilUsoAmbiente(nome)];
        const pots = potenciasTomadas(nome, qtd, totalConjuntoMolhado);
        const bancada = (perfil.bancada || []).slice();
        const demais = (perfil.demais || []).slice();
        const reserva = perfil.reserva || D('Uso geral', 'baixa');
        const lista = pots.map((pot, i) => {
            // 600 VA: ponto de bancada; 100 VA: demais usos do ambiente
            if (pot >= 600 && bancada.length) return bancada.shift();
            if (demais.length) return demais.shift();
            if (bancada.length) return bancada.shift();
            return reserva;
        });
        const vistos = {};
        return lista.map(d => {
            vistos[d.destino] = (vistos[d.destino] || 0) + 1;
            return vistos[d.destino] > 1 ? D(`${d.destino} ${vistos[d.destino]}`, d.altura) : D(d.destino, d.altura);
        });
    }

    /** Todas as destinações sugeridas para o ambiente (para o usuário escolher ao editar um ponto). */
    function opcoesDestinacaoTomada(nome) {
        const perfil = DESTINOS_TOMADA[perfilUsoAmbiente(nome)];
        const lista = [...(perfil.bancada || []), ...(perfil.demais || [])];
        const reserva = perfil.reserva || D('Uso geral', 'baixa');
        if (!lista.some(d => d.destino === reserva.destino)) lista.push(reserva);
        if (!lista.some(d => d.destino === 'Uso geral')) lista.push(D('Uso geral', 'baixa'));
        return lista;
    }

    /** Iz (A) da seção no método B1 com 3 condutores carregados. */
    function izMetodoB1TresCondutores(secaoMm2) {
        const iz = IZ_METODO_B1_3C[secaoMm2];
        if (iz === undefined) throw new Error(`Seção ${secaoMm2} mm² não consta da Tabela 36 (B1, 3 condutores).`);
        return iz;
    }

    /**
     * Alimentador do quadro (medidor → QDC), conforme a NBR 5410.
     * @param {Object} p
     * @param {number} p.inDisjuntor      disjuntor geral (A)
     * @param {number} p.secaoMinima      seção exigida pela concessionária (mm²), respeitada como mínimo
     * @param {string} p.sistema          'monofasico' | 'bifasico' | 'trifasico'
     * @param {number} p.comprimento      m
     * @param {number} p.demandaKVA       demanda da instalação (kVA)
     * @param {number} [p.tensaoFN=127]   tensão fase-neutro (V)
     * @param {number} [p.quedaTerminalMaxPct=0] maior queda nos circuitos terminais (%)
     * @param {number} [p.temperaturaAmbiente=30]
     * @param {string} [p.metodoQueda='simplificado'] 'simplificado' | 'detalhado'
     * @param {string} [p.isolacao='pvc'] 'pvc' | 'epr'
     */
    function dimensionarAlimentador(p) {
        const sist = normalizarSistema(p.sistema);
        const vFN = Number(p.tensaoFN) || 127;
        const isolacao = obterIsolacao(p.isolacao);
        const fct = fatorTemperatura(p.temperaturaAmbiente === undefined ? 30 : p.temperaturaAmbiente, isolacao.id);
        const inD = Number(p.inDisjuntor) || 0;
        const L = Number(p.comprimento) || 0;
        const sVA = (Number(p.demandaKVA) || 0) * 1000;
        const nFases = sist === 'trifasico' ? 3 : (sist === 'bifasico' ? 2 : 1);
        const ib = sVA / (nFases * vFN);                     // carga equilibrada entre as fases
        const tres = sist !== 'monofasico';                  // F+F+N ou 3F: 3 condutores carregados
        const iz = s => izTabela(s, tres ? 3 : 2, isolacao.id) * fct;
        // queda fase-neutro: monofásico, ida e volta (k = 2); trifásico equilibrado, neutro sem
        // corrente (k = 1); bifásico (2F+N, fases a 120°), o neutro leva a corrente de uma fase
        // e a queda é 1,5 × a de um condutor (ver calcularQuedaTensao)
        const opQueda = { metodo: p.metodoQueda, isolacao: isolacao.id, fp: FATOR_POTENCIA_RESIDENCIAL, k: sist === 'monofasico' ? 2 : 1, duasFasesNeutro: sist === 'bifasico' };
        const queda = s => calcularQuedaTensao(ib, L, s, vFN, 1, opQueda).pct;
        const limite = Math.max(0.5, QUEDA_TENSAO_TOTAL_MAX_PCT - (Number(p.quedaTerminalMaxPct) || 0));
        const alertas = [];
        const minimo = Math.max(Number(p.secaoMinima) || 0, SECAO_MINIMA_FORCA);
        const maiorSecao = SECOES_PADRONIZADAS[SECOES_PADRONIZADAS.length - 1];
        let idx = SECOES_PADRONIZADAS.findIndex(s => s >= minimo && arredondar(iz(s)) >= inD);
        if (idx < 0) {
            idx = SECOES_PADRONIZADAS.length - 1;
            alertas.push(minimo > maiorSecao
                ? `A distribuidora exige ${minimo} mm² no alimentador, acima das seções calculadas pelo app (até ${maiorSecao} mm²): siga a seção da norma da distribuidora.`
                : `Nenhuma seção até ${maiorSecao} mm² atende ${inD} A.`);
        }
        const porCorrente = SECOES_PADRONIZADAS[idx];
        while (arredondar(queda(SECOES_PADRONIZADAS[idx])) > arredondar(limite) && idx < SECOES_PADRONIZADAS.length - 1) idx++;
        const secao = SECOES_PADRONIZADAS[idx];
        const pct = queda(secao);
        if (arredondar(pct) > arredondar(limite)) alertas.push(`Queda de tensão do alimentador ${pct.toFixed(1)}% excede o disponível (${limite.toFixed(1)}%).`);
        if (arredondar(ib) > inD) alertas.push(`Corrente de demanda (${ib.toFixed(1)} A por fase) acima do disjuntor geral (${inD} A): Ib ≤ In não é atendida (item 5.3.4.1); confira a categoria de atendimento da concessionária.`);
        return {
            secao, secaoPorCorrente: porCorrente, secaoPE: secaoProtecao(secao), secaoNeutro: secao, comprimento: L,
            izCorrigida: iz(secao), ib, quedaPct: pct, quedaLimitePct: limite,
            quedaTotalPct: pct + (Number(p.quedaTerminalMaxPct) || 0),
            condutoresCarregados: tres ? 3 : 2, aumentouPorQueda: secao > porCorrente,
            metodoQueda: p.metodoQueda === 'detalhado' ? 'detalhado' : 'simplificado', isolacao: isolacao.id,
            aumentouPorNorma: secao > (Number(p.secaoMinima) || 0), alertas
        };
    }

    // =========================================================================
    // 6. DISPOSITIVOS DR (IDR) — MODELOS COMERCIAIS NO BRASIL (NBR NM 61008)
    // =========================================================================

    // Correntes nominais de IDR encontradas no mercado nacional (Steck, Schneider,
    // WEG, Siemens, ABB, Tramontina...). Bipolar (2P) e tetrapolar (4P).
    const IDR_CORRENTES_COMERCIAIS = Object.freeze({
        '2P': [25, 40, 63, 80, 100],
        '4P': [25, 40, 63, 80, 100, 125]
    });
    const IDR_SENSIBILIDADES_MA = [30, 300];
    // AC: correntes residuais alternadas; A: também contínuas pulsantes (eletrônica,
    // inversores de ar-condicionado, carregadores) — recomendado nesses casos.
    const IDR_TIPOS = ['AC', 'A'];

    /** Menor corrente comercial de IDR ≥ a corrente do dispositivo a montante (null se não houver). */
    function correnteIdrComercial(inMontante, polos) {
        const lista = IDR_CORRENTES_COMERCIAIS[polos === '2P' ? '2P' : '4P'];
        const alvo = Number(inMontante) || 0;
        const c = lista.find(v => v >= alvo);
        return c === undefined ? null : c;
    }

    /** Circuito de área molhada / uso específico (cozinha, banheiro, serviço, TUE). */
    function ehCircuitoAreaMolhada(c) {
        if (c && typeof c.drObrigatorio === 'boolean') return c.drObrigatorio;   // definido pelos ambientes atendidos
        const n = String((c && c.nome) || '').toLowerCase();
        return !!c && (c.tipo === 'TUE' || n.includes('cozinha') || n.includes('banheiro') || n.includes('serviço'));
    }

    /** Fases de um circuito a partir do campo `fase` ("R", "R + S"). */
    function fasesDoCircuito(c) {
        const f = String((c && c.fase) || '').toUpperCase().match(/[RST]/g) || [];
        if (c && c.polos === '3P') return f.length >= 3 ? f.slice(0, 3) : ['R', 'S', 'T'];
        if (c && c.polos === '2P') return f.length >= 2 ? f.slice(0, 2) : ['R', 'S'];
        return f.length ? [f[0]] : ['R'];
    }

    /**
     * IDRs do quadro conforme a configuração escolhida.
     * @param {Object} p
     * @param {Array}  p.circuitos     circuitos numerados (com fase e polos)
     * @param {string} p.sistema       'monofasico' | 'bifasico' | 'trifasico'
     * @param {string} p.configIdr     'idr_geral' | 'idr_grupos' | 'idr_parcial' | 'ddr_individual'
     * @param {string} p.esquema       esquema de aterramento ('TN-C' não admite DR)
     * @param {number} p.inGeral       corrente do disjuntor geral (A)
     * @param {Object} p.modelo        { polos: 'auto'|'2P'|'4P', corrente: 'auto'|número, sensibilidade: 30|300, tipo: 'AC'|'A' }
     * @param {number} [p.tensaoFF=220] tensão entre fases da rede (rótulo dos IDRs F+F)
     * @returns {{idrs: Array<{id, grupo, nome, polosLetras, polos, corrente, sensibilidade, tipo, circuitos:number[]}>,
     *            direto: number[], alertas: string[]}}
     */
    function planejarIdrs(p) {
        const modelo = Object.assign({ polos: 'auto', corrente: 'auto', sensibilidade: 30, tipo: 'AC' }, p.modelo || {});
        const sist = normalizarSistema(p.sistema);
        const circuitos = p.circuitos || [];
        const alertas = [];
        if (p.esquema === 'TN-C' || p.configIdr === 'ddr_individual') {
            return { idrs: [], direto: circuitos.map(c => c.num), alertas };
        }
        let grupos;
        const molhados = circuitos.filter(ehCircuitoAreaMolhada), secos = circuitos.filter(c => !ehCircuitoAreaMolhada(c));
        if (p.configIdr === 'idr_grupos') grupos = [{ grupo: 'social', id: 'idr_grupo_1', rotulo: 'Social / Ilum.', circs: secos }, { grupo: 'molhadas', id: 'idr_grupo_2', rotulo: 'Áreas Molhadas', circs: molhados }];
        else if (p.configIdr === 'idr_parcial') grupos = [{ grupo: 'molhadas', id: 'idr_parcial', rotulo: 'Áreas Molhadas', circs: molhados }];
        else grupos = [{ grupo: 'geral', id: 'idr_geral', rotulo: 'Geral', circs: circuitos }];
        const direto = p.configIdr === 'idr_parcial' ? secos.map(c => c.num) : [];

        const polos = modelo.polos === 'auto' ? (sist === 'monofasico' ? '2P' : '4P') : modelo.polos;
        const fasesSistema = sist === 'trifasico' ? ['R', 'S', 'T'] : (sist === 'bifasico' ? ['R', 'S'] : ['R']);
        const inGeral = Number(p.inGeral) || 0;
        let corrente = modelo.corrente === 'auto' ? correnteIdrComercial(inGeral, polos) : Number(modelo.corrente);
        const lista = IDR_CORRENTES_COMERCIAIS[polos];
        if (corrente === null) {
            corrente = lista[lista.length - 1];
            alertas.push(`Disjuntor geral de ${inGeral} A acima do maior IDR ${polos} comercial (${corrente} A): divida os circuitos em mais IDRs, cada um protegido por disjuntor de até ${corrente} A.`);
        } else if (corrente < inGeral) {
            alertas.push(`IDR de ${corrente} A abaixo do disjuntor geral (${inGeral} A): o IDR não protege contra sobrecarga; use ${correnteIdrComercial(inGeral, polos) || lista[lista.length - 1]} A ou um disjuntor de até ${corrente} A antes dele.`);
        }
        if (polos === '4P' && sist === 'monofasico') alertas.push('Sistema monofásico: o IDR tetrapolar funciona, mas o bipolar (F+N) atende e ocupa 2 módulos a menos.');
        if (Number(modelo.sensibilidade) !== 30 && grupos.some(g => g.circs.length)) {
            alertas.push(`IΔn de ${modelo.sensibilidade} mA não serve como proteção complementar contra choque: a NBR 5410 (5.1.3.2.2) exige 30 mA em áreas molhadas, tomadas internas e externas.`);
        }

        const idrs = [];
        grupos.forEach(g => {
            if (!g.circs.length && p.configIdr !== 'idr_geral') return;
            const base = { grupo: g.grupo, polos, corrente, sensibilidade: Number(modelo.sensibilidade) || 30, tipo: modelo.tipo || 'AC' };
            if (polos === '4P' || sist === 'monofasico') {
                const letras = polos === '4P' ? ['N', 'R', 'S', 'T'] : ['N', 'R'];
                idrs.push(Object.assign({}, base, { id: g.id, nome: g.rotulo, polosLetras: letras, circuitos: g.circs.map(c => c.num) }));
                return;
            }
            // Bipolar em sistema com 2 ou 3 fases: um IDR por fase (F+N) e um por par de
            // fases para os circuitos de 220 V entre fases (F+F)
            const porChave = new Map();
            g.circs.forEach(c => {
                const fs = fasesDoCircuito(c);
                const chave = (c.polos === '2P' || c.polos === '3P') ? fs.slice().sort().join('+') : fs[0];
                if (!porChave.has(chave)) porChave.set(chave, []);
                porChave.get(chave).push(c.num);
            });
            if (!porChave.size) fasesSistema.forEach(f => porChave.set(f, []));
            [...porChave.keys()].sort((a, b) => (a.length - b.length) || a.localeCompare(b)).forEach(chave => {
                const fasesChave = chave.split('+');
                if (fasesChave.length === 3) {
                    // circuito trifásico (3F+N): IDR tetrapolar próprio
                    const c4 = correnteIdrComercial(inGeral, '4P') || IDR_CORRENTES_COMERCIAIS['4P'][IDR_CORRENTES_COMERCIAIS['4P'].length - 1];
                    idrs.push(Object.assign({}, base, { id: `${g.id}_RST`, nome: `${g.rotulo} R+S+T (trifásico)`, polos: '4P', corrente: c4, polosLetras: ['N', 'R', 'S', 'T'], circuitos: porChave.get(chave) }));
                    return;
                }
                const letras = chave.includes('+') ? chave.split('+') : ['N', chave];
                idrs.push(Object.assign({}, base, {
                    id: `${g.id}_${chave.replace('+', '')}`,
                    nome: `${g.rotulo} ${chave.includes('+') ? chave + ` (${Number(p.tensaoFF) || 220} V)` : chave + '+N'}`,
                    polosLetras: letras, circuitos: porChave.get(chave)
                }));
            });
        });
        return { idrs, direto, alertas };
    }

    /**
     * DPS classe II do quadro conforme o esquema de aterramento: um por fase e, onde o neutro chega
     * separado (TN-S) ou o aterramento é local (TT, ligação 3+1), mais um entre neutro e terra.
     */
    function dpsDoQuadro(sistema, esquema) {
        const sist = normalizarSistema(sistema);
        const fases = sist === 'trifasico' ? 3 : (sist === 'bifasico' ? 2 : 1);
        const lista = [];
        for (let i = 1; i <= fases; i++) {
            lista.push({ id: `dps_${i - 1}`, subnome: `Fase ${i}` + (esquema === 'TN-C-S' ? ' (PEN)' : (esquema === 'TT' ? '-N' : '')), volts: '275V', ka: '20kA/40kA' });
        }
        if (esquema === 'TT') lista.push({ id: 'dps_centelhador', nome: 'DPS N-PE', subnome: 'Centelhador', volts: '255V', ka: '40kA (GDT)', centelhador: true });
        else if (esquema !== 'TN-C-S' && esquema !== 'TN-C') lista.push({ id: `dps_${fases}`, subnome: 'Neutro', volts: '275V', ka: '20kA/40kA' });
        return lista;
    }

    const CAIXAS_QDT_MODULOS = [12, 24, 36, 48, 60, 72];

    /**
     * Dispositivos do quadro na ordem dos trilhos (geral, DPS, IDRs e circuitos de cada um), ocupação
     * e caixa comercial. É a única conta do quadro: o desenho e a lista de materiais usam a mesma.
     * Reserva de espaço: NBR 5410 item 6.5.4.7 (até 6 circuitos, 2; 7 a 12, 3; 13 a 30, 4; acima, 15%).
     * @param {Object} p circuitos, sistema, inGeral, configIdr, esquema, modelo, tensaoFF e
     *                   extras = [{ polos, ... }] (automação no quadro)
     * @returns {{planoIdr, dispositivos, fileiras, numDps, modulosUsados, modulosReserva, modulosCaixa, numTrilhos, modulosLivres}}
     */
    function montarQuadro(p) {
        const sist = normalizarSistema(p.sistema);
        const circuitos = p.circuitos || [];
        const esquema = p.esquema || 'TN-S';
        const polosGeral = sist === 'trifasico' ? 3 : (sist === 'bifasico' ? 2 : 1);
        const planoIdr = planejarIdrs(p);
        const ddr = p.configIdr === 'ddr_individual' && esquema !== 'TN-C';
        const dps = dpsDoQuadro(sist, esquema);
        const dispositivos = [{ id: 'geral', tipo: 'geral', nome: `GERAL ${polosGeral}P`, polos: polosGeral, amperagem: `${p.inGeral} A`, curva: 'Curva C', sistema: sist }]
            .concat(dps.map(d => Object.assign({ tipo: 'dps', nome: 'DPS', polos: 1 }, d)));
        const porNum = new Map(circuitos.map(c => [c.num, c]));
        const incluir = (c, fonteIdr, grupoIdr) => {
            if (c) dispositivos.push({ id: `c_${c.num}`, tipo: 'circuito', dados: c, polos: c.polos === '3P' ? 3 : (c.polos === '2P' ? 2 : 1), isDdr: ddr, grupoIdr, fonteIdr });
        };
        if (!planoIdr.idrs.length) circuitos.forEach(c => incluir(c, null, ddr ? 'ddr' : 'geral'));
        else {
            planoIdr.direto.forEach(n => incluir(porNum.get(n), null, 'direto'));
            planoIdr.idrs.forEach(idr => {
                const semNeutro = idr.polosLetras.filter(l => l !== 'N').join('+');
                dispositivos.push({
                    id: idr.id, tipo: 'idr',
                    nome: idr.polos === '4P' ? 'IDR 4P' : `IDR 2P ${semNeutro}${idr.polosLetras.includes('N') ? '+N' : ''}`,
                    subnome: idr.nome, polos: idr.polosLetras.length, polosLetras: idr.polosLetras,
                    amperagem: `${idr.corrente} A`, sensibilidade: `IΔn ${idr.sensibilidade} mA`, tipoDR: idr.tipo, grupo: idr.grupo
                });
                idr.circuitos.forEach(n => incluir(porNum.get(n), idr.id, idr.grupo));
            });
        }
        (p.extras || []).forEach(it => dispositivos.push(it));

        // fileiras de 12 módulos: dispositivo que não cabe no fim da fileira vai para a seguinte
        const fileiras = [[]];
        let ocupados = 0, modulosUsados = 0;
        dispositivos.forEach(d => {
            const w = d.polos || 1;
            if (ocupados + w > 12) { fileiras.push([]); ocupados = 0; }
            fileiras[fileiras.length - 1].push(d);
            ocupados += w;
            modulosUsados += w;
        });
        const n = circuitos.length;
        const modulosReserva = n <= 6 ? 2 : (n <= 12 ? 3 : (n <= 30 ? 4 : Math.ceil(n * 0.15)));
        const minimo = Math.max(modulosUsados + modulosReserva, fileiras.length * 12);
        const modulosCaixa = CAIXAS_QDT_MODULOS.find(t => t >= minimo) || Math.ceil(minimo / 12) * 12;
        return {
            planoIdr, dispositivos, fileiras, numDps: dps.length, modulosUsados, modulosReserva, modulosCaixa,
            numTrilhos: modulosCaixa / 12, modulosLivres: modulosCaixa - modulosUsados
        };
    }

    // =========================================================================
    // API PÚBLICA
    // =========================================================================
    return Object.freeze({
        // constantes
        RESISTIVIDADE_COBRE_70C,
        SECOES_PADRONIZADAS,
        IZ_METODO_B1,
        DISJUNTORES_PADRONIZADOS,
        FCA_TABELA_42,
        FCT_TABELA_40_PVC,
        PARAMETROS_PADRAO,
        REDES_TENSAO,
        DIAMETRO_EXTERNO_CABO_MM,
        ELETRODUTOS_DN,
        QUEDA_TENSAO_MAX_PCT,
        SECAO_MINIMA_ILUMINACAO,
        SECAO_MINIMA_FORCA,
        LIMITE_POT_ILUMINACAO_VA,
        LIMITE_POT_TUG_VA,
        FATOR_POTENCIA_RESIDENCIAL,
        CONCESSIONARIAS,
        PENDENCIAS_NORMAS,
        situacaoNorma,
        ORIGENS_FATOR,
        REGIAO_DA_UF,
        REGIOES,
        UFS,
        DISTRIBUIDORAS_DA_UF,
        PERFIS_FATORES,
        GRUPOS_ECONOMICOS,
        REFERENCIA_REGIONAL,
        CEMIG_TABELA_13,
        CEMIG_TABELA_14,
        CEMIG_TABELA_15,
        classeAparelhoDemanda,
        demandaMotorCemig,
        resolverFatores,
        resolverCategorias,
        situacaoFatores,
        distribuidorasDaUf,
        distribuidoraSugerida,
        distribuidorasPorRegiao,
        IZ_METODO_B1_3C,
        IZ_METODO_B1_EPR,
        IZ_METODO_B1_3C_EPR,
        FCT_TABELA_40_EPR,
        ISOLACOES,
        RESISTIVIDADE_COBRE_20C,
        COEF_TEMPERATURA_COBRE,
        REATANCIA_CONDUTOR_OHM_M,
        SECAO_MINIMA_REATANCIA,
        METODOS_QUEDA,
        QUEDA_TENSAO_TOTAL_MAX_PCT,
        CASAS_TOLERANCIA,
        IDR_CORRENTES_COMERCIAIS,
        IDR_SENSIBILIDADES_MA,
        IDR_TIPOS,
        // funções
        arredondar,
        obterIsolacao,
        izTabela,
        resistividadeCobre,
        obterRede,
        polosDaCarga,
        tensaoNaRede,
        correntePorFaseNoNome,
        potenciaTrifasicaPorCorrente,
        limitesPotenciaCircuito,
        redesDaConcessionaria,
        categoriasNaRede,
        classificarAmbiente,
        tomadasMinimas,
        potenciasTomadas,
        perfilUsoAmbiente,
        destinacoesTomadas,
        opcoesDestinacaoTomada,
        izMetodoB1TresCondutores,
        dimensionarAlimentador,
        correnteIdrComercial,
        ehCircuitoAreaMolhada,
        planejarIdrs,
        usaEletrodutoProprio,
        dnEletrodutoAlimentador,
        dpsDoQuadro,
        montarQuadro,
        repartirEmCircuitos,
        izMetodoB1,
        fatorAgrupamento,
        fatorTemperatura,
        izCorrigida,
        secaoProtecao,
        formatarSecao,
        ehCargaResistiva,
        fatorPotenciaCarga,
        selecionarProtecaoTUE,
        calcularQuedaTensao,
        ALTURAS_PONTO,
        ALTURA_CENTRO_QUADRO,
        alturaDoPonto,
        trechoVertical,
        correnteDaCarga,
        ehCargaTrifasica,
        taxaMaximaOcupacao,
        areaExternaCondutor,
        tueComNeutro,
        ehArCondicionado,
        condutoresDoCircuito,
        dimensionarEletrodutoPorOcupacao,
        dimensionarTrechoAgrupado,
        ehAreaMolhadaOuPotencia,
        dimensionarCircuito,
        normalizarSistema,
        distribuirFases,
        calcularDemanda
    });
});
