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
    const PARAMETROS_PADRAO = Object.freeze({ circuitosAgrupados: 3, temperaturaAmbiente: 30, sobraCaixaM: 0.30, reservaCabosPct: 10, redeTensao: '127/220', metodoQueda: 'simplificado', isolacao: 'pvc' });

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
     * Corrente de projeto da carga (A): monofásica ou bifásica Ib = P / V;
     * trifásica equilibrada Ib = P / (√3 · V), com V a tensão entre fases.
     */
    function correnteDaCarga(potW, tensaoV, fases) {
        const P = Number(potW) || 0, V = Number(tensaoV) || 220;
        return Number(fases) === 3 ? P / (Math.sqrt(3) * V) : P / V;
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
        else if (ib <= 41) { cabo = '10.0 mm²'; disj = '40 A'; }
        else if (ib <= 57) { cabo = '16.0 mm²'; disj = '50 A'; }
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
     * @param {number} [fases=1] 3 para circuito trifásico
     * @param {Object} [opcoes] { metodo: 'simplificado'|'detalhado', isolacao: 'pvc'|'epr', fp: 0..1, k }
     * @returns {{volts: number, pct: number, metodo: string, rho: number, reatancia: number, fp: number}}
     */
    function calcularQuedaTensao(ib, comprimentoM, secaoMm2, tensaoV, fases, opcoes) {
        const op = opcoes || {};
        const k = op.k !== undefined ? op.k : (Number(fases) === 3 ? Math.sqrt(3) : 2);
        if (op.metodo !== 'detalhado') {
            const volts = (k * RESISTIVIDADE_COBRE_70C * comprimentoM * ib) / secaoMm2;
            return { volts, pct: (volts / tensaoV) * 100, metodo: 'simplificado', rho: RESISTIVIDADE_COBRE_70C, reatancia: 0, fp: 1 };
        }
        const rho = resistividadeCobre(obterIsolacao(op.isolacao).temperaturaServico);
        const fp = Math.min(1, Math.max(0, op.fp === undefined ? 1 : Number(op.fp)));
        const sen = Math.sqrt(1 - fp * fp);
        const x = secaoMm2 >= SECAO_MINIMA_REATANCIA ? REATANCIA_CONDUTOR_OHM_M : 0;
        const volts = k * comprimentoM * ib * (rho / secaoMm2 * fp + x * sen);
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
     * TUE 220 V (2P) que também precisa de neutro (comando/eletrônica em 127 V):
     * ar-condicionado e forno. Usa palavra inteira "ar" para não pegar "carga", "lavar" etc.
     */
    function tueComNeutro(nome) {
        return ehArCondicionado(nome) || (nome || '').toLowerCase().includes('forno');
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

    /**
     * Dimensiona disjuntor, seção, queda de tensão, condutor de proteção,
     * eletroduto e IDR de um circuito terminal.
     *
     * Critérios (NBR 5410):
     *   1. Disjuntor: menor corrente nominal comercial In ≥ Ib (mín. 10 A).
     *   2. Seção: menor seção ≥ mínima da Tabela 47 com Iz × FCA × FCT ≥ In
     *      (Ib ≤ In ≤ Iz — item 5.3.4; para disjuntores NBR NM 60898, I2 = 1,45·In,
     *      logo a condição I2 ≤ 1,45·Iz fica atendida).
     *   3. Queda de tensão ≤ 4% (item 6.2.7): aumenta a seção até atender.
     *
     * Entrada (campos de `circ`): tipo ('Iluminação' | 'TUG' | 'TUE'), nome,
     *   tensao (V), ibVal (A), rota (m), ehManual, distanciaCritica (m)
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
        const fca = fatorAgrupamento(op.circuitosAgrupados);
        const fct = fatorTemperatura(op.temperaturaAmbiente, isolacao.id);
        // Ib com a tolerância de 2 casas: é este valor que se compara com In e Iz
        // (a queda de tensão usa a corrente sem arredondar)
        const ibReal = Number(circ.ibVal) || 0;
        const ib = arredondar(ibReal);
        const alertas = [];

        // 1. Disjuntor
        const maiorDisj = DISJUNTORES_PADRONIZADOS[DISJUNTORES_PADRONIZADOS.length - 1];
        let inDisj = DISJUNTORES_PADRONIZADOS.find(d => d >= Math.max(ib, DISJUNTOR_MINIMO));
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
        const distParaDeltaV = circ.ehManual ? circ.rota : (circ.distanciaCritica || circ.rota);
        const opQueda = { metodo: op.metodoQueda, isolacao: isolacao.id, fp: ehCargaResistiva(circ.nome) ? 1 : FATOR_POTENCIA_RESIDENCIAL };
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
            nome: 'CPFL Energia / RGE',
            norma: 'GED 13 / NTD 01',
            ufs: ['SP', 'RS'],
            tensao: '127/220V',
            descricao: 'CPFL Paulista, CPFL Piratininga, CPFL Santa Cruz e RGE Sul. Fornecimento em Baixa Tensão.',
            tabelaIlumTug: [
                { de: 0, ate: 1.0, fd: 0.86 },
                { de: 1.0, ate: 2.0, fd: 0.75 },
                { de: 2.0, ate: 3.0, fd: 0.65 },
                { de: 3.0, ate: 4.0, fd: 0.55 },
                { de: 4.0, ate: 5.0, fd: 0.50 },
                { de: 5.0, ate: 6.0, fd: 0.45 },
                { de: 6.0, ate: 7.0, fd: 0.40 },
                { de: 7.0, ate: 8.0, fd: 0.35 },
                { de: 8.0, ate: 9.0, fd: 0.31 },
                { de: 9.0, ate: 10.0, fd: 0.27 },
                { de: 10.0, ate: 999, fd: 0.24 }
            ],
            fdAquecimento: [1.00, 0.75, 0.70, 0.66, 0.60, 0.55, 0.50, 0.45, 0.40, 0.38],
            fdArCond: [1.00, 1.00, 0.86, 0.82, 0.76, 0.70, 0.65, 0.60],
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
            nome: 'CEMIG Distribuição',
            norma: 'ND-5.1 / ND-5.2',
            ufs: ['MG'],
            tensao: '127/220V',
            descricao: 'Norma de Distribuição ND-5.1 (Fornecimento a Edificações Individuais) e ND-5.2 (Coletivas) - Minas Gerais.',
            // Tabelas oficiais: ND-5.1 (revisão mar/2026, vigência 23/03/2026).
            // Tabela 10 (residencial): um só fator sobre toda a carga de iluminação e tomadas, pela faixa
            // em que ela cai (não por faixas acumuladas).
            modoIlumTug: 'total',
            tabelaIlumTug: [
                { de: 0, ate: 1.0, fd: 0.86 },
                { de: 1.0, ate: 2.0, fd: 0.81 },
                { de: 2.0, ate: 3.0, fd: 0.76 },
                { de: 3.0, ate: 4.0, fd: 0.72 },
                { de: 4.0, ate: 5.0, fd: 0.68 },
                { de: 5.0, ate: 6.0, fd: 0.64 },
                { de: 6.0, ate: 7.0, fd: 0.60 },
                { de: 7.0, ate: 8.0, fd: 0.57 },
                { de: 8.0, ate: 9.0, fd: 0.54 },
                { de: 9.0, ate: 10.0, fd: 0.52 },
                { de: 10.0, ate: 999, fd: 0.45 }
            ],
            // Tabela 13: aparelhos eletrodomésticos, de aquecimento, de refrigeração e condicionadores de ar,
            // por grupo e pela quantidade de aparelhos (1 a 30). Fornos e fogões entram no grupo de
            // aquecimento (a Tabela 12, específica para fornos, não é aplicada separadamente).
            fdAquecimento: [1.00, 0.92, 0.84, 0.76, 0.70, 0.65, 0.60, 0.57, 0.54, 0.52, 0.49, 0.48, 0.46, 0.45, 0.44,
                0.43, 0.42, 0.41, 0.40, 0.40, 0.39, 0.39, 0.39, 0.38, 0.38, 0.37, 0.37, 0.37, 0.37, 0.37],
            fdArCond: [1.00, 0.92, 0.84, 0.76, 0.70, 0.65, 0.60, 0.57, 0.54, 0.52, 0.49, 0.48, 0.46, 0.45, 0.44,
                0.43, 0.42, 0.41, 0.40, 0.40, 0.39, 0.39, 0.39, 0.38, 0.38, 0.37, 0.37, 0.37, 0.37, 0.37],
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
            nome: 'ENEL Distribuição São Paulo',
            norma: 'NTC 8410 / CNS-OMBR-ENG-21',
            ufs: ['SP'],
            tensao: '115/230V ou 127/220V',
            descricao: 'Regulamentação Técnica para Conexão de Instalações de Consumidores em BT - Região Metropolitana de SP.',
            tabelaIlumTug: [
                { de: 0, ate: 1.0, fd: 0.80 },
                { de: 1.0, ate: 2.0, fd: 0.75 },
                { de: 2.0, ate: 3.0, fd: 0.65 },
                { de: 3.0, ate: 4.0, fd: 0.55 },
                { de: 4.0, ate: 5.0, fd: 0.50 },
                { de: 5.0, ate: 6.0, fd: 0.45 },
                { de: 6.0, ate: 7.0, fd: 0.40 },
                { de: 7.0, ate: 8.0, fd: 0.35 },
                { de: 8.0, ate: 9.0, fd: 0.31 },
                { de: 9.0, ate: 10.0, fd: 0.27 },
                { de: 10.0, ate: 999, fd: 0.24 }
            ],
            fdAquecimento: [1.00, 0.92, 0.84, 0.76, 0.70, 0.65, 0.60, 0.56, 0.52, 0.49],
            fdArCond: [1.00, 1.00, 0.85, 0.80, 0.75, 0.70, 0.65, 0.60],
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
            nome: 'COPEL Distribuição',
            norma: 'NTC 901100 / NTC 901110',
            ufs: ['PR'],
            tensao: '127/220V',
            descricao: 'Norma Técnica Copel para Atendimento a Edificações de Baixa Tensão Individuais e Coletivas - Paraná.',
            tabelaIlumTug: [
                { de: 0, ate: 1.0, fd: 0.86 },
                { de: 1.0, ate: 2.0, fd: 0.75 },
                { de: 2.0, ate: 3.0, fd: 0.65 },
                { de: 3.0, ate: 4.0, fd: 0.55 },
                { de: 4.0, ate: 5.0, fd: 0.50 },
                { de: 5.0, ate: 6.0, fd: 0.45 },
                { de: 6.0, ate: 7.0, fd: 0.40 },
                { de: 7.0, ate: 8.0, fd: 0.35 },
                { de: 8.0, ate: 9.0, fd: 0.31 },
                { de: 9.0, ate: 10.0, fd: 0.27 },
                { de: 10.0, ate: 999, fd: 0.24 }
            ],
            fdAquecimento: [1.00, 0.75, 0.70, 0.66, 0.60, 0.55, 0.50, 0.45, 0.40, 0.38],
            fdArCond: [1.00, 1.00, 0.86, 0.80, 0.75, 0.70, 0.65, 0.60],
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
            nome: 'LIGHT Serviços de Eletricidade',
            norma: 'Recon-BT (Regulamento de Conexão)',
            ufs: ['RJ'],
            tensao: '127/220V',
            descricao: 'Recon BT - Regulamentação para Fornecimento de Energia Elétrica em Tensão Secundária - Rio de Janeiro.',
            tabelaIlumTug: [
                { de: 0, ate: 1.0, fd: 0.86 },
                { de: 1.0, ate: 2.0, fd: 0.75 },
                { de: 2.0, ate: 3.0, fd: 0.65 },
                { de: 3.0, ate: 4.0, fd: 0.55 },
                { de: 4.0, ate: 5.0, fd: 0.50 },
                { de: 5.0, ate: 6.0, fd: 0.45 },
                { de: 6.0, ate: 7.0, fd: 0.40 },
                { de: 7.0, ate: 8.0, fd: 0.35 },
                { de: 8.0, ate: 9.0, fd: 0.31 },
                { de: 9.0, ate: 10.0, fd: 0.27 },
                { de: 10.0, ate: 999, fd: 0.24 }
            ],
            fdAquecimento: [1.00, 0.80, 0.72, 0.67, 0.62, 0.58, 0.54, 0.50, 0.46, 0.42],
            fdArCond: [1.00, 1.00, 0.86, 0.80, 0.75, 0.70, 0.65, 0.60],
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
            nome: 'NEOENERGIA (Elektro / Coelba / Celpe / Cosern / Brasília)',
            norma: 'DIS-NOR-030 / NT-01',
            ufs: ['SP', 'BA', 'PE', 'RN', 'DF'],
            tensao: '127/220V ou 220/380V',
            descricao: 'Norma Técnica de Fornecimento em Baixa Tensão do Grupo Neoenergia.',
            tabelaIlumTug: [
                { de: 0, ate: 1.0, fd: 0.86 },
                { de: 1.0, ate: 2.0, fd: 0.75 },
                { de: 2.0, ate: 3.0, fd: 0.65 },
                { de: 3.0, ate: 4.0, fd: 0.55 },
                { de: 4.0, ate: 5.0, fd: 0.50 },
                { de: 5.0, ate: 6.0, fd: 0.45 },
                { de: 6.0, ate: 7.0, fd: 0.40 },
                { de: 7.0, ate: 8.0, fd: 0.35 },
                { de: 8.0, ate: 9.0, fd: 0.31 },
                { de: 9.0, ate: 10.0, fd: 0.27 },
                { de: 10.0, ate: 999, fd: 0.24 }
            ],
            fdAquecimento: [1.00, 0.75, 0.70, 0.66, 0.60, 0.55, 0.50, 0.45, 0.40, 0.38],
            fdArCond: [1.00, 1.00, 0.86, 0.80, 0.75, 0.70, 0.65, 0.60],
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
            nome: 'EQUATORIAL Energia',
            norma: 'NT.001 / NT-BT',
            ufs: ['MA', 'PA', 'PI', 'AL', 'GO', 'RS'],
            tensao: '127/220V ou 220/380V',
            descricao: 'Equatorial Maranhão, Pará, Piauí, Alagoas, Goiás e CEEE-D RS.',
            tabelaIlumTug: [
                { de: 0, ate: 1.0, fd: 0.86 },
                { de: 1.0, ate: 2.0, fd: 0.75 },
                { de: 2.0, ate: 3.0, fd: 0.65 },
                { de: 3.0, ate: 4.0, fd: 0.55 },
                { de: 4.0, ate: 5.0, fd: 0.50 },
                { de: 5.0, ate: 6.0, fd: 0.45 },
                { de: 6.0, ate: 7.0, fd: 0.40 },
                { de: 7.0, ate: 8.0, fd: 0.35 },
                { de: 8.0, ate: 9.0, fd: 0.31 },
                { de: 9.0, ate: 10.0, fd: 0.27 },
                { de: 10.0, ate: 999, fd: 0.24 }
            ],
            fdAquecimento: [1.00, 0.75, 0.70, 0.65, 0.60, 0.55, 0.50, 0.45, 0.40, 0.38],
            fdArCond: [1.00, 1.00, 0.86, 0.80, 0.75, 0.70, 0.65, 0.60],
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
            nome: 'ENERGISA',
            norma: 'NDU-001',
            ufs: ['MT', 'MS', 'PB', 'SE', 'TO', 'RO', 'AC', 'MG', 'SP'],
            tensao: '127/220V ou 220/380V',
            descricao: 'Norma de Distribuição Unificada NDU-001 - Grupo Energisa.',
            tabelaIlumTug: [
                { de: 0, ate: 1.0, fd: 0.86 },
                { de: 1.0, ate: 2.0, fd: 0.75 },
                { de: 2.0, ate: 3.0, fd: 0.65 },
                { de: 3.0, ate: 4.0, fd: 0.55 },
                { de: 4.0, ate: 5.0, fd: 0.50 },
                { de: 5.0, ate: 6.0, fd: 0.45 },
                { de: 6.0, ate: 7.0, fd: 0.40 },
                { de: 7.0, ate: 8.0, fd: 0.35 },
                { de: 8.0, ate: 9.0, fd: 0.31 },
                { de: 9.0, ate: 10.0, fd: 0.27 },
                { de: 10.0, ate: 999, fd: 0.24 }
            ],
            fdAquecimento: [1.00, 0.75, 0.70, 0.65, 0.60, 0.55, 0.50, 0.45, 0.40, 0.38],
            fdArCond: [1.00, 1.00, 0.86, 0.80, 0.75, 0.70, 0.65, 0.60],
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
            nome: 'CELESC Distribuição',
            norma: 'N-120.0001',
            ufs: ['SC'],
            tensao: '220/380V',
            redeCategorias: '220/380',      // categorias abaixo cadastradas para a rede 220/380 V
            descricao: 'Norma Técnica Celesc de Fornecimento em Tensão Secundária - Santa Catarina.',
            tabelaIlumTug: [
                { de: 0, ate: 1.0, fd: 0.86 },
                { de: 1.0, ate: 2.0, fd: 0.75 },
                { de: 2.0, ate: 3.0, fd: 0.65 },
                { de: 3.0, ate: 4.0, fd: 0.55 },
                { de: 4.0, ate: 5.0, fd: 0.50 },
                { de: 5.0, ate: 6.0, fd: 0.45 },
                { de: 6.0, ate: 7.0, fd: 0.40 },
                { de: 7.0, ate: 8.0, fd: 0.35 },
                { de: 8.0, ate: 9.0, fd: 0.31 },
                { de: 9.0, ate: 10.0, fd: 0.27 },
                { de: 10.0, ate: 999, fd: 0.24 }
            ],
            fdAquecimento: [1.00, 0.75, 0.70, 0.65, 0.60, 0.55, 0.50, 0.45, 0.40, 0.38],
            fdArCond: [1.00, 1.00, 0.86, 0.80, 0.75, 0.70, 0.65, 0.60],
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
            nome: 'EDP São Paulo / Espírito Santo',
            norma: 'NTU-01 (Fornecimento BT)',
            ufs: ['SP', 'ES'],
            tensao: '127/220V',
            descricao: 'Norma Técnica Unificada EDP - Vale do Paraíba, Alto Tietê e Espírito Santo.',
            tabelaIlumTug: [
                { de: 0, ate: 1.0, fd: 0.86 },
                { de: 1.0, ate: 2.0, fd: 0.75 },
                { de: 2.0, ate: 3.0, fd: 0.65 },
                { de: 3.0, ate: 4.0, fd: 0.55 },
                { de: 4.0, ate: 5.0, fd: 0.50 },
                { de: 5.0, ate: 6.0, fd: 0.45 },
                { de: 6.0, ate: 7.0, fd: 0.40 },
                { de: 7.0, ate: 8.0, fd: 0.35 },
                { de: 8.0, ate: 9.0, fd: 0.31 },
                { de: 9.0, ate: 10.0, fd: 0.27 },
                { de: 10.0, ate: 999, fd: 0.24 }
            ],
            fdAquecimento: [1.00, 0.75, 0.70, 0.65, 0.60, 0.55, 0.50, 0.45, 0.40, 0.38],
            fdArCond: [1.00, 1.00, 0.86, 0.80, 0.75, 0.70, 0.65, 0.60],
            categorias: [
                { id: 'M', tipo: 'Monofásico', kvaMax: 8.0, disj: '40 A', cabo: '10.0 mm²', tubo: '25 mm (3/4")' },
                { id: 'B', tipo: 'Bifásico', kvaMax: 18.0, disj: '50 A', cabo: '10.0 mm²', tubo: '32 mm (1")' },
                { id: 'T1', tipo: 'Trifásico', kvaMax: 30.0, disj: '50 A', cabo: '16.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T2', tipo: 'Trifásico', kvaMax: 40.0, disj: '63 A', cabo: '25.0 mm²', tubo: '40 mm (1.1/4")' },
                { id: 'T3', tipo: 'Trifásico', kvaMax: 50.0, disj: '80 A', cabo: '35.0 mm²', tubo: '50 mm (1.1/2")' },
                { id: 'T4', tipo: 'Trifásico', kvaMax: 65.0, disj: '100 A', cabo: '50.0 mm²', tubo: '50 mm (1.1/2")' }
            ]
        },
        prodist_nacional: {
            id: 'prodist_nacional',
            nome: 'PADRÃO NACIONAL (PRODIST ANEEL / CODI / ABNT)',
            norma: 'PRODIST Módulo 3 / NBR 5410',
            ufs: ['outros'],
            tensao: '127/220V ou 220/380V',
            descricao: 'Método Oficial de Referência Nacional Consolidado ANEEL / CODI para demais regiões.',
            tabelaIlumTug: [
                { de: 0, ate: 1.0, fd: 0.86 },
                { de: 1.0, ate: 2.0, fd: 0.75 },
                { de: 2.0, ate: 3.0, fd: 0.65 },
                { de: 3.0, ate: 4.0, fd: 0.55 },
                { de: 4.0, ate: 5.0, fd: 0.50 },
                { de: 5.0, ate: 6.0, fd: 0.45 },
                { de: 6.0, ate: 7.0, fd: 0.40 },
                { de: 7.0, ate: 8.0, fd: 0.35 },
                { de: 8.0, ate: 9.0, fd: 0.31 },
                { de: 9.0, ate: 10.0, fd: 0.27 },
                { de: 10.0, ate: 999, fd: 0.24 }
            ],
            fdAquecimento: [1.00, 0.75, 0.70, 0.65, 0.60, 0.55, 0.50, 0.45, 0.40, 0.38],
            fdArCond: [1.00, 1.00, 0.86, 0.80, 0.75, 0.70, 0.65, 0.60],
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
    function categoriasNaRede(conc, rede) {
        const r = obterRede(rede);
        // tabela própria da distribuidora para a rede 220/380 V (ex.: Neoenergia DIS-NOR-030)
        if (r.id === '220/380' && Array.isArray(conc.categorias220380)) return conc.categorias220380;
        const base = obterRede(conc.redeCategorias || '127/220');
        if (r.id === base.id) return conc.categorias;
        const k = r.fn / base.fn;
        const escala = v => (v === undefined ? undefined : Math.round(v * k * 2) / 2);
        return conc.categorias.map(c => Object.assign({}, c, { kvaMax: escala(c.kvaMax), kwMax: escala(c.kwMax), estimada: true }));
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
    function calcularDemanda(totIlum, totTug, tues, sistema, concessionariaId, rede) {
        const conc = CONCESSIONARIAS[concessionariaId] || CONCESSIONARIAS.cpfl;
        const redeObj = obterRede(rede);
        const categorias = categoriasNaRede(conc, redeObj);

        // Parcela a: iluminação e TUGs, por faixas de potência (kW)
        const potIlumTugKW = (totIlum + totTug) / 1000.0;
        let demandaIlumTugKW = 0;
        let restanteKW = potIlumTugKW;
        const memoriaParcelaA = [];
        if (conc.modoIlumTug === 'total' && potIlumTugKW > 0) {
            // um só fator, o da faixa em que cai a carga total (ex.: CEMIG ND-5.1, Tabela 10)
            const faixa = conc.tabelaIlumTug.find(f => potIlumTugKW <= f.ate + 1e-9) || conc.tabelaIlumTug[conc.tabelaIlumTug.length - 1];
            demandaIlumTugKW = potIlumTugKW * faixa.fd;
            memoriaParcelaA.push({ faixa: `${faixa.de.toFixed(1)} a ${faixa.ate === 999 ? 'acima' : faixa.ate.toFixed(1)} kW (fator sobre toda a carga)`, potencia: potIlumTugKW, fd: faixa.fd, demanda: demandaIlumTugKW });
            restanteKW = 0;
        }
        conc.tabelaIlumTug.forEach(faixa => {
            if (restanteKW <= 0) return;
            const faixaTamanho = faixa.ate - faixa.de;
            const kwNestaFaixa = Math.min(restanteKW, faixaTamanho);
            const demFaixa = kwNestaFaixa * faixa.fd;
            demandaIlumTugKW += demFaixa;
            memoriaParcelaA.push({
                faixa: `${faixa.de.toFixed(1)} a ${faixa.ate === 999 ? 'acima' : faixa.ate.toFixed(1)} kW`,
                potencia: kwNestaFaixa,
                fd: faixa.fd,
                demanda: demFaixa
            });
            restanteKW -= kwNestaFaixa;
        });

        // Parcelas b (aquecimento/resistivas), c (ar-condicionado) e d (outras cargas)
        let potAquecKW = 0, qtdAparelhosAquec = 0;
        const aparelhosAquec = [];
        let potArCondKW = 0, qtdArCond = 0;
        const aparelhosAr = [];
        let potOutrasKW = 0;
        // Parcela e: recarga de veículos elétricos — cada ponto de recarga à corrente nominal
        // (fator de demanda 1, IEC 60364-7-722.311 / NBR 17019), salvo gerenciamento de carga
        let potVeKW = 0;
        const aparelhosVe = [];

        tues.forEach(pt => {
            const nome = (pt.nome || '').toLowerCase();
            const kw = pt.pot / 1000.0;
            if (ehRecargaVeicular(nome)) {
                potVeKW += kw;
                aparelhosVe.push({ nome: pt.nome, potKW: kw });
            } else if (nome.includes('chuveiro') || nome.includes('torneira') || nome.includes('aquecedor') || nome.includes('boiler') || nome.includes('forno') || nome.includes('cooktop')) {
                potAquecKW += kw;
                qtdAparelhosAquec++;
                aparelhosAquec.push({ nome: pt.nome, potKW: kw });
            } else if (ehArCondicionado(nome)) {
                potArCondKW += kw;
                qtdArCond++;
                aparelhosAr.push({ nome: pt.nome, potKW: kw });
            } else {
                potOutrasKW += kw;
            }
        });

        // Fatores de demanda por quantidade de aparelhos
        const idxAquec = Math.min(qtdAparelhosAquec, conc.fdAquecimento.length) - 1;
        const fdAquec = qtdAparelhosAquec > 0 ? (conc.fdAquecimento[idxAquec] || 0.40) : 0;
        const demandaAquecKW = potAquecKW * fdAquec;

        const idxAr = Math.min(qtdArCond, conc.fdArCond.length) - 1;
        const fdAr = qtdArCond > 0 ? (conc.fdArCond[idxAr] || 0.60) : 0;
        const demandaArKW = potArCondKW * fdAr;

        const demandaOutrasKW = potOutrasKW * FD_OUTRAS_CARGAS;
        const demandaVeKW = potVeKW * FD_RECARGA_VEICULAR;

        // Demanda total
        const demandaTotalKW = demandaIlumTugKW + demandaAquecKW + demandaArKW + demandaOutrasKW + demandaVeKW;
        const cargaInstaladaTotalKW = potIlumTugKW + potAquecKW + potArCondKW + potOutrasKW + potVeKW;
        const fatorDemandaGlobal = cargaInstaladaTotalKW > 0 ? (demandaTotalKW / cargaInstaladaTotalKW) : 0.6;
        const demandaTotalkVA = demandaTotalKW / FATOR_POTENCIA_RESIDENCIAL;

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
            parcelaA: { potKW: potIlumTugKW, demKW: demandaIlumTugKW, memoria: memoriaParcelaA },
            parcelaB: { potKW: potAquecKW, demKW: demandaAquecKW, qtd: qtdAparelhosAquec, fd: fdAquec, itens: aparelhosAquec },
            parcelaC: { potKW: potArCondKW, demKW: demandaArKW, qtd: qtdArCond, fd: fdAr, itens: aparelhosAr },
            parcelaD: { potKW: potOutrasKW, demKW: demandaOutrasKW },
            parcelaE: { potKW: potVeKW, demKW: demandaVeKW, qtd: aparelhosVe.length, fd: FD_RECARGA_VEICULAR, itens: aparelhosVe },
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
            fonteCategorias: categorias.some(c => c.estimada) ? null : (conc.fonteCategorias || null)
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
        // monofásico: ida e volta; equilibrado: neutro sem corrente, queda fase-neutro
        const opQueda = { metodo: p.metodoQueda, isolacao: isolacao.id, fp: FATOR_POTENCIA_RESIDENCIAL, k: sist === 'monofasico' ? 2 : 1 };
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
        izMetodoB1,
        fatorAgrupamento,
        fatorTemperatura,
        izCorrigida,
        secaoProtecao,
        formatarSecao,
        ehCargaResistiva,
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
