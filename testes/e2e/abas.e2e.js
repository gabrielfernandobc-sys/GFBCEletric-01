/* =============================================================================
   Testes de ponta a ponta das abas (js/app/01–17) — npm run test:e2e
   -----------------------------------------------------------------------------
   Cada modelo de Novo Projeto é aberto e percorre todas as abas; o teste exige
   0 erros de JavaScript e 0 circuitos não conformes. Os 4 modelos novos também
   são verificados com a automação incluída (Zigbee e KNX): as TUGs lançadas pela
   aba Automação precisam ganhar circuito.
   ============================================================================= */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { abrirApp, criarTeste } = require('./navegador.js');

const ABAS = ['planta', 'instalacoes', 'visualizacao3d', 'alimentador', 'materiais', 'automacao', 'arquivos', 'duvidas', 'planta'];
const MODELOS_NOVOS = ['casa_popular_2q', 'casa_3q_suite', 'sobrado_3suites', 'apartamento_2q'];

let app;
test.before(async () => { app = await abrirApp(); });
test.after(async () => { if (app) await app.navegador.close(); });
// captura de tela (e rastro no CI) de cada teste que falhar, em testes/e2e/falhas/
const { teste, subteste } = criarTeste(test, () => app);

/** Erros novos desde a última chamada (e esvazia a lista). */
function errosNovos() {
    return app.erros.splice(0, app.erros.length);
}

/** Abre o modelo, passa por todas as abas e gera as pranchas de impressão; devolve um resumo. */
async function percorrerModelo(id, ajuste) {
    return app.pagina.evaluate(({ id, abas, ajuste }) => {
        selecionarTemplateNovoProjeto(id);
        confirmarIniciarNovoProjeto();
        if (ajuste && ajuste.redeTensao && typeof alterarRedeTensao === 'function') alterarRedeTensao(ajuste.redeTensao);
        for (const aba of abas) trocarAba(aba);
        if (typeof gerarPranchasImpressao === 'function') gerarPranchasImpressao();
        if (typeof renderizarMemorialAba6 === 'function') renderizarMemorialAba6();
        const cs = state.circuitosCalculados || [];
        return {
            comodos: state.comodos.length,
            pontos: state.pontosEletricos.length,
            circuitos: cs.length,
            naoConformes: cs.filter(c => !c.conforme).map(c => `C${c.num} ${c.nome}: ${(c.alertas || []).join(' ')}`.slice(0, 200)),
            cabosM: (state.quantitativoCabosPorCor || []).reduce((s, c) => s + (c.metrosTotal || 0), 0)
        };
    }, { id, abas: ABAS, ajuste: ajuste || null });
}

teste('o app abre sem erros de JavaScript', async () => {
    assert.deepEqual(errosNovos(), []);
    const titulo = await app.pagina.title();
    assert.match(titulo, /PRO-EL[ÉE]TRICA/i);
});

teste('todos os modelos de Novo Projeto: todas as abas, 0 erros de JS e 0 circuitos não conformes', async (t) => {
    const ids = await app.pagina.evaluate(() => ModelosProjeto.ORDEM.slice());
    assert.ok(ids.length >= 8, `modelos: ${ids.join(', ')}`);
    for (const id of ids) {
        await subteste(t, id, async () => {
            const r = await percorrerModelo(id);
            assert.deepEqual(errosNovos(), [], `erros de JS em ${id}`);
            assert.deepEqual(r.naoConformes, [], `circuitos não conformes em ${id}`);
            if (id !== 'em_branco') {
                assert.ok(r.comodos > 0 && r.pontos > 0 && r.circuitos > 0, JSON.stringify(r));
                assert.ok(r.cabosM > 0, 'quantitativo de cabos vazio');
            }
        });
    }
});

for (const tecnologia of ['zigbee', 'knx']) {
    teste(`modelos novos com a automação incluída (${tecnologia}): TUGs lançadas ganham circuito`, async (t) => {
        for (const id of MODELOS_NOVOS) {
            await subteste(t, id, async () => {
                const r = await app.pagina.evaluate(({ id, tecnologia, abas }) => {
                    selecionarTemplateNovoProjeto(id);
                    confirmarIniciarNovoProjeto();
                    trocarAba('automacao');
                    alterarAutomacao('nivel', 'completo');
                    alterarAutomacao('tecnologia', tecnologia);
                    alterarAutomacao('incluir', true);
                    const antes = calcularAutomacao().alimentacao;
                    const sugeridos = antes.sugestoes.length;
                    lancarPontosAlimentacaoAutomacao();
                    const depois = calcularAutomacao().alimentacao;
                    for (const aba of abas) trocarAba(aba);
                    const lancadas = state.pontosEletricos.filter(p => p.origemAutomacao);
                    const mapa = (state.unifilar && state.unifilar.porPonto) || {};
                    const cs = state.circuitosCalculados || [];
                    const nums = new Set(cs.map(c => c.num));
                    return {
                        sugeridos,
                        lancadas: lancadas.length,
                        semCircuito: lancadas.filter(p => !nums.has(mapa[p.id])).map(p => p.nome),
                        semPonto: depois.semPonto,
                        circuitosAutomacao: cs.filter(c => /automa|rack|nobreak/i.test(c.nome)).length,
                        naoConformes: cs.filter(c => !c.conforme).map(c => `C${c.num} ${c.nome}: ${(c.alertas || []).join(' ')}`.slice(0, 200))
                    };
                }, { id, tecnologia, abas: ABAS });
                assert.deepEqual(errosNovos(), [], `erros de JS em ${id}/${tecnologia}`);
                assert.ok(r.sugeridos > 0, `nenhum ponto sugerido em ${id}`);
                assert.equal(r.lancadas, r.sugeridos);
                assert.deepEqual(r.semCircuito, [], 'TUG lançada sem circuito');
                assert.equal(r.semPonto, 0);
                assert.ok(r.circuitosAutomacao > 0, 'circuito da automação ausente');
                assert.deepEqual(r.naoConformes, []);
            });
        }
    });
}

teste('rede 220/380 V: todos os modelos sem erros, sem circuitos não conformes e sem pontos em 127 V', async (t) => {
    const ids = await app.pagina.evaluate(() => ModelosProjeto.ORDEM.slice());
    try {
        for (const id of ids) {
            await subteste(t, id, async () => {
                const r = await percorrerModelo(id, { redeTensao: '220/380' });
                const extra = await app.pagina.evaluate(() => ({
                    rede: redeAtivaProjeto().id,
                    tensoes127: state.pontosEletricos.filter(p => Number(p.tensao) === 127).map(p => p.nome),
                    circuitos127: (state.circuitosCalculados || []).filter(c => Number(c.tensao) === 127).map(c => c.nome),
                    tue2P220: (state.circuitosCalculados || []).filter(c => c.tipo === 'TUE' && Number(c.tensao) === 220 && c.polos !== '1P').map(c => c.nome),
                    opcoes: Array.from(document.getElementById('selModalPontoTensao').options).map(o => o.value)
                }));
                assert.deepEqual(errosNovos(), [], `erros de JS em ${id}`);
                assert.deepEqual(r.naoConformes, [], `circuitos não conformes em ${id}`);
                assert.equal(extra.rede, '220/380');
                assert.deepEqual(extra.tensoes127, []);
                assert.deepEqual(extra.circuitos127, []);
                assert.deepEqual(extra.tue2P220, [], 'aparelho de 220 V deve ser F+N na rede 220/380 V');
                assert.deepEqual(extra.opcoes, ['220', '380', '380-3F']);
            });
        }
        await subteste(t, 'volta para 127/220 V e queda detalhada com EPR', async () => {
            const r = await app.pagina.evaluate(() => {
                selecionarTemplateNovoProjeto('casa_3q_suite'); confirmarIniciarNovoProjeto();
                alterarRedeTensao('127/220');
                alterarMetodoQueda('detalhado'); alterarIsolacaoCabos('epr');
                for (const aba of ['alimentador', 'materiais', 'duvidas']) trocarAba(aba);
                if (typeof gerarPranchasImpressao === 'function') gerarPranchasImpressao();
                const cs = state.circuitosCalculados || [];
                const res = {
                    tugs: [...new Set(state.pontosEletricos.filter(p => p.tipo === 'TUG').map(p => p.tensao))],
                    metodos: [...new Set(cs.map(c => c.metodoQueda))],
                    naoConformes: cs.filter(c => !c.conforme).map(c => c.nome),
                    memorial: /método detalhado/.test(document.getElementById('lblGuiaMetodoQueda').textContent),
                    cabo: (state.quantitativoMateriaisDetalhado || []).some(m => /0,6\/1 kV/.test(m.item))
                };
                alterarMetodoQueda('simplificado'); alterarIsolacaoCabos('pvc');
                return res;
            });
            assert.deepEqual(errosNovos(), []);
            assert.deepEqual(r.tugs, [127]);
            assert.deepEqual(r.metodos, ['detalhado']);
            assert.deepEqual(r.naoConformes, []);
            assert.ok(r.memorial, 'memorial não mostra o método detalhado');
            assert.ok(r.cabo, 'orçamento sem o cabo 0,6/1 kV');
        });
    } finally {
        await app.pagina.evaluate(() => alterarRedeTensao('127/220'));
        errosNovos();
    }
});

teste('automação na rede 220/380 V com tomada compartilhada e distância de 2 m', async () => {
    try {
        const r = await app.pagina.evaluate((abas) => {
            selecionarTemplateNovoProjeto('casa_3q_suite'); confirmarIniciarNovoProjeto();
            alterarRedeTensao('220/380');
            trocarAba('automacao');
            alterarAutomacao('nivel', 'completo'); alterarAutomacao('tecnologia', 'zigbee'); alterarAutomacao('incluir', true);
            const sozinha = calcularAutomacao().alimentacao.sugestoes.length;
            alterarAutomacao('compartilharTomada', true); alterarAutomacao('distanciaMaxTug', '2');
            const al = calcularAutomacao().alimentacao;
            const regrasNaTela = !!document.getElementById('inpDistanciaMaxTugAut') && document.getElementById('chkCompartilharTomadaAut').checked;
            lancarPontosAlimentacaoAutomacao();
            for (const aba of abas) trocarAba(aba);
            const depois = calcularAutomacao().alimentacao;
            const cs = state.circuitosCalculados || [];
            const rack = cs.find(c => /rack/i.test(c.nome));
            const lancadas = state.pontosEletricos.filter(p => p.origemAutomacao);
            const mapa = (state.unifilar && state.unifilar.porPonto) || {};
            const res = {
                sozinha, compartilhada: al.sugestoes.length, regras: al.regras, regrasNaTela, semPonto: depois.semPonto,
                tensoesLancadas: [...new Set(lancadas.map(p => p.tensao))],
                semCircuito: lancadas.filter(p => !cs.some(c => c.num === mapa[p.id])).length,
                rack: rack ? `${rack.tensao} ${rack.polos}` : null,
                naoConformes: cs.filter(c => !c.conforme).map(c => c.nome)
            };
            alterarAutomacao('compartilharTomada', false); alterarAutomacao('distanciaMaxTug', '1.5');
            return res;
        }, ABAS);
        assert.deepEqual(errosNovos(), []);
        assert.ok(r.regrasNaTela, 'controles das regras ausentes na aba');
        assert.deepEqual(r.regras, { distanciaMaxTugM: 2, compartilharTomada: true, maxPorTomada: 2 });
        assert.ok(r.compartilhada <= r.sozinha, JSON.stringify(r));
        assert.equal(r.semPonto, 0);
        assert.deepEqual(r.tensoesLancadas, [220]);
        assert.equal(r.semCircuito, 0);
        assert.equal(r.rack, '220 1P');
        assert.deepEqual(r.naoConformes, []);
    } finally {
        await app.pagina.evaluate(() => alterarRedeTensao('127/220'));
        errosNovos();
    }
});

teste('cálculo determinístico: o primeiro cálculo de um projeto novo, o recálculo e o zoom dão as mesmas metragens', async (t) => {
    const ids = await app.pagina.evaluate(() => ModelosProjeto.ORDEM.filter(id => id !== 'em_branco'));
    for (const id of ids) {
        await subteste(t, id, async () => {
            const r = await app.pagina.evaluate((id) => {
                const foto = () => {
                    trocarAba('materiais');
                    return JSON.stringify({
                        circ: (state.circuitosCalculados || []).map(c => [c.rota, c.distanciaCritica, c.deltaVPct.toFixed(4), c.cabo, c.disj]),
                        cabos: (state.quantitativoCabosPorCor || []).reduce((s, c) => s + c.metrosProjeto, 0).toFixed(2),
                        alim: state.alimentadorNBR && [state.alimentadorNBR.comprimento, state.alimentadorNBR.secao]
                    });
                };
                selecionarTemplateNovoProjeto(id); confirmarIniciarNovoProjeto();
                const primeiro = foto();
                atualizarTudo(); const recalculo = foto();
                ajustarZoomCad(1.7); ajustarZoomCad(0.63); ajustarZoomCad(1.37); atualizarTudo(); const zoom = foto();
                resetarZoomCad(); atualizarTudo(); const reset = foto();
                return { primeiro, recalculo, zoom, reset };
            }, id);
            assert.deepEqual(errosNovos(), []);
            assert.equal(r.recalculo, r.primeiro, 'recálculo diferente do primeiro cálculo');
            assert.equal(r.zoom, r.primeiro, 'metragens mudaram com o zoom');
            assert.equal(r.reset, r.primeiro, 'metragens mudaram ao reenquadrar');
        });
    }
});

teste('padrão de entrada: o disjuntor geral cobre a corrente de demanda em todos os modelos', async (t) => {
    // CEMIG: fatores e categorias conferidos com a ND-5.1 (a CPFL usa valores de referência — ver o fim do teste)
    const ids = await app.pagina.evaluate(() => { state.concessionariaId = 'cemig'; return ModelosProjeto.ORDEM.slice(); });
    for (const id of ids) {
        await subteste(t, id, async () => {
            const r = await app.pagina.evaluate((id) => {
                state.concessionariaId = 'cemig';
                selecionarTemplateNovoProjeto(id); confirmarIniciarNovoProjeto(); trocarAba('alimentador');
                const d = dadosUltimaDemandaCalculada, a = state.alimentadorNBR;
                const res = { ib: a.ib, disj: parseInt(d.categoriaAtend.disj, 10), alertas: a.alertas, migrou: d.migrouSistema,
                    botao: !!document.querySelector('#lblNotaAlimentadorNBR button') };
                if (d.migrouSistema) {
                    aplicarSistemaDaCategoria(); trocarAba('alimentador');
                    res.depois = { sistema: state.alimentacaoExterna.sistema, categoria: dadosUltimaDemandaCalculada.sistemaCategoria,
                        migrou: dadosUltimaDemandaCalculada.migrouSistema, naoConformes: (state.circuitosCalculados || []).filter(c => !c.conforme).length };
                }
                return res;
            }, id);
            assert.deepEqual(errosNovos(), []);
            assert.ok(Math.round(r.ib * 100) / 100 <= r.disj, `Ib ${r.ib} A > ${r.disj} A`);
            assert.deepEqual(r.alertas, []);
            assert.equal(r.botao, r.migrou, 'botão de mudar o sistema');
            if (r.migrou) {
                assert.equal(r.depois.sistema, r.depois.categoria);
                assert.equal(r.depois.migrou, false);
                assert.equal(r.depois.naoConformes, 0);
            }
        });
    }
    // com valores de referência (CPFL: fatores da região e categorias de referência), a casa grande passa da
    // maior categoria: o app não esconde — mostra a maior categoria e a pendência para consultar a distribuidora
    const cpfl = await app.pagina.evaluate(() => {
        state.concessionariaId = 'cpfl';
        selecionarTemplateNovoProjeto('sobrado_3suites'); confirmarIniciarNovoProjeto(); trocarAba('alimentador');
        const d = dadosUltimaDemandaCalculada;
        return { excede: d.excedeCategorias, pend: coletarPendenciasProjeto().filter(p => p.nivel === 'erro').map(p => p.titulo) };
    });
    if (cpfl.excede) assert.ok(cpfl.pend.includes('Demanda acima da maior categoria da distribuidora'), cpfl.pend.join(' | '));
    assert.deepEqual(errosNovos(), []);
});

teste('zoom na planta: Ctrl + roda centrado no cursor, sem zoom da página, limites, enquadrar e cliques precisos', async () => {
    const p = app.pagina;
    await p.evaluate(() => {
        selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
        trocarAba('planta');
        document.getElementById('cadCanvas').scrollIntoView({ block: 'center' });
        enquadrarPlantaCad();
        window.__rodas = [];
        document.addEventListener('wheel', e => window.__rodas.push({ ctrl: e.ctrlKey, cancelado: e.defaultPrevented }), { passive: true });
    });
    // centro de um cômodo (coordenadas da tela) e do QDT, e a escala atual
    const medir = () => p.evaluate(() => {
        const c = document.getElementById('cadCanvas');
        const r = c.getBoundingClientRect();
        const kx = r.width / larguraLogicaCanvas(c), ky = r.height / alturaLogicaCanvas(c);
        const cm = state.comodos.find(x => x.pavimentoId === state.pavimentoAtivoId);
        const q = state.qdtPos;
        return {
            escala: state.escala, zoomPagina: window.visualViewport ? window.visualViewport.scale : 1, dpr: window.devicePixelRatio,
            comodo: { x: r.left + (cm.x + cm.largura * state.escala / 2) * kx, y: r.top + (cm.y + cm.comprimento * state.escala / 2) * ky },
            qdt: { x: r.left + (q.x + q.w / 2) * kx, y: r.top + (q.y + q.h / 2) * ky, borda: r.left + (q.x + q.w) * kx },
            limites: limitesZoomCad(), canvas: { x: r.left, y: r.top, w: r.width, h: r.height }
        };
    });
    const ultimaRoda = () => p.evaluate(() => window.__rodas[window.__rodas.length - 1]);
    const rodaComCtrl = async (x, y, dy, vezes) => {
        await p.mouse.move(x, y);
        await p.keyboard.down('Control');
        for (let i = 0; i < (vezes || 1); i++) await p.mouse.wheel(0, dy);
        await p.keyboard.up('Control');
        await p.evaluate(() => new Promise(r => requestAnimationFrame(() => r())));
    };
    const perto = (a, b, tol, msg) => assert.ok(Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol, `${msg}: ${JSON.stringify(a)} × ${JSON.stringify(b)}`);

    // Ctrl + roda sobre a planta: aproxima mantendo o ponto sob o cursor, e a página não amplia
    const a = await medir();
    await rodaComCtrl(a.comodo.x, a.comodo.y, -200);
    const b = await medir();
    assert.ok(b.escala > a.escala * 1.1, `aproximou: ${a.escala} → ${b.escala}`);
    perto(b.comodo, a.comodo, 0.6, 'o centro do cômodo sob o cursor ficou parado');
    assert.deepEqual(await ultimaRoda(), { ctrl: true, cancelado: true }, 'o zoom da página foi bloqueado só aqui');
    assert.deepEqual([b.zoomPagina, b.dpr], [a.zoomPagina, a.dpr]);
    // pinça do touchpad = Ctrl + roda em passos pequenos: zoom suave, no mesmo ponto
    await rodaComCtrl(b.comodo.x, b.comodo.y, -4, 10);
    const pinca = await medir();
    assert.ok(pinca.escala > b.escala && pinca.escala < b.escala * 1.12, `pinça suave: ${b.escala} → ${pinca.escala}`);
    perto(pinca.comodo, b.comodo, 0.6, 'pinça do touchpad no mesmo ponto');
    // afastar
    await rodaComCtrl(b.comodo.x, b.comodo.y, 200);
    const c = await medir();
    assert.ok(c.escala < pinca.escala, 'afastou');
    perto(c.comodo, a.comodo, 0.6, 'afastar também mantém o ponto');

    // sem Ctrl a roda continua como antes (nada de zoom); com Ctrl fora da planta, a planta não muda
    await p.mouse.move(c.comodo.x, c.comodo.y);
    await p.mouse.wheel(0, -200);
    await p.evaluate(() => window.scrollTo(0, window.scrollY));
    const semCtrl = await p.evaluate(() => ({ escala: state.escala, roda: window.__rodas[window.__rodas.length - 1] }));
    assert.equal(semCtrl.escala, c.escala);
    assert.deepEqual(semCtrl.roda, { ctrl: false, cancelado: false });
    await p.evaluate(() => { document.getElementById('cadCanvas').scrollIntoView({ block: 'center' }); });
    const fora = await p.evaluate(() => { const h = document.querySelector('header') || document.body; const r = h.getBoundingClientRect(); return { x: r.left + 20, y: Math.max(5, r.top + 10) }; });
    const antesFora = (await medir()).escala;
    await rodaComCtrl(fora.x, fora.y, -200);
    assert.equal((await medir()).escala, antesFora, 'Ctrl + roda fora da planta não mexe no zoom da planta');
    assert.equal((await ultimaRoda()).cancelado, false, 'fora da planta o navegador continua livre');

    // limites: o máximo (90 px/m) e o mínimo, sem perder o ponto sob o cursor
    const d = await medir();
    await rodaComCtrl(d.comodo.x, d.comodo.y, -500, 30);
    const max = await medir();
    assert.equal(max.escala, 90);
    perto(max.comodo, d.comodo, 0.6, 'no limite máximo o ponto continua parado');
    await rodaComCtrl(max.comodo.x, max.comodo.y, 500, 40);
    const min = await medir();
    assert.equal(min.escala, min.limites.minimo);
    assert.ok(min.limites.minimo >= 2 && min.limites.minimo <= 15);
    assert.equal(await p.evaluate(() => { ajustarZoomCad(1000); const e = state.escala; ajustarZoomCad(0.0001); return [e, state.escala === limitesZoomCad().minimo]; }).then(v => v.join()), '90,true');

    // enquadrar: a planta inteira dentro do canvas
    const quadro = await p.evaluate(() => {
        document.getElementById('btnEnquadrarCad').click();
        const cx = caixaConteudoProjeto(), c = document.getElementById('cadCanvas');
        return { cx, w: larguraLogicaCanvas(c), h: alturaLogicaCanvas(c), escala: state.escala, limites: limitesZoomCad() };
    });
    assert.ok(quadro.cx.minX >= 0 && quadro.cx.minY >= 0 && quadro.cx.maxX <= quadro.w && quadro.cx.maxY <= quadro.h, JSON.stringify(quadro));
    assert.ok(quadro.escala >= quadro.limites.minimo && quadro.escala <= 90);

    // clique preciso em qualquer zoom: o QDT é "pego" 2 px dentro da borda e não 2 px fora
    for (const dy of [-500, 500]) {
        const e0 = await medir();
        await rodaComCtrl(e0.qdt.x, e0.qdt.y, dy, 30);
        const e1 = await medir();
        for (const [dx, esperado] of [[-2, 'qdt'], [2, null]]) {
            await p.mouse.move(e1.qdt.borda + dx, e1.qdt.y);
            await p.mouse.down();
            const pegou = await p.evaluate(() => (state.arrastando && state.arrastando.tipo) || null);
            await p.mouse.up();
            // fora do QDT o clique cai no que está embaixo (o cômodo), nunca no QDT
            if (esperado) assert.equal(pegou, esperado, `escala ${e1.escala}, dentro da borda do QDT`);
            else assert.notEqual(pegou, 'qdt', `escala ${e1.escala}, fora da borda do QDT`);
        }
    }
    await p.evaluate(() => resetarZoomCad());
    assert.deepEqual(errosNovos(), []);
});

teste('zoom no celular: pinça com dois dedos amplia a planta (não a página), arrasto com dois dedos move e um dedo não dá zoom', async () => {
    const cel = await abrirApp({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
        const p = cel.pagina;
        await p.evaluate(() => {
            selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
            trocarAba('planta');
            document.getElementById('cadCanvas').scrollIntoView({ block: 'center' });
            enquadrarPlantaCad();
            window.__toques = [];
            document.addEventListener('touchmove', e => window.__toques.push(e.defaultPrevented), { passive: true });
        });
        const cdp = await cel.contexto.newCDPSession(p);
        const toque = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((t, i) => ({ x: t.x, y: t.y, id: i, radiusX: 2, radiusY: 2, force: 1 })) });
        const medir = () => p.evaluate(() => {
            const c = document.getElementById('cadCanvas');
            const r = c.getBoundingClientRect();
            const kx = r.width / larguraLogicaCanvas(c), ky = r.height / alturaLogicaCanvas(c);
            const cm = state.comodos.find(x => x.pavimentoId === state.pavimentoAtivoId);
            return { escala: state.escala, zoomPagina: window.visualViewport.scale, toque: getComputedStyle(c).touchAction,
                centro: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
                comodo: { x: r.left + (cm.x + cm.largura * state.escala / 2) * kx, y: r.top + (cm.y + cm.comprimento * state.escala / 2) * ky } };
        });
        const a = await medir();
        assert.equal(a.toque, 'none', 'o canvas não deixa o navegador tratar os gestos');
        // pinça: dois dedos se afastando em volta do centro do canvas
        const m = a.centro;
        await toque('touchStart', [{ x: m.x - 30, y: m.y }, { x: m.x + 30, y: m.y }]);
        for (let i = 1; i <= 8; i++) await toque('touchMove', [{ x: m.x - 30 - i * 6, y: m.y }, { x: m.x + 30 + i * 6, y: m.y }]);
        await toque('touchEnd', []);
        const b = await medir();
        const razao = b.escala / a.escala;
        assert.ok(razao > 2 && razao < 2.8, `pinça ampliou a planta ${razao.toFixed(2)}×`);
        assert.equal(b.zoomPagina, 1, 'a página não foi ampliada');
        assert.ok((await p.evaluate(() => window.__toques)).every(Boolean), 'todos os toques na planta foram tratados pelo app');
        // centrada entre os dedos: o centro do cômodo se afasta do meio dos dedos na mesma razão
        const esperado = { x: m.x + (a.comodo.x - m.x) * razao, y: m.y + (a.comodo.y - m.y) * razao };
        assert.ok(Math.abs(b.comodo.x - esperado.x) < 3 && Math.abs(b.comodo.y - esperado.y) < 3, `${JSON.stringify(b.comodo)} × ${JSON.stringify(esperado)}`);
        // arrasto com dois dedos: move a planta sem mudar o zoom
        await toque('touchStart', [{ x: m.x - 40, y: m.y }, { x: m.x + 40, y: m.y }]);
        for (let i = 1; i <= 5; i++) await toque('touchMove', [{ x: m.x - 40 + i * 8, y: m.y + i * 4 }, { x: m.x + 40 + i * 8, y: m.y + i * 4 }]);
        await toque('touchEnd', []);
        const c = await medir();
        assert.equal(c.escala, b.escala);
        assert.ok(Math.abs(c.comodo.x - b.comodo.x - 40) < 2 && Math.abs(c.comodo.y - b.comodo.y - 20) < 2, `moveu ${c.comodo.x - b.comodo.x}, ${c.comodo.y - b.comodo.y}`);
        // um dedo: continua sendo toque de desenho/seleção (sem zoom nem página ampliada)
        await toque('touchStart', [{ x: m.x, y: m.y + 150 }]);
        await toque('touchMove', [{ x: m.x + 5, y: m.y + 152 }]);
        await toque('touchEnd', []);
        const d = await medir();
        assert.deepEqual([d.escala, d.zoomPagina], [c.escala, 1]);
        assert.deepEqual(cel.erros, []);
    } finally {
        await cel.navegador.close();
    }
});

teste('celular (390 px): nenhum controle passa da largura da tela fora das áreas com rolagem', async () => {
    const pagina = app.pagina;
    const tamanho = pagina.viewportSize();
    await pagina.setViewportSize({ width: 390, height: 844 });
    try {
        const r = await pagina.evaluate(() => {
            selecionarTemplateNovoProjeto('casa_3q_suite'); confirmarIniciarNovoProjeto();
            const rolavel = el => {
                for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
                    const ox = getComputedStyle(p).overflowX;
                    if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth) return true;
                }
                return false;
            };
            const res = {};
            for (const aba of ['planta', 'instalacoes', 'alimentador', 'materiais', 'automacao', 'duvidas']) {
                trocarAba(aba);
                if (aba === 'automacao') alterarAutomacao('incluir', true);
                const fora = [...document.querySelectorAll(`#tab-${aba} select, #tab-${aba} input, #tab-${aba} button`)]
                    .filter(e => e.offsetParent && e.getBoundingClientRect().right > window.innerWidth + 1 && !rolavel(e))
                    .map(e => e.id || (e.textContent || '').trim().slice(0, 30) || e.tagName);
                res[aba] = { pagina: document.documentElement.scrollWidth <= window.innerWidth, fora };
            }
            return res;
        });
        assert.deepEqual(errosNovos(), []);
        for (const [aba, v] of Object.entries(r)) {
            assert.ok(v.pagina, `${aba}: página com rolagem horizontal`);
            assert.deepEqual(v.fora, [], `${aba}: controles fora da tela`);
        }
    } finally {
        await pagina.setViewportSize(tamanho);
    }
});

teste('orçamento: com isolação EPR/XLPE os cabos são 0,6/1 kV com preço próprio', async () => {
    const r = await app.pagina.evaluate(() => {
        selecionarTemplateNovoProjeto('casa_3q_suite'); confirmarIniciarNovoProjeto();
        const custoCabos = () => {
            trocarAba('materiais');
            const cabos = (state.quantitativoMateriaisDetalhado || []).filter(m => m.categoriaId === 'condutores');
            return { custo: cabos.reduce((s, m) => s + m.qtdTotal * m.precoUnit, 0), nomes: [...new Set(cabos.map(m => /0,6\/1 kV/.test(m.item) ? 'epr' : (/750V/.test(m.item) ? 'pvc' : 'outro')))] };
        };
        const pvc = custoCabos();
        alterarIsolacaoCabos('epr');
        const epr = custoCabos();
        const precoEpr25 = obterPrecoCaboMetro('2.5');
        alterarIsolacaoCabos('pvc');
        const volta = custoCabos();
        return { pvc, epr, volta, precoEpr25, precoPvc25: obterPrecoCaboMetro('2.5') };
    });
    assert.deepEqual(errosNovos(), []);
    assert.deepEqual(r.pvc.nomes, ['pvc']);
    assert.deepEqual(r.epr.nomes, ['epr']);
    assert.ok(r.precoEpr25 > r.precoPvc25 * 1.3, `${r.precoEpr25} × ${r.precoPvc25}`);
    assert.ok(r.epr.custo > r.pvc.custo * 1.2, `EPR R$ ${r.epr.custo.toFixed(2)} × PVC R$ ${r.pvc.custo.toFixed(2)}`);
    assert.ok(Math.abs(r.volta.custo - r.pvc.custo) < 0.01);
});

teste('novo projeto: distribuidora e rede escolhidas no modal, com a rede sugerida pela distribuidora', async () => {
    try {
        const r = await app.pagina.evaluate(() => {
            const selC = () => document.getElementById('selNovoProjetoConcessionaria');
            const selR = () => document.getElementById('selNovoProjetoRede');
            abrirModalNovoProjeto();
            const inicio = { conc: selC().value, rede: selR().value, opcoes: selC().options.length };
            // Celesc só atende 220/380 V: a rede é sugerida ao trocar a distribuidora
            selC().value = 'celesc'; aoTrocarConcessionariaNovoProjeto();
            const sugerida = selR().value;
            selecionarTemplateNovoProjeto('casa_popular_2q');
            confirmarIniciarNovoProjeto();
            const criado = { conc: state.concessionariaId, rede: redeAtivaProjeto().id, premissas: document.getElementById('selRedeTensao').value,
                tugs: [...new Set(state.pontosEletricos.filter(p => p.tipo === 'TUG').map(p => p.tensao))], modalFechado: document.getElementById('modalNovoProjeto').classList.contains('hidden') };
            // CPFL só atende 127/220 V: rede incompatível gera aviso no modal e botão no quadro
            abrirModalNovoProjeto();
            selC().value = 'cpfl'; selR().value = '220/380'; atualizarDicaRedeNovoProjeto();
            const aviso = /confirme com a distribuidora/.test(document.getElementById('lblDicaRedeNovoProjeto').textContent);
            confirmarIniciarNovoProjeto();
            trocarAba('alimentador');
            const botao = [...document.querySelectorAll('#lblNotaAlimentadorNBR button')].find(b => /Usar a rede 127\/220/.test(b.textContent));
            if (botao) botao.click();
            return { inicio, sugerida, criado, aviso, botao: !!botao, depois: redeAtivaProjeto().id };
        });
        assert.deepEqual(errosNovos(), []);
        assert.ok(r.inicio.opcoes >= 10);
        assert.equal(r.inicio.rede, '127/220');
        assert.equal(r.sugerida, '220/380');
        assert.deepEqual(r.criado, { conc: 'celesc', rede: '220/380', premissas: '220/380', tugs: [220], modalFechado: true });
        assert.ok(r.aviso, 'aviso de rede incompatível no modal');
        assert.ok(r.botao, 'botão "Usar a rede 127/220 V" no quadro');
        assert.equal(r.depois, '127/220');
    } finally {
        await app.pagina.evaluate(() => { state.concessionariaId = 'cpfl'; alterarRedeTensao('127/220'); });
        errosNovos();
    }
});

teste('fatores de demanda: UF sugere a distribuidora, fonte de cada fator no memorial, na prancha e nas pendências', async () => {
    const fs = require('fs');
    try {
        const r = await app.pagina.evaluate(() => {
            const selU = () => document.getElementById('selNovoProjetoUf');
            const selC = () => document.getElementById('selNovoProjetoConcessionaria');
            const selR = () => document.getElementById('selNovoProjetoRede');
            abrirModalNovoProjeto();
            const ufs = [...selU().querySelectorAll('optgroup')].map(g => g.label);
            const sugestoes = {};
            for (const uf of ['BA', 'MG', 'SC', 'CE', 'SP']) { selU().value = uf; aoTrocarUfNovoProjeto(); sugestoes[uf] = [selC().value, selR().value]; }
            // a UF sugere; o usuário confirma ou troca (SP → sugere CPFL; escolhe a Neoenergia Elektro)
            selU().value = 'BA'; aoTrocarUfNovoProjeto();
            const dica = document.getElementById('lblDicaRedeNovoProjeto').textContent.replace(/\s+/g, ' ');
            const grupos = [...selC().querySelectorAll('optgroup')].map(g => g.label);
            selecionarTemplateNovoProjeto('casa_popular_2q');
            confirmarIniciarNovoProjeto();
            const bahia = { uf: state.ufProjeto, conc: state.concessionariaId, rede: redeAtivaProjeto().id };
            atualizarTabelas();
            abrirModalMemoriaDemanda();
            const memoria = document.getElementById('conteudoMemoriaDemanda').textContent.replace(/\s+/g, ' ');
            const selos = [...document.querySelectorAll('#conteudoMemoriaDemanda .selo-origem-fator')].map(e => e.dataset.origem);
            fecharModalMemoriaDemanda();
            gerarPranchasImpressao();
            const prancha = (document.querySelector('#containerPranchasImpressaoCompleta .demanda-prancha') || {}).textContent || '';
            const pendNeo = coletarPendenciasProjeto().map(p => p.titulo);
            // CPFL em SP: sem PDF, referência regional do Sudeste (CEMIG ND-5.1), marcada como referência
            state.concessionariaId = 'cpfl'; state.ufProjeto = 'SP'; atualizarTabelas();
            gerarPranchasImpressao();
            const pranchaCpfl = (document.querySelector('#containerPranchasImpressaoCompleta .demanda-prancha') || {}).textContent || '';
            const pendCpfl = coletarPendenciasProjeto().filter(p => /Fatores de demanda/.test(p.titulo)).map(p => p.detalhe);
            abrirModalConcessionaria();
            const lista = document.getElementById('gridConcessionarias').textContent.replace(/\s+/g, ' ');
            fecharModalConcessionaria();
            return { ufs, sugestoes, dica, grupos, bahia, memoria, selos, prancha, pendNeo, pranchaCpfl, pendCpfl, lista };
        });
        assert.deepEqual(errosNovos(), []);
        assert.deepEqual(r.ufs, ['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul']);
        assert.deepEqual(r.sugestoes, { BA: ['neoenergia', '127/220'], MG: ['cemig', '127/220'], SC: ['celesc', '220/380'], CE: ['enel_ce', '220/380'], SP: ['cpfl', '127/220'] });
        assert.match(r.dica, /Sugerida para BA — confirme.*Fatores de demanda: norma conferida \(Neoenergia DIS-NOR-030\)/);
        assert.equal(r.grupos[0], 'Atendem BA');
        assert.deepEqual(r.bahia, { uf: 'BA', conc: 'neoenergia', rede: '127/220' });
        assert.match(r.memoria, /Fatores de demanda: Neoenergia DIS-NOR-030, Tabela 6/);
        assert.match(r.memoria, /Tabela 6, pág\. 58 — conferida em 29\/11\/2026/);
        assert.ok(r.selos.includes('norma'));
        assert.match(r.prancha, /DEMANDA PROVÁVEL: \d+,\d{2} kVA — NEOENERGIA.*Fatores de demanda: Neoenergia DIS-NOR-030, Tabela 6/);
        assert.ok(!r.pendNeo.includes('Fatores de demanda não conferidos com a norma'), r.pendNeo.join(' | '));
        assert.match(r.pranchaCpfl, /Fatores de demanda: valor de referência — confira com a norma da concessionária\./);
        assert.equal(r.pendCpfl.length, 1);
        assert.match(r.pendCpfl[0], /CPFL Energia \/ RGE sem conferência no PDF da norma \(valores de referência regional \(Sudeste\)\): Iluminação e tomadas/);
        assert.match(r.lista, /Grupo: CPFL Energia.*Fatores de demanda: referência regional \(Sudeste\) — CEMIG ND-5\.1/);
        // memorial .docx: tabela com a fonte de cada fator
        const p = app.pagina;
        await p.evaluate(() => { state.concessionariaId = 'neoenergia'; state.ufProjeto = 'BA'; atualizarTabelas(); });
        const [docx] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => { exportarMemorialDocx(); })]);
        const doc = lerZipArmazenado(fs.readFileSync(await docx.path()))['word/document.xml'].toString('utf8');
        assert.match(doc, /Fonte do fator/);
        assert.match(doc, /Neoenergia DIS-NOR-030 \(rev\. 04, aprovada em 11\/07\/2023\), Tabela 6, pág\. 58/);
        assert.match(doc, /Fatores de demanda: Neoenergia DIS-NOR-030/);
    } finally {
        await app.pagina.evaluate(() => { state.concessionariaId = 'cpfl'; state.ufProjeto = null; alterarRedeTensao('127/220'); atualizarTabelas(); });
        errosNovos();
    }
});

teste('rede: volta exata para 127/220 V e TUG de 220 V com circuito próprio', async () => {
    try {
        const r = await app.pagina.evaluate(() => {
            selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
            alterarRedeTensao('127/220');
            const coz = state.comodos.find(c => /cozinha/i.test(c.nome));
            const torneira = { id: 'pt_torneira_teste', tipo: 'TUE', nome: 'Torneira Elétrica Cozinha 127V', pot: 4500, tensao: 127, altura: 'media', x: coz.x + 20, y: coz.y + 20, comodoId: coz.id, pavimentoId: coz.pavimentoId };
            const editada = Object.assign({}, torneira, { id: 'pt_torneira_editada', x: coz.x + 40 });
            state.pontosEletricos.push(torneira, editada);
            // TUG de 220 V pelo modal de edição do ponto
            const tug = state.pontosEletricos.find(p => p.tipo === 'TUG' && p.comodoId === coz.id);
            abrirModalPontoEdicao(tug);
            document.getElementById('selModalPontoTensao').value = '220';
            document.getElementById('formPontoEletrico').requestSubmit();
            const circTug = () => (state.circuitosCalculados || []).find(c => c.escopo && c.escopo.grupo === 'tug220:' + tug.id);
            const mapa = () => state.unifilar.porPonto[tug.id];
            const c1 = circTug();
            const r127 = { tomada220: !!tug.tomada220, tensao: tug.tensao, circ: c1 ? `${c1.polos} ${c1.tensao} ${c1.conforme}` : null, mapeado: !!c1 && mapa() === c1.num };
            alterarRedeTensao('220/380');
            const pE = state.pontosEletricos.find(p => p.id === 'pt_torneira_editada');
            pE.pot = 5000;                                      // editada na rede 220/380 V
            atualizarTudo();
            const r380 = { torneira: `${torneira.nome} ${torneira.tensao}`, tugTensao: tug.tensao, circTug: !!circTug(),
                tugNoGrupo: (state.circuitosCalculados || []).some(c => c.tipo === 'TUG' && c.polos === '1P' && c.num === mapa()) };
            alterarRedeTensao('127/220');
            const c2 = circTug();
            const volta = { torneira: `${torneira.nome} ${torneira.tensao} ${torneira.pot}`, editada: `${pE.nome} ${pE.tensao} ${pE.pot}`, tug: `${tug.tensao} ${!!tug.tomada220}`,
                circ: c2 ? `${c2.polos} ${c2.tensao}` : null, semRegistro: !torneira.conversaoRede && !pE.conversaoRede,
                naoConformes: (state.circuitosCalculados || []).filter(c => !c.conforme).map(c => c.nome) };
            return { r127, r380, volta };
        });
        assert.deepEqual(errosNovos(), []);
        assert.deepEqual(r.r127, { tomada220: true, tensao: 220, circ: '2P 220 true', mapeado: true });
        assert.deepEqual(r.r380, { torneira: 'Torneira Elétrica Cozinha 220V 220', tugTensao: 220, circTug: false, tugNoGrupo: true });
        assert.equal(r.volta.torneira, 'Torneira Elétrica Cozinha 127V 127 4500');        // volta exata
        assert.equal(r.volta.editada, 'Torneira Elétrica Cozinha 220V 220 5000');         // editada: não volta
        assert.equal(r.volta.tug, '220 true');
        assert.equal(r.volta.circ, '2P 220');
        assert.ok(r.volta.semRegistro);
        assert.deepEqual(r.volta.naoConformes, []);
    } finally {
        await app.pagina.evaluate(() => alterarRedeTensao('127/220'));
        errosNovos();
    }
});

teste('pendências: o painel junta os avisos do projeto e as ações resolvem', async () => {
    const r = await app.pagina.evaluate(() => {
        // só erros e avisos (as informações, como o lembrete de cópia de segurança, não contam no botão)
        const resumo = () => (state.pendenciasProjeto || []).filter(p => p.nivel !== 'info').map(p => `${p.nivel}:${p.titulo}`);
        selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
        const comCpfl = resumo();                       // CPFL ainda não conferida com a norma oficial: aviso
        // CEMIG: categorias conferidas com a ND-5.1 (sem o aviso de valores de referência)
        const usarCemig = () => { state.concessionariaId = 'cemig'; atualizarTabelas(); };
        usarCemig();
        const limpo = { lista: resumo(), botao: document.getElementById('btnPendenciasProjeto').textContent.trim() };
        selecionarTemplateNovoProjeto('casa_3q_suite'); confirmarIniciarNovoProjeto(); usarCemig();
        trocarAba('automacao'); alterarAutomacao('nivel', 'completo'); alterarAutomacao('incluir', true); trocarAba('planta');
        const antes = resumo();
        abrirPainelPendencias();
        const modalAberto = !document.getElementById('modalPendencias').classList.contains('hidden');
        const botoesAcao = [...document.querySelectorAll('#listaPendenciasProjeto button')].map(b => b.textContent.trim());
        // resolve pelas ações do próprio painel
        [...document.querySelectorAll('#listaPendenciasProjeto button')].find(b => /Mudar para trifásico/.test(b.textContent)).click();
        [...document.querySelectorAll('#listaPendenciasProjeto button')].find(b => /^Lançar/.test(b.textContent.trim())).click();
        const depois = resumo();
        [...document.querySelectorAll('#listaPendenciasProjeto button')].find(b => /Abrir/.test(b.textContent) ) ;
        irParaPendencia('alimentador');
        const fechado = document.getElementById('modalPendencias').classList.contains('hidden');
        const resultado = { comCpfl, limpo, antes, modalAberto, botoesAcao, depois, fechado, aba: document.body.dataset.aba, botaoDepois: document.getElementById('btnPendenciasProjeto').textContent.trim() };
        state.concessionariaId = 'cpfl'; atualizarTabelas();
        return resultado;
    });
    assert.deepEqual(errosNovos(), []);
    assert.deepEqual(r.comCpfl, ['aviso:Padrão de entrada com valores de referência', 'aviso:Fatores de demanda não conferidos com a norma']);
    assert.deepEqual(r.limpo.lista, []);
    assert.equal(r.limpo.botao, 'Sem pendências');
    assert.ok(r.antes.some(p => /^aviso:Padrão de entrada precisa ser trifásico/.test(p)), r.antes.join(' | '));
    assert.ok(r.antes.some(p => /^aviso:\d+ dispositivo\(s\) da automação sem ponto/.test(p)), r.antes.join(' | '));
    assert.ok(r.modalAberto);
    assert.ok(r.botoesAcao.some(b => /Mudar para trifásico/.test(b)) && r.botoesAcao.some(b => /^Lançar/.test(b)));
    assert.deepEqual(r.depois.filter(p => !p.startsWith('info:')), [], r.depois.join(' | '));
    assert.ok(r.fechado);
    assert.equal(r.aba, 'alimentador');
    assert.equal(r.botaoDepois, 'Sem pendências');
});

teste('Neoenergia na rede 220/380 V: categorias oficiais (DIS-NOR-030) em todos os modelos', async (t) => {
    const ids = await app.pagina.evaluate(() => ModelosProjeto.ORDEM.filter(id => id !== 'em_branco'));
    try {
        for (const id of ids) {
            await subteste(t, id, async () => {
                const r = await app.pagina.evaluate((id) => {
                    selecionarTemplateNovoProjeto(id); confirmarIniciarNovoProjeto();
                    state.concessionariaId = 'neoenergia'; alterarRedeTensao('220/380');
                    if (dadosUltimaDemandaCalculada.migrouSistema) aplicarSistemaDaCategoria();
                    trocarAba('alimentador');
                    const d = dadosUltimaDemandaCalculada;
                    return { cat: d.categoriaAtend.id, estimada: d.categoriasEstimadas, nota: document.getElementById('lblNotaAlimentadorNBR').textContent,
                        erros: (state.pendenciasProjeto || []).filter(p => p.nivel === 'erro').map(p => p.titulo + ': ' + p.detalhe) };
                }, id);
                assert.deepEqual(errosNovos(), []);
                assert.match(r.cat, /^(M2|M3|T5|T6|T7|T8)$/);
                assert.equal(r.estimada, false);
                assert.match(r.nota, /DIS-NOR-030/);
                assert.deepEqual(r.erros, []);
            });
        }
    } finally {
        await app.pagina.evaluate(() => { state.concessionariaId = 'cpfl'; alterarRedeTensao('127/220'); });
        errosNovos();
    }
});

teste('salvamento: projeto grande com 30 pontos de restauração fica todo gravado e o "salvo" é verdadeiro', async () => {
    const r = await app.pagina.evaluate(async () => {
        selecionarTemplateNovoProjeto('sobrado_3suites'); confirmarIniciarNovoProjeto();
        const c0 = JSON.parse(JSON.stringify(state.comodos)), p0 = JSON.parse(JSON.stringify(state.pontosEletricos));
        for (let k = 1; k <= 3; k++) {
            const dx = k * 16 * state.escala;
            c0.forEach(c => state.comodos.push(Object.assign({}, c, { id: c.id * 10 + k, x: c.x + dx, nome: c.nome + ' ' + k })));
            p0.forEach(pt => state.pontosEletricos.push(Object.assign({}, pt, { id: pt.id + '_' + k, x: pt.x + dx, comodoId: pt.comodoId * 10 + k })));
        }
        atualizarTudo();
        await ArmazenamentoProjetos.aguardarGravacoes();          // gravações dos testes anteriores
        const toasts = [];
        const original = window.mostrarNotificacaoToast;
        window.mostrarNotificacaoToast = (m, t) => { if (/Teste \d+|NÃO foi salvo/.test(m)) toasts.push(t); };
        const gravacoes = [];
        for (let i = 0; i < 30; i++) { state.pontosEletricos[0].x += 1; gravacoes.push(salvarPontoRapido('Teste ' + i)); }
        const resultados = await Promise.allSettled(gravacoes);
        state.projetoAtual.nome = 'Projeto grande gravado';
        await salvarProjetoSilencioso();
        await ArmazenamentoProjetos.aguardarGravacoes();
        window.mostrarNotificacaoToast = original;
        // relê do IndexedDB (não da cópia em memória)
        const db = await new Promise((res, rej) => { const q = indexedDB.open('proeletrica', 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
        const ler = chave => new Promise(res => { const q = db.transaction('chaves').objectStore('chaves').get(chave); q.onsuccess = () => res(q.result); });
        const ck = JSON.parse(await ler('proeletrica_checkpoints_' + state.projetoAtual.id) || '[]');
        const estados = await Promise.all(ck.map(c => ler('proeletrica_checkpoint_estado_' + c.id)));
        const ativo = JSON.parse(await ler('proeletrica_projeto_ativo') || '{}');
        db.close();
        return {
            ok: resultados.filter(x => x.status === 'fulfilled').length, gravadosNoBanco: ck.length, nomes: ck.slice(0, 2).map(c => c.nome),
            estadosGravados: estados.filter(Boolean).length, indiceKB: Math.round(JSON.stringify(ck).length / 1024),
            sucesso: toasts.filter(t => t === 'sucesso').length, erro: toasts.filter(t => t === 'erro').length,
            ativoNome: ativo.nome, indicador: document.getElementById('txtStatusSalvamento').textContent, backend: ArmazenamentoProjetos.estado().backend,
            localStorageMB: (JSON.stringify(Object.assign({}, localStorage)).length / 1048576)
        };
    });
    assert.deepEqual(errosNovos(), []);
    assert.equal(r.backend, 'indexeddb');
    assert.equal(r.ok, 30);
    assert.equal(r.gravadosNoBanco, 30);
    assert.equal(r.estadosGravados, 30);
    assert.ok(r.indiceKB < 20, `índice de ${r.indiceKB} KB`);          // o índice não carrega os 30 estados
    assert.deepEqual(r.nomes, ['Teste 29', 'Teste 28']);
    assert.equal(r.sucesso, 30);
    assert.equal(r.erro, 0);
    assert.equal(r.ativoNome, 'Projeto grande gravado');
    assert.match(r.indicador, /^Salvo às/);
    assert.ok(r.localStorageMB < 0.1, `localStorage com ${r.localStorageMB} MB`);   // projetos não vão mais para o localStorage
});

teste('salvamento: falha de gravação aparece no aviso, no topo e nas pendências — e some quando volta a gravar', async () => {
    const r = await app.pagina.evaluate(async () => {
        selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
        await ArmazenamentoProjetos.aguardarGravacoes();
        await new Promise(r => setTimeout(r, 50));
        const toasts = [];
        const original = window.mostrarNotificacaoToast;
        window.mostrarNotificacaoToast = (m, t) => toasts.push(`${t}: ${m}`);
        const bom = ArmazenamentoProjetos._backend();
        ArmazenamentoProjetos._trocarBackend({ nome: 'indexeddb', carregarTudo: async () => new Map(), remover: async () => {},
            gravar: async () => { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } });
        const ck = await salvarPontoRapido('Vai falhar').then(() => 'ok', () => 'falhou');
        const auto = await salvarProjetoSilencioso().then(() => 'ok', () => 'falhou');
        await salvarProjetoSilencioso().catch(() => {});           // segunda falha seguida: sem novo aviso
        renderizarPendencias();
        const durante = {
            ck, auto, indicador: document.getElementById('txtStatusSalvamento').textContent,
            pendencia: (state.pendenciasProjeto || []).find(p => p.nivel === 'erro' && /não está sendo salvo/.test(p.titulo)),
            botao: document.getElementById('btnPendenciasProjeto').textContent.trim(),
            listaSemOPonto: !listaCheckpointsProjeto().some(c => c.nome === 'Vai falhar'),
            avisos: toasts.filter(t => /^erro: .*NÃO foi salvo/.test(t)).length
        };
        ArmazenamentoProjetos._trocarBackend(bom);
        await salvarProjetoSilencioso();
        await ArmazenamentoProjetos.aguardarGravacoes();
        renderizarPendencias();
        window.mostrarNotificacaoToast = original;
        return { durante, depois: { indicador: document.getElementById('txtStatusSalvamento').textContent, falha: ArmazenamentoProjetos.estado().falha,
            pendencia: (state.pendenciasProjeto || []).some(p => /não está sendo salvo/.test(p.titulo)) } };
    });
    assert.deepEqual(errosNovos(), []);
    assert.equal(r.durante.ck, 'falhou');
    assert.equal(r.durante.auto, 'falhou');
    assert.match(r.durante.indicador, /^Não salvo: Armazenamento do navegador cheio/);
    assert.ok(r.durante.pendencia, 'pendência de erro ausente');
    assert.equal(r.durante.pendencia.acao.chamada, 'exportarArquivoProjeto()');
    assert.match(r.durante.botao, /pendência/);
    assert.ok(r.durante.listaSemOPonto, 'ponto que não foi gravado continua na lista');
    assert.equal(r.durante.avisos, 2);                                 // ponto de restauração + 1º salvamento automático
    assert.match(r.depois.indicador, /^Salvo às/);
    assert.equal(r.depois.falha, null);
    assert.equal(r.depois.pendencia, false);
});

test('salvamento: projetos do formato antigo (localStorage) migram para o IndexedDB na abertura', async () => {
    // um projeto de verdade no formato antigo, montado no app aberto
    const legado = await app.pagina.evaluate(() => {
        selecionarTemplateNovoProjeto('apartamento_2q'); confirmarIniciarNovoProjeto();
        state.projetoAtual.nome = 'Apartamento do formato antigo';
        const estado = exportarSnapshotEstado();
        const id = state.projetoAtual.id;
        const ckpts = [{ id: 'ckpt_1', projetoId: id, nome: 'Antes da reforma', dataHora: '01/11/2026 10:00:00', timestamp: 1, resumo: { pavimentos: 1, comodos: estado.comodos.length, pontos: estado.pontosEletricos.length, potenciaKva: '1.00' }, estado }];
        return {
            id,
            dados: {
                proeletrica_projeto_ativo: JSON.stringify({ id, nome: 'Apartamento do formato antigo', timestamp: Date.now(), estado }),
                proeletrica_projetos: JSON.stringify([{ id, nome: 'Apartamento do formato antigo', template: 'apartamento_2q', dataCriacao: '2026-11-01T10:00:00Z', ultimaModificacao: '2026-11-01T10:00:00Z', resumo: { pavimentos: 1, comodos: 9, pontos: 50, potenciaKva: '1.00' }, estado }]),
                ['proeletrica_checkpoints_' + id]: JSON.stringify(ckpts),
                proeletrica_checkpoints_recente: JSON.stringify(ckpts),
                proeletrica_tema: 'dark'
            }
        };
    });
    const outro = await abrirApp(undefined, { localStorageInicial: legado.dados });
    try {
        const r = await outro.pagina.evaluate(async (id) => {
            await ArmazenamentoProjetos.aguardarGravacoes();
            const indice = JSON.parse(ArmazenamentoProjetos.getItem('proeletrica_projetos'));
            return {
                nome: state.projetoAtual.nome, comodos: state.comodos.length,
                migradas: ArmazenamentoProjetos.estado().migradas,
                checkpoints: listaCheckpointsProjeto().map(c => c.nome),
                indiceSemEstado: indice.every(p => !p.estado),
                estadoSeparado: !!ArmazenamentoProjetos.getItem('proeletrica_projeto_estado_' + id),
                recenteRemovido: ArmazenamentoProjetos.getItem('proeletrica_checkpoints_recente') === null,
                localStorage: Object.keys(localStorage).filter(k => k.startsWith('proeletrica_')).sort()
            };
        }, legado.id);
        assert.deepEqual(outro.erros, []);
        assert.equal(r.nome, 'Apartamento do formato antigo');
        assert.ok(r.comodos > 0);
        assert.equal(r.migradas, 4);
        assert.deepEqual(r.checkpoints, ['Antes da reforma']);
        assert.ok(r.estadoSeparado);
        assert.ok(r.recenteRemovido);
        assert.deepEqual(r.localStorage, ['proeletrica_aceite_termos', 'proeletrica_maior_data', 'proeletrica_tema', 'proeletrica_tour_visto', 'proeletrica_versao_vista']);   // só preferências ficam no localStorage
        // o projeto salvo abre a partir do estado separado
        const aberto = await outro.pagina.evaluate((id) => {
            renderizarListaProjetosSalvos();
            const original = window.confirm; window.confirm = () => true;
            selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
            carregarProjetoSalvo(id);
            window.confirm = original;
            return state.projetoAtual.nome;
        }, legado.id);
        assert.equal(aberto, 'Apartamento do formato antigo');
        assert.deepEqual(outro.erros, []);
    } finally {
        await outro.navegador.close();
        errosNovos();
    }
});

test('termos: na primeira abertura o app pede o aceite e só fecha aceitando', async () => {
    const novo = await abrirApp(undefined, { semAceiteTermos: true });
    try {
        const r = await novo.pagina.evaluate(() => {
            const modal = document.getElementById('modalTermosUso');
            const antes = { aberto: !modal.classList.contains('hidden'), botaoFechar: !document.getElementById('btnFecharTermos').classList.contains('hidden'),
                aceitarDesabilitado: document.getElementById('btnAceitarTermos').disabled, secoes: document.querySelectorAll('#corpoTermosUso section').length };
            fecharTermosUso();                                   // sem aceitar, não fecha
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
            const continuaAberto = !modal.classList.contains('hidden');
            const chk = document.getElementById('chkAceiteTermos');
            chk.checked = true; chk.dispatchEvent(new Event('change'));
            document.getElementById('btnAceitarTermos').click();
            return { antes, continuaAberto, depois: !modal.classList.contains('hidden'), aceite: JSON.parse(localStorage.getItem(Termos.CHAVE_ACEITE)) };
        });
        assert.deepEqual(novo.erros, []);
        assert.deepEqual(r.antes, { aberto: true, botaoFechar: false, aceitarDesabilitado: true, secoes: require('../../js/termos.js').SECOES.length });
        assert.ok(r.continuaAberto);
        assert.equal(r.depois, false);
        assert.equal(r.aceite.versao, await novo.pagina.evaluate(() => Termos.VERSAO_TERMOS));
        // na próxima abertura não pede de novo; o menu reabre os termos só para leitura
        await novo.pagina.reload();
        await novo.pagina.waitForFunction('window.appPronto === true');
        const reaberto = await novo.pagina.evaluate(() => {
            const fechadoNaAbertura = document.getElementById('modalTermosUso').classList.contains('hidden');
            abrirTermosUso(false);
            const leitura = { aberto: !document.getElementById('modalTermosUso').classList.contains('hidden'), aceiteVisivel: !document.getElementById('blocoAceiteTermos').classList.contains('hidden') };
            fecharTermosUso();
            return { fechadoNaAbertura, leitura, fechou: document.getElementById('modalTermosUso').classList.contains('hidden') };
        });
        assert.deepEqual(reaberto, { fechadoNaAbertura: true, leitura: { aberto: true, aceiteVisivel: false }, fechou: true });
    } finally {
        await novo.navegador.close();
    }
});

teste('pranchas: sem responsável técnico saem como estudo preliminar; com nome e registro, assinadas', async () => {
    const r = await app.pagina.evaluate(async () => {
        selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
        state.projetoAtual.responsavel = { nome: '', registro: '', documento: '' };
        await ArmazenamentoProjetos.removeItem('proeletrica_perfil_responsavel');
        const pranchas = () => {
            gerarPranchasImpressao();
            const c = document.getElementById('containerPranchasImpressaoCompleta');
            return { folhas: c.querySelectorAll('.folha-prancha-abnt').length, marcas: c.querySelectorAll('.marca-estudo-preliminar').length,
                carimbo: c.querySelector('.carimbo-tecnico').textContent.replace(/\s+/g, ' ').trim(), aviso: !!c.querySelector('.aviso-prancha'),
                eng: /Eng\. Eletricista Responsável/.test(c.textContent) };
        };
        const sem = pranchas();
        abrirModalImpressaoPDF();
        const avisoModal = document.getElementById('lblAvisoResponsavelPdf').textContent;
        alterarResponsavelProjeto('nome', 'Ana Souza');
        alterarResponsavelProjeto('registro', 'CREA-MG 123456');
        alterarResponsavelProjeto('documento', 'ART nº 1420260001234');
        const avisoModalOk = document.getElementById('lblAvisoResponsavelPdf').textContent;
        fecharModalImpressaoPDF();
        const com = pranchas();
        // próximo projeto: nome e registro lembrados, ART não (é de cada obra)
        selecionarTemplateNovoProjeto('apartamento_2q'); confirmarIniciarNovoProjeto();
        abrirModalImpressaoPDF();
        const prox = { nome: document.getElementById('txtPdfResponsavelNome').value, registro: document.getElementById('txtPdfResponsavelRegistro').value,
            documento: document.getElementById('txtPdfResponsavelDocumento').value, obra: document.getElementById('txtPdfNomeObra').value };
        fecharModalImpressaoPDF();
        return { sem, avisoModal, avisoModalOk, com, prox, nomeProjeto: state.projetoAtual.nome };
    });
    assert.deepEqual(errosNovos(), []);
    assert.equal(r.sem.folhas, 7);          // planta, elétrica, implantação, 3D, quadro, materiais e memorial
    assert.equal(r.sem.marcas, 7);
    assert.match(r.sem.carimbo, /RESP\. TÉCNICO: não informado — estudo preliminar/);
    assert.match(r.sem.carimbo, /FOLHA: 01 \/ 07/);
    assert.ok(r.sem.aviso);
    assert.equal(r.sem.eng, false);                                          // o nome genérico não aparece mais
    assert.match(r.avisoModal, /ESTUDO PRELIMINAR/);
    assert.match(r.avisoModalOk, /assinadas por Ana Souza — CREA-MG 123456/);
    assert.equal(r.com.marcas, 0);
    assert.match(r.com.carimbo, /Ana Souza — CREA-MG 123456\s*ART\/TRT: ART nº 1420260001234/);
    assert.deepEqual(r.prox, { nome: 'Ana Souza', registro: 'CREA-MG 123456', documento: '', obra: r.nomeProjeto });
});

teste('servidor local no modo rede: o app pede o PIN uma vez e repete a chamada com ele', async () => {
    const pedidos = [];
    await app.pagina.route('**/api/projetos', rota => {
        const cab = rota.request().headers();
        const pin = cab['x-proeletrica-pin'];
        pedidos.push(pin || null);
        if (cab['x-proeletrica-app'] !== '1') return rota.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ sucesso: false, erro: 'Pedido de fora do app recusado.' }) });
        if (pin !== '482913') return rota.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ sucesso: false, erro: 'PIN necessário para acessar os projetos pela rede.', precisaPin: true }) });
        return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sucesso: true, projetos: [{ arquivo: 'Obra.proeletrica', nome: 'Obra do celular', tamanho_bytes: 1000, modificado_em: '29/11/2026 10:00:00', timestamp: 1, resumo: {} }], pasta: 'projetos' }) });
    });
    try {
        const r = await app.pagina.evaluate(async () => {
            const pedidosPrompt = [];
            const original = window.prompt;
            window.prompt = msg => { pedidosPrompt.push(msg); return '482913'; };
            try { sessionStorage.removeItem('proeletrica_pin_servidor'); } catch (e) {}
            const resp = await fetchServidorLocal('/api/projetos');
            const dados = await resp.json();
            const segunda = await (await fetchServidorLocal('/api/projetos')).json();   // já com o PIN da sessão
            window.prompt = original;
            sessionStorage.removeItem('proeletrica_pin_servidor');
            return { status: resp.status, nome: dados.projetos[0].nome, segunda: segunda.sucesso, prompts: pedidosPrompt.length, mensagem: pedidosPrompt[0] };
        });
        // o navegador registra a resposta 401 no console: é o próprio fluxo do PIN
        assert.deepEqual(errosNovos().filter(e => !/status of 401/.test(e)), []);
        assert.equal(r.status, 200);
        assert.equal(r.nome, 'Obra do celular');
        assert.ok(r.segunda);
        assert.equal(r.prompts, 1);                                        // pede uma vez por sessão
        assert.match(r.mensagem, /PIN/);
        assert.deepEqual(pedidos, [null, '482913', '482913']);
    } finally {
        await app.pagina.unroute('**/api/projetos');
    }
});

teste('arquivo de projeto adulterado não executa código (data:, entidades HTML e barra invertida)', async () => {
    const r = await app.pagina.evaluate(async () => {
        window.__xss = 0;
        const ativo = state.pavimentoAtivoId;
        const comodo = (id, nome) => ({ id, nome, pavimentoId: ativo, x: 60, y: 60, largura: 3, comprimento: 3, area: 9, perimetro: 12, tipo: 'sala' });
        const snapshot = JSON.parse(JSON.stringify(exportarSnapshotEstado()));
        snapshot.comodos = [
            comodo('c1', 'data:<img src=x onerror="window.__xss=1">'),   // texto começando com data: (zero clique)
            comodo('&#39;);window.__xss=2;//', 'Sala')                    // entidade que vira aspa dentro do onclick
        ];
        restaurarSnapshotEstado(snapshot);
        trocarAba('instalacoes');
        await new Promise(ok => setTimeout(ok, 300));
        document.querySelectorAll('#listaComodos [onclick*="toggleFixarComodos"]').forEach(b => b.click());
        // barra invertida: em f('a\', 'b') ela juntaria os dois argumentos e o resto viraria código
        const div = document.createElement('div');
        div.innerHTML = `<button onclick="togglePavimentoUnidade('${textoSeguro('\\')}', '${textoSeguro(');window.__xss=3;//')}', false)">x</button>`;
        document.body.appendChild(div);
        try { div.querySelector('button').click(); } catch (e) { /* só importa se o código injetado rodou */ }
        div.remove();
        // chave __proto__ num JSON de projeto não muda o protótipo do objeto restaurado
        const limpo = sanitizarTextosProfundo(JSON.parse('{"a":1,"__proto__":{"poluido":true}}'));
        return {
            xss: window.__xss, nome: state.comodos[0].nome, botoes: document.querySelectorAll('#listaComodos [onclick*="toggleFixarComodos"]').length,
            prototipo: Object.getPrototypeOf(limpo) === Object.prototype && limpo.poluido === undefined,
            imagem: textoSeguro('data:image/png;base64,iVBORw0KGgo=')
        };
    });
    errosNovos();
    assert.equal(r.xss, 0, 'nenhum código do arquivo executou');
    assert.equal(r.botoes, 2, 'os botões dos dois cômodos foram clicados');
    assert.ok(!r.nome.includes('<'), 'o nome que começava com data: também é tratado');
    assert.ok(r.prototipo);
    assert.equal(r.imagem, 'data:image/png;base64,iVBORw0KGgo=', 'imagem em data URL base64 continua intacta');
    await app.pagina.evaluate(() => { selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto(); });
    errosNovos();
});

teste('sobre e suporte: versão, licenças, registro de erros e relatório (sem o projeto, salvo se pedido)', async () => {
    const pagina = app.pagina;
    const r = await pagina.evaluate(async () => {
        localStorage.removeItem('proeletrica_registro_erros');
        setTimeout(() => { throw new Error('erro de teste do registro'); });
        Promise.reject(new Error('promessa de teste'));
        await new Promise(res => setTimeout(res, 100));
        abrirSobre();
        const corpo = document.getElementById('corpoSobre').textContent.replace(/\s+/g, ' ');
        return {
            aberto: !document.getElementById('modalSobre').classList.contains('hidden'),
            versao: corpo.includes('Versão ' + Produto.VERSAO_APP),
            licencas: document.querySelectorAll('#corpoSobre tbody tr').length,
            erros: obterRegistroErros().map(e => e.mensagem),
            contagem: document.getElementById('lblContagemErrosSobre').textContent,
            neo: /DIS-NOR-030/.test(corpo)
        };
    });
    // os dois erros provocados de propósito também chegam ao registro do teste
    assert.deepEqual(errosNovos().filter(e => !/erro de teste do registro|promessa de teste/.test(e)), []);
    assert.ok(r.aberto && r.versao && r.neo);
    assert.equal(r.licencas, 4);
    assert.deepEqual(r.erros, ['Uncaught Error: erro de teste do registro', 'Promessa rejeitada: promessa de teste']);
    assert.equal(r.contagem, '2');
    // relatório sem o projeto
    const [download] = await Promise.all([pagina.waitForEvent('download'), pagina.evaluate(() => baixarRelatorioSuporte())]);
    const fs = require('fs');
    const rel = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    assert.equal(rel.versao, await pagina.evaluate(() => Produto.VERSAO_APP));
    assert.equal(rel.erros.length, 2);
    assert.equal(rel.projeto, undefined);
    assert.ok(rel.ambiente.navegador);
    // com o projeto marcado
    const [download2] = await Promise.all([pagina.waitForEvent('download'), pagina.evaluate(() => {
        document.getElementById('chkRelatorioIncluirProjeto').checked = true;
        document.getElementById('txtRelatorioDescricao').value = 'Teste do relatório';
        return baixarRelatorioSuporte();
    })]);
    const rel2 = JSON.parse(fs.readFileSync(await download2.path(), 'utf8'));
    assert.ok(rel2.projeto && rel2.projeto.estado && rel2.projeto.estado.comodos.length > 0);
    assert.equal(rel2.descricao, 'Teste do relatório');
    const limpo = await pagina.evaluate(() => { limparRegistroErros(); fecharSobre(); return obterRegistroErros().length; });
    assert.equal(limpo, 0);
    assert.deepEqual(errosNovos(), []);
});

teste('carga inicial: three.js e SheetJS só quando usados (pranchas com a maquete, aba 3D e Excel com a cópia local)', async () => {
    const novo = await abrirApp();
    try {
        const p = novo.pagina;
        const inicio = await p.evaluate(() => ({
            three: typeof THREE, xlsx: typeof XLSX, estado: Bibliotecas.estado(),
            scripts: [...document.scripts].map(s => s.getAttribute('src') || '').filter(s => /three|Orbit|xlsx/.test(s))
        }));
        assert.deepEqual(inicio, { three: 'undefined', xlsx: 'undefined', estado: { three: 'não carregada', xlsx: 'não carregada' }, scripts: [] });

        // imprimir todas as pranchas carrega o motor 3D antes de montar a prancha 03
        const impressao = await p.evaluate(async () => {
            selecionarTemplateNovoProjeto('casa_3q_suite'); confirmarIniciarNovoProjeto();
            const imprimirOriginal = window.print;
            let impressoes = 0;
            window.print = () => { impressoes++; };
            await imprimirPranchas(null);
            await new Promise(r => setTimeout(r, 400));
            window.print = imprimirOriginal;
            const folha3d = document.querySelector('#containerPranchasImpressaoCompleta .folha-prancha-abnt[data-aba="visualizacao3d"]');
            const img = folha3d && folha3d.querySelector('img');
            const temWebGL = !!document.createElement('canvas').getContext('webgl');
            return { impressoes, three: typeof THREE, orbit: typeof THREE !== 'undefined' && !!THREE.OrbitControls, temWebGL,
                img: img ? img.getAttribute('src').slice(0, 22) : null, tamanhoImg: img ? img.getAttribute('src').length : 0,
                malhas: state.meshGroup3d ? state.meshGroup3d.children.length : 0 };
        });
        assert.equal(impressao.impressoes, 1);
        assert.equal(impressao.three, 'object');
        assert.ok(impressao.orbit);
        if (impressao.temWebGL) {
            assert.equal(impressao.img, 'data:image/png;base64,');
            assert.ok(impressao.tamanhoImg > 5000, 'imagem da maquete vazia');
            assert.ok(impressao.malhas > 10, 'cena 3D montada');
        }

        // a aba 3D usa o motor já carregado (o script não é injetado de novo)
        const aba3d = await p.evaluate(async () => {
            trocarAba('visualizacao3d');
            await new Promise(r => setTimeout(r, 300));
            const r = { scripts: [...document.scripts].filter(s => /three\.min/.test(s.getAttribute('src') || '')).length, cena: !!state.scene3d };
            trocarAba('planta');
            return r;
        });
        assert.deepEqual(aba3d, { scripts: 1, cena: true });

        // Excel sem a cópia local e sem internet para a CDN reserva: aviso amigável, sem exceção
        await p.route('**/libs/xlsx.full.min.js', r => r.abort('failed'));
        const semArquivo = await p.evaluate(async () => {
            exportarParaExcel();
            for (let i = 0; i < 50 && !/Não foi possível carregar o módulo do Excel/.test(document.body.textContent); i++) await new Promise(r => setTimeout(r, 100));
            return { aviso: /Não foi possível carregar o módulo do Excel/.test(document.body.textContent), xlsx: typeof XLSX, estado: Bibliotecas.estado().xlsx };
        });
        await p.unroute('**/libs/xlsx.full.min.js');
        assert.deepEqual(semArquivo, { aviso: true, xlsx: 'undefined', estado: 'não carregada' });
        // só a falha provocada (o arquivo local bloqueado de propósito) chega ao registro do teste
        assert.deepEqual(novo.erros.splice(0).filter(e => !/xlsx\.full\.min\.js/.test(e)), []);

        // com a cópia local (libs/xlsx.full.min.js, SheetJS 0.20.2): planilha de verdade, com todas as abas
        const fs = require('fs');
        const [download] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => exportarParaExcel())]);
        assert.equal(download.suggestedFilename(), 'Projeto_Eletrico_Casa_terrea_3_quartos_com_suite_e_garagem.xlsx');
        const bytes = fs.readFileSync(await download.path());
        assert.equal(bytes.subarray(0, 2).toString('latin1'), 'PK', 'o .xlsx é um arquivo zip');
        const planilha = await p.evaluate(b64 => {
            const wb = XLSX.read(b64, { type: 'base64' });
            return { versao: XLSX.version, abas: wb.SheetNames, linhasQuadro: XLSX.utils.sheet_to_json(wb.Sheets['Quadro de Circuitos'], { header: 1 }).length,
                scripts: [...document.scripts].map(s => s.getAttribute('src') || '').filter(s => /xlsx/.test(s)) };
        }, bytes.toString('base64'));
        assert.equal(planilha.versao, '0.20.2');
        for (const aba of ['Resumo Geral', 'Quadro de Circuitos', 'Quantitativo de Materiais', 'Cabos por Seção e Cor']) assert.ok(planilha.abas.includes(aba), aba);
        assert.ok(planilha.linhasQuadro > 5, 'quadro de circuitos sem linhas');
        assert.deepEqual(planilha.scripts, ['libs/xlsx.full.min.js'], 'a CDN reserva não deveria ser usada');
        assert.deepEqual(novo.erros, []);
    } finally {
        await novo.navegador.close();
    }
});

/** Lê as entradas de um ZIP "armazenado" (o .docx do app): { nome: Buffer }. */
function lerZipArmazenado(bytes) {
    const b = Buffer.from(bytes);
    const fim = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    const total = b.readUInt16LE(fim + 10);
    let pos = b.readUInt32LE(fim + 16);
    const arquivos = {};
    for (let i = 0; i < total; i++) {
        const tam = b.readUInt32LE(pos + 24), nl = b.readUInt16LE(pos + 28), off = b.readUInt32LE(pos + 42);
        const nome = b.toString('utf8', pos + 46, pos + 46 + nl);
        const ini = off + 30 + b.readUInt16LE(off + 26);
        arquivos[nome] = b.subarray(ini, ini + tam);
        pos += 46 + nl;
    }
    return arquivos;
}

teste('escritório: logotipo, empresa e CNPJ nas pranchas, na planilha e no memorial em Word', async () => {
    const fs = require('fs');
    const p = app.pagina;
    // logotipo PNG de 300×100 gerado no próprio navegador
    const png = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 100; const x = c.getContext('2d'); x.fillStyle = '#b91c1c'; x.fillRect(0, 0, 300, 100); x.fillStyle = '#fff'; x.fillText('SILVA', 20, 60); return c.toDataURL('image/png').split(',')[1]; });
    await p.evaluate(async () => {
        selecionarTemplateNovoProjeto('casa_3q_suite'); confirmarIniciarNovoProjeto();
        await ArmazenamentoProjetos.removeItem('proeletrica_perfil_escritorio');
        abrirDadosEscritorio();
    });
    const [escolha] = await Promise.all([p.waitForEvent('filechooser'), p.click('label:has(#inputLogoEscritorio)')]);
    await escolha.setFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await p.waitForSelector('#imgLogoEscritorio');
    const r = await p.evaluate(async () => {
        alterarCampoEscritorio('nomeEmpresa', 'Silva Instalações Elétricas');
        alterarCampoEscritorio('documento', '11222333000181');
        alterarCampoEscritorio('telefone', '(31) 99999-0000');
        alterarResponsavelPadrao('nome', 'Ana Souza');
        alterarResponsavelPadrao('registro', 'CREA-MG 123456');
        await ArmazenamentoProjetos.aguardarGravacoes();
        renderizarDadosEscritorio();
        const validacao = document.getElementById('lblValidacaoDocumentoEscritorio').textContent;
        fecharDadosEscritorio();
        gerarPranchasImpressao();
        const folhas = document.querySelectorAll('#containerPranchasImpressaoCompleta .folha-prancha-abnt');
        const perfil = obterPerfilEscritorio();
        return { perfil: { nome: perfil.nomeEmpresa, doc: perfil.documento, larg: perfil.logoLargura, alt: perfil.logoAltura, logo: (perfil.logo || '').slice(0, 22) }, validacao,
            logosNasFolhas: [...folhas].filter(f => f.querySelector('img[src^="data:image/png"]') && /Silva Instalações Elétricas/.test(f.textContent)).length, folhas: folhas.length,
            carimbo: folhas[0].querySelector('.carimbo-tecnico').textContent.replace(/\s+/g, ' '), marcas: document.querySelectorAll('.marca-estudo-preliminar').length };
    });
    assert.deepEqual(r.perfil, { nome: 'Silva Instalações Elétricas', doc: '11.222.333/0001-81', larg: 300, alt: 100, logo: 'data:image/png;base64,' });
    assert.match(r.validacao, /CNPJ válido/);
    assert.equal(r.logosNasFolhas, r.folhas);
    assert.match(r.carimbo, /RESP\. TÉCNICO: Ana Souza — CREA-MG 123456\s*EMPRESA: Silva Instalações Elétricas — 11\.222\.333\/0001-81 — \(31\) 99999-0000/);
    assert.equal(r.marcas, 0);

    // memorial em Word
    const [baixado] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => exportarMemorialDocx())]);
    assert.match(baixado.suggestedFilename(), /^Memorial_Casa_terrea_3_quartos.*\.docx$/);
    const zip = lerZipArmazenado(fs.readFileSync(await baixado.path()));
    assert.ok(zip['word/media/imagem1.png'], 'logotipo no memorial');
    const doc = zip['word/document.xml'].toString('utf8');
    const texto = doc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const trecho of ['MEMORIAL DESCRITIVO E DE CÁLCULO', 'Silva Instalações Elétricas', 'Ana Souza — CREA-MG 123456', '6. Quadro de circuitos', '7. Quantitativo de materiais', 'Parcela', 'NR-10']) assert.ok(texto.includes(trecho), trecho);
    const circuitos = await p.evaluate(() => state.circuitosCalculados.length);
    const tabelaCircuitos = doc.split('6. Quadro de circuitos')[1].split('</w:tbl>')[0];
    assert.equal((tabelaCircuitos.match(/<w:tr>/g) || []).length, circuitos + 1, 'uma linha por circuito + cabeçalho');

    // planilha: empresa no resumo
    const [xlsx] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => exportarParaExcel())]);
    const resumo = await p.evaluate(b64 => { const wb = XLSX.read(b64, { type: 'base64' }); return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 }).slice(0, 4); }, fs.readFileSync(await xlsx.path()).toString('base64'));
    assert.match(String(resumo[0][0]), /^Silva Instalações Elétricas - MEMORIAL/);
    assert.deepEqual(resumo[1].slice(0, 1), ['Empresa:']);
    assert.match(String(resumo[1][1]), /Silva Instalações Elétricas • CNPJ 11\.222\.333\/0001-81/);
    assert.deepEqual(errosNovos(), []);
});

teste('proposta comercial: escopo, totais com BDI e desconto, extenso, numeração e impressão só da proposta', async () => {
    const p = app.pagina;
    const r = await p.evaluate(async () => {
        selecionarTemplateNovoProjeto('casa_3q_suite'); confirmarIniciarNovoProjeto();
        alterarMaoDeObra('bdiPct', 10);
        abrirProposta();
        const numero = state.projetoAtual.proposta.numero;
        alterarCampoProposta('cliente.nome', 'João <img src=x onerror=alert(1)> Pereira');
        alterarCampoProposta('cliente.documento', '52998224725');
        alterarCampoProposta('cliente.endereco', 'Rua das Flores, 100 — Belo Horizonte/MG');
        alterarCampoProposta('descontoPct', '5');
        alterarCampoProposta('detalharMateriais', true);
        const t = state.orcamentoMaoDeObra.totais;
        const esperado = Proposta.calcularTotais({ material: t.material, maoDeObra: t.maoDeObra, bdiPct: 10, descontoPct: 5 });
        const tela = { total: document.getElementById('lblTotalProposta').textContent, extenso: document.getElementById('lblExtensoProposta').textContent };
        // impressão: só a proposta
        const imprimirOriginal = window.print;
        let classeNaImpressao = null;
        window.print = () => { classeNaImpressao = document.body.classList.contains('imprimindo-proposta'); };
        imprimirProposta();
        await new Promise(res => setTimeout(res, 400));
        window.print = imprimirOriginal;
        window.dispatchEvent(new Event('afterprint'));            // o navegador avisa o fim da impressão
        const folha = document.getElementById('containerPropostaImpressao');
        const textoFolha = folha.textContent.replace(/\s+/g, ' ');
        const salvo = exportarSnapshotEstado().projetoAtual.proposta;
        // próximo projeto: próximo número
        selecionarTemplateNovoProjeto('apartamento_2q'); confirmarIniciarNovoProjeto();
        const proximo = obterPropostaProjeto().numero;
        alterarMaoDeObra('bdiPct', 0);
        return { numero, proximo, esperado, tela, classeNaImpressao, classeDepois: document.body.classList.contains('imprimindo-proposta'), textoFolha,
            imagens: folha.querySelectorAll('img:not([src^="data:image"])').length, salvoCliente: salvo.cliente.nome, salvoDesconto: salvo.descontoPct,
            anexo: /Lista de materiais \(quantidades\)/.test(textoFolha) };
    });
    assert.deepEqual(errosNovos(), []);
    assert.match(r.numero, /^\d{4}-\d{3}$/);
    assert.equal(Number(r.proximo.slice(5)), Number(r.numero.slice(5)) + 1);
    assert.equal(r.tela.total, Proposta_reais(r.esperado.total));
    assert.equal(r.esperado.bdiPct, 10);
    assert.ok(r.esperado.desconto > 0);
    assert.equal(r.classeNaImpressao, true);
    assert.equal(r.classeDepois, false);
    for (const trecho of ['PROPOSTA COMERCIAL', `Nº ${r.numero}`, 'CPF 529.982.247-25', 'Rua das Flores, 100', 'Escopo dos serviços', 'Montagem do quadro de distribuição',
        Proposta_reais(r.esperado.total), r.tela.extenso.replace(/^\(|\)$/g, ''), 'De acordo', 'Silva Instalações Elétricas']) assert.ok(r.textoFolha.includes(trecho), trecho);
    assert.ok(r.anexo, 'anexo com a lista de materiais');
    assert.equal(r.imagens, 0, 'o nome do cliente não pode injetar HTML');
    assert.match(r.salvoCliente, /^João ‹img/);
    assert.equal(r.salvoDesconto, 5);
});

/** Moeda no formato do app (o mesmo de js/proposta.js), para comparar com a tela. */
function Proposta_reais(v) { return require('../../js/proposta.js').reais(v); }

teste('DXF: a planta exportada (camadas, pavimentos lado a lado) é lida de volta pelo importador do app', async () => {
    const fs = require('fs');
    const p = app.pagina;
    for (const modelo of ['casa_3q_suite', 'sobrado_3suites']) {
        await p.evaluate(m => { selecionarTemplateNovoProjeto(m); confirmarIniciarNovoProjeto(); }, modelo);
        const [baixado] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => { exportarPlantaDXF(); })]);
        assert.match(baixado.suggestedFilename(), /^Planta_.*\.dxf$/);
        const texto = fs.readFileSync(await baixado.path()).toString('latin1');
        const r = await p.evaluate(t => {
            const lido = ImportadorDXF.analisar(t);
            const nomes = lido.comodos.map(c => c.nome.toLowerCase());
            const pavs = state.pavimentos.filter(pv => state.comodos.some(c => c.pavimentoId === pv.id)).map(pv => pv.nome.toUpperCase());
            return { unidade: lido.unidade, total: state.comodos.length, achados: state.comodos.filter(c => nomes.includes(String(c.nome).toLowerCase())).length, pavs };
        }, texto);
        assert.equal(r.unidade, 'metros', modelo);
        assert.ok(r.achados >= r.total - 1, `${modelo}: ${r.achados} de ${r.total} cômodos reconhecidos`);
        for (const camada of ['PAREDES', 'TEXTO-AMBIENTES', 'PONTOS-TUG', 'PONTOS-ILUMINACAO', 'QUADRO', 'ELETRODUTOS-TETO', 'LOTE']) assert.ok(texto.includes(`\r\n  8\r\n${camada}\r\n`), `${modelo}: camada ${camada}`);
        r.pavs.forEach(nome => assert.ok(texto.includes(nome.normalize('NFC')) || texto.includes(Buffer.from(nome, 'latin1').toString('latin1')), `${modelo}: título ${nome}`));
    }
    assert.deepEqual(errosNovos(), []);
});

teste('primeiros passos: tour depois do aceite dos termos (computador e celular) e novidades depois de atualizar', async () => {
    const novo = await abrirApp({ viewport: { width: 1440, height: 900 } }, { semAceiteTermos: true, comTour: true });
    try {
        const p = novo.pagina;
        const inicio = await p.evaluate(() => ({ tour: !document.getElementById('camadaTour').classList.contains('hidden'), termos: !document.getElementById('modalTermosUso').classList.contains('hidden') }));
        assert.deepEqual(inicio, { tour: false, termos: true }, 'o tour espera o aceite dos termos');
        await p.evaluate(() => { document.getElementById('chkAceiteTermos').checked = true; aceitarTermosUso(); });
        await p.waitForFunction(() => !document.getElementById('camadaTour').classList.contains('hidden'));
        const passos = await p.evaluate(async () => {
            const lista = [];
            const esperarAnimacao = () => new Promise(res => setTimeout(res, 260));   // o destaque desliza em 200 ms
            for (let i = 0; i < PASSOS_TOUR.length; i++) {
                await esperarAnimacao();
                const d = document.getElementById('destaqueTour').getBoundingClientRect();
                const c = document.getElementById('cartaoTour').getBoundingClientRect();
                lista.push({ titulo: document.querySelector('#cartaoTour h4').textContent, largura: Math.round(d.width), cartaoNaTela: c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight });
                if (i < PASSOS_TOUR.length - 1) avancarTour(1);
            }
            const alvo = document.getElementById('btnMenuArquivo').getBoundingClientRect();
            avancarTour(-4);
            await esperarAnimacao();
            const d2 = document.getElementById('destaqueTour').getBoundingClientRect();
            const destacaArquivo = Math.abs(d2.left - (alvo.left - 6)) < 2 && Math.abs(d2.width - (alvo.width + 12)) < 2;
            avancarTour(4); avancarTour(1);            // concluir
            return { lista, destacaArquivo, aberto: !document.getElementById('camadaTour').classList.contains('hidden'),
                visto: localStorage.getItem('proeletrica_tour_visto'), versao: localStorage.getItem('proeletrica_versao_vista') };
        });
        assert.equal(passos.lista.length, 6);
        assert.equal(passos.lista[0].largura, 0, 'boas-vindas no centro');
        assert.ok(passos.lista.slice(1, 5).every(x => x.largura > 0), 'passos 2 a 5 destacam um elemento');
        assert.ok(passos.lista.every(x => x.cartaoNaTela), 'cartão dentro da tela');
        assert.ok(passos.destacaArquivo);
        assert.deepEqual([passos.aberto, passos.visto], [false, '1']);
        assert.equal(passos.versao, require('../../js/produto.js').VERSAO_APP);

        // reabertura: sem tour; depois de "atualizar" da 4.1.0, a janela de novidades só com o que mudou
        await p.evaluate(() => localStorage.setItem('proeletrica_versao_vista', Produto.NOVIDADES[1].versao));   // a versão anterior
        await p.reload({ waitUntil: 'load' });
        await p.waitForFunction(() => window.appPronto === true);
        const nov = await p.evaluate(() => ({ tour: !document.getElementById('camadaTour').classList.contains('hidden'),
            novidades: !document.getElementById('modalNovidades').classList.contains('hidden'),
            versoes: [...document.querySelectorAll('#corpoNovidades h4 .font-mono')].map(e => e.textContent) }));
        assert.deepEqual(nov, { tour: false, novidades: true, versoes: [require('../../js/produto.js').VERSAO_APP] });
        const depois = await p.evaluate(() => { fecharNovidades(); return localStorage.getItem('proeletrica_versao_vista'); });
        assert.equal(depois, require('../../js/produto.js').VERSAO_APP);
        assert.deepEqual(novo.erros, []);
    } finally {
        await novo.navegador.close();
    }
    // celular: as abas ficam na barra inferior
    const cel = await abrirApp({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }, { comTour: true });
    try {
        const r = await cel.pagina.evaluate(async () => {
            await new Promise(res => setTimeout(res, 600));
            const aberto = !document.getElementById('camadaTour').classList.contains('hidden');
            avancarTour(1); avancarTour(1);
            await new Promise(res => setTimeout(res, 260));
            const d = document.getElementById('destaqueTour').getBoundingClientRect();
            const nav = document.querySelector('.mobile-bottom-nav').getBoundingClientRect();
            const c = document.getElementById('cartaoTour').getBoundingClientRect();
            encerrarTour();
            return { aberto, naBarra: Math.abs(d.top - (nav.top - 6)) < 2, cartaoNaTela: c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight };
        });
        assert.deepEqual(r, { aberto: true, naBarra: true, cartaoNaTela: true });
        assert.deepEqual(cel.erros, []);
    } finally {
        await cel.navegador.close();
    }
});

teste('preços: planilha da SINAPI do estado e planilha própria, com prévia, e aviso de tabela antiga', async () => {
    const fs = require('fs');
    const p = app.pagina;
    // planilha de Preços de Insumos (formato por estado) gerada com o próprio SheetJS do app
    const b64 = await p.evaluate(async () => {
        await Bibliotecas.carregar('xlsx');
        const linhas = [['PREÇOS DE INSUMOS - MG - MÊS DE COLETA: 10/2026'], [],
            ['CODIGO', 'DESCRICAO DO INSUMO', 'UNIDADE DE MEDIDA', 'ORIGEM DE PRECO', 'PRECO MEDIANO R$'],
            ['00000982', 'CABO DE COBRE FLEXIVEL ISOLADO, 2,5 MM2, ANTI-CHAMA 450/750 V, PARA INSTALACOES FIXAS', 'M', 'C', '2,61'],
            ['00034653', 'DISJUNTOR TIPO DIN/IEC, MONOPOLAR DE 6 ATE 32A', 'UN', 'C', '11,80'],
            ['00038191', 'TOMADA 2P+T 10A, 250V (APENAS MODULO)', 'UN', 'C', '8,10']];
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), 'Insumos');
        return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
    });
    const antes = await p.evaluate(() => { selecionarTemplateNovoProjeto('casa_3q_suite'); confirmarIniciarNovoProjeto(); restaurarPrecosReferencia(); abrirAtualizarPrecos();
        return { total: state.orcamentoMaoDeObra.totais.material, ref: referenciaTabelaPrecos() }; });
    const [escolha] = await Promise.all([p.waitForEvent('filechooser'), p.click('label:has(#inputPlanilhaSinapi)')]);
    await escolha.setFiles({ name: 'SINAPI_Preco_Ref_Insumos_MG_202610_NaoDesonerado.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(b64, 'base64') });
    await p.waitForSelector('.chkPreviaPreco');
    const r = await p.evaluate(() => {
        const previa = { linhas: document.querySelectorAll('.chkPreviaPreco').length, titulo: document.querySelector('#previaPrecos h4').textContent };
        document.querySelectorAll('.chkPreviaPreco')[2].checked = false;          // desmarca a tomada
        const n = aplicarPreviaPrecos();
        const t = state.tabelaPrecos;
        return { previa, n, cabo: t.cabos['2.5'], disj: t.protecao.disj1p.unit, tomada: t.aparelhagem.tomada10a.unit, fonteAtual: t.fonteAtual, ref: t.referencia,
            total: state.orcamentoMaoDeObra.totais.material, salvo: exportarSnapshotEstado().tabelaPrecos.referencia };
    });
    assert.deepEqual(errosNovos(), []);
    assert.equal(antes.ref, 'out/2026');
    assert.deepEqual(r.previa, { linhas: 3, titulo: 'Prévia: SINAPI MG 10/2026 — 3 preço(s) encontrado(s)' });
    assert.equal(r.n, 2);
    assert.deepEqual([r.cabo.metro, r.cabo.rolo100, r.cabo.fonte], [2.61, 261, 'SINAPI MG 10/2026 (cód. 00000982)']);
    assert.equal(r.disj, 11.8);
    assert.equal(r.tomada, 7.5, 'item desmarcado continua com o preço anterior');
    assert.deepEqual([r.fonteAtual, r.ref, r.salvo], ['SINAPI MG 10/2026', '10/2026', '10/2026']);
    assert.ok(r.total < antes.total, 'orçamento recalculado com os preços novos');

    // planilha própria: baixa o modelo, preenche e importa
    const [modelo] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => baixarModeloPlanilhaPrecos())]);
    assert.equal(modelo.suggestedFilename(), 'Modelo_precos_PRO-ELETRICA.xlsx');
    const preenchido = await p.evaluate(b => {
        const wb = XLSX.read(b, { type: 'base64' });
        const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
        const cab = linhas[0];
        linhas.find(l => l[0] === 'aparelhagem' && l[1] === 'tomada10a')[5] = '9,40';
        const novo = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(novo, XLSX.utils.aoa_to_sheet(linhas), 'Preços');
        return { cab, b64: XLSX.write(novo, { type: 'base64', bookType: 'xlsx' }), cabo: linhas.find(l => l[0] === 'cabos' && l[1] === '2.5')[4] };
    }, fs.readFileSync(await modelo.path()).toString('base64'));
    assert.deepEqual(preenchido.cab, ['Categoria', 'Chave', 'Item', 'Unidade', 'Preço atual (R$)', 'Novo preço (R$)']);
    assert.equal(preenchido.cabo, 2.61, 'o modelo traz os preços atuais do projeto');
    const [escolha2] = await Promise.all([p.waitForEvent('filechooser'), p.click('label:has(#inputPlanilhaPropria)')]);
    await escolha2.setFiles({ name: 'Fornecedor Silva.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(preenchido.b64, 'base64') });
    await p.waitForSelector('.chkPreviaPreco');
    const r2 = await p.evaluate(() => { const n = aplicarPreviaPrecos(); return { n, tomada: state.tabelaPrecos.aparelhagem.tomada10a, fonteAtual: state.tabelaPrecos.fonteAtual }; });
    assert.equal(r2.n, require('../../js/precos.js').ITENS.length, 'todos os materiais da tabela na planilha própria');
    assert.deepEqual([r2.tomada.unit, r2.tomada.fonte, r2.fonteAtual], [9.4, 'Planilha própria (Fornecedor Silva)', 'Planilha própria (Fornecedor Silva)']);

    // tabela com mais de 90 dias: pendência com o atalho
    const pend = await p.evaluate(() => {
        state.tabelaPrecos.referencia = '01/2026'; atualizarTabelas();
        const item = (state.pendenciasProjeto || []).find(x => /Tabela de preços com mais de 90 dias/.test(x.titulo));
        restaurarPrecosReferencia(); fecharAtualizarPrecos();
        return item ? { nivel: item.nivel, acao: item.acao && item.acao.chamada } : null;
    });
    assert.deepEqual(pend, { nivel: 'info', acao: 'abrirAtualizarPrecos()' });
    assert.deepEqual(errosNovos(), []);
});

teste('licença: versão gratuita com marca nas saídas; a chave assinada ativa o plano e a adulterada é recusada', async () => {
    const fs = require('fs');
    const { criarParDeChaves, emitir } = require('../../scripts/licenca.js');
    const par = criarParDeChaves();
    const jwkJson = JSON.stringify(par.publicaJwk);
    // o servidor de teste troca a chave pública do app (no script solto ou no pacote minificado)
    const trocarChave = texto => texto.replace(/'PROELETRICA_CHAVE_PUBLICA_NAO_CONFIGURADA'|"PROELETRICA_CHAVE_PUBLICA_NAO_CONFIGURADA"|'\{"kty":"EC","crv":"P-256","x":"[^"]+","y":"[^"]+"\}'/, `'${jwkJson}'`);
    const novo = await abrirApp({}, { transformarJs: trocarChave });
    try {
        const p = novo.pagina;
        const gratis = await p.evaluate(async () => {
            await conferirLicencaArmazenada();
            selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
            gerarPranchasImpressao();
            const folhas = document.querySelectorAll('#containerPranchasImpressaoCompleta .folha-prancha-abnt');
            gerarPropostaImpressao();
            return { plano: estadoLicenca().plano, folhasComMarca: [...folhas].filter(f => f.querySelector('.marca-versao-gratuita')).length, folhas: folhas.length,
                proposta: !!document.querySelector('#containerPropostaImpressao .marca-versao-gratuita'), dxf: JSON.stringify(modeloDxfProjeto()).includes('VERSÃO GRATUITA'),
                memorial: JSON.stringify(documentoMemorial()).includes('VERSÃO GRATUITA') };
        });
        assert.deepEqual(gratis, { plano: 'gratuito', folhasComMarca: gratis.folhas, folhas: gratis.folhas, proposta: true, dxf: true, memorial: true });

        // chave adulterada (outro par de chaves): recusada
        const falsa = emitir(criarParDeChaves().privadaPem, { titular: 'Pirata', plano: 'escritorio' });
        const recusa = await p.evaluate(async k => { const r = await ativarLicenca(k); return { valida: r.valida, motivo: r.motivo, plano: estadoLicenca().plano }; }, falsa);
        assert.deepEqual([recusa.valida, recusa.plano], [false, 'gratuito']);
        assert.match(recusa.motivo, /Assinatura inválida/);

        // chave verdadeira: ativa, some a marca e continua ativa depois de reabrir
        const chave = emitir(par.privadaPem, { titular: 'Silva Instalações Elétricas', plano: 'escritorio', validade: '2099-12-31', id: '7' });
        const ativa = await p.evaluate(async k => {
            abrirLicenca();
            document.getElementById('txtChaveLicenca').value = k.slice(0, 50) + '\n' + k.slice(50);
            const r = await ativarLicenca(document.getElementById('txtChaveLicenca').value);
            gerarPranchasImpressao();
            return { valida: r.valida, plano: estadoLicenca().plano, marcas: document.querySelectorAll('#containerPranchasImpressaoCompleta .marca-versao-gratuita').length,
                janela: document.getElementById('corpoLicenca').textContent.replace(/\s+/g, ' '), situacao: textoSituacaoLicenca() };
        }, chave);
        assert.deepEqual([ativa.valida, ativa.plano, ativa.marcas], [true, 'escritorio', 0]);
        assert.match(ativa.janela, /Licença Escritório ativa.*Titular: Silva Instalações Elétricas.*Válida até 31\/12\/2099 • nº 7/);
        assert.equal(ativa.situacao, 'Escritório — Silva Instalações Elétricas, válida até 31/12/2099.');

        // licenciado: "Licenciado para" em todas as saídas (rastreia um arquivo vazado), sem marca d'água
        const rodape = 'Licenciado para: Silva Instalações Elétricas — licença nº 7';
        const saidas = await p.evaluate(() => {
            gerarPranchasImpressao();
            const folhas = [...document.querySelectorAll('#containerPranchasImpressaoCompleta .folha-prancha-abnt')];
            gerarPropostaImpressao();
            const proposta = document.getElementById('containerPropostaImpressao');
            return { folhas: folhas.length, comRodape: folhas.filter(f => /Licenciado para: Silva Instalações Elétricas — licença nº 7/.test(f.textContent)).length,
                marcasPranchas: document.querySelectorAll('#containerPranchasImpressaoCompleta .marca-versao-gratuita').length,
                proposta: (proposta.querySelector('.licenciado-para') || {}).textContent || '', marcaProposta: !!proposta.querySelector('.marca-versao-gratuita'),
                dxf: modeloDxfProjeto().entidades.filter(e => e.camada === 'CARIMBO').map(e => e.texto) };
        });
        assert.equal(saidas.comRodape, saidas.folhas);
        assert.deepEqual([saidas.marcasPranchas, saidas.marcaProposta], [0, false]);
        assert.equal(saidas.proposta, rodape);
        assert.ok(saidas.dxf.includes(rodape.toUpperCase()), saidas.dxf.join(' | '));
        assert.ok(!saidas.dxf.some(t => /VERSÃO GRATUITA/.test(t)));
        const [docx] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => { exportarMemorialDocx(); })]);
        const zip = lerZipArmazenado(fs.readFileSync(await docx.path()));
        assert.match(zip['docProps/core.xml'].toString('utf8'), /<dc:description>Licenciado para: Silva Instalações Elétricas — licença nº 7<\/dc:description>/);
        assert.match(zip['word/footer1.xml'].toString('utf8'), /Licenciado para: Silva Instalações Elétricas — licença nº 7/);
        assert.doesNotMatch(zip['word/document.xml'].toString('utf8'), /VERSÃO GRATUITA/);

        // a conferência é refeita a cada saída: trocar a chave guardada por uma falsa (sem passar pela
        // ativação) volta a marcar a próxima prancha, mesmo com o resultado da abertura dizendo "válida"
        const falsaGuardada = emitir(criarParDeChaves().privadaPem, { titular: 'Silva Instalações Elétricas', plano: 'escritorio', id: '7' });
        const adulterada = await p.evaluate(k => {
            localStorage.setItem('proeletrica_licenca', k);
            gerarPranchasImpressao();
            const r = { planoNaAbertura: estadoLicenca().plano, marcas: document.querySelectorAll('#containerPranchasImpressaoCompleta .marca-versao-gratuita').length,
                rodape: /Licenciado para/.test(document.getElementById('containerPranchasImpressaoCompleta').textContent) };
            return r;
        }, falsaGuardada);
        assert.equal(adulterada.planoNaAbertura, 'escritorio');
        assert.ok(adulterada.marcas > 0, 'a saída conferiu a chave de novo e marcou');
        assert.equal(adulterada.rodape, false);
        await p.evaluate(k => localStorage.setItem('proeletrica_licenca', k), chave);
        await p.reload({ waitUntil: 'load' });
        await p.waitForFunction(() => window.appPronto === true);
        const reaberto = await p.evaluate(async () => { await conferirLicencaArmazenada(); abrirSobre(); const t = document.getElementById('corpoSobre').textContent.replace(/\s+/g, ' '); fecharSobre(); return { plano: estadoLicenca().plano, sobre: /Licença: Escritório — Silva/.test(t) }; });
        assert.deepEqual(reaberto, { plano: 'escritorio', sobre: true });
        const removida = await p.evaluate(async () => { await removerLicenca(); return estadoLicenca().plano; });
        assert.equal(removida, 'gratuito');
        assert.deepEqual(novo.erros, []);
    } finally {
        await novo.navegador.close();
    }
    // sem chave pública configurada (este repositório): licenciamento desligado, sem marca
    const r = await app.pagina.evaluate(() => ({ plano: estadoLicenca().plano, gratuita: versaoGratuita(), marca: marcaVersaoGratuitaHtml() }));
    assert.deepEqual(r, { plano: 'sem-licenciamento', gratuita: false, marca: '' });
});

teste('ativação online: limite de computadores, vaga trocada, uso sem internet e comprovante vencido', async () => {
    const { criarParDeChaves, emitir } = require('../../scripts/licenca.js');
    const { criarServico, referencia } = require('../../servidor_ativacao/regras.js');
    const { armazenamentoNaMemoria } = require('../../servidor_ativacao/armazenamento.js');
    const { criarAplicacao } = require('../../servidor_ativacao/servidor.js');
    const parLicenca = criarParDeChaves();
    const parAtivacao = criarParDeChaves();
    const SERVIDOR = 'http://ativacao.pro-eletrica.teste';
    const novoServico = agora => criarServico({ armazenamento: armazenamentoNaMemoria(), chavePrivadaAtivacao: parAtivacao.privadaPem, chavePublicaLicenca: parLicenca.publicaJwk, agora });
    const servico = novoServico();
    const aplicacao = criarAplicacao({ servico, limitePorMinuto: 1000 });
    let semInternet = false;
    let pedidos = 0;
    // o servidor de ativação roda neste processo; o navegador chega a ele por page.route
    const rotaAtivacao = async rota => {
        if (semInternet) return rota.abort('internetdisconnected');
        pedidos++;
        const req = rota.request();
        const u = new URL(req.url());
        const r = await aplicacao.responder({ metodo: req.method(), caminho: u.pathname, cabecalhos: await req.allHeaders(), corpo: req.postData() || '', ip: 'e2e' });
        return rota.fulfill({ status: r.status, headers: r.cabecalhos, body: r.corpo });
    };
    // chaves públicas e endereço do servidor trocados no código servido (no script solto ou no pacote minificado/ofuscado)
    const sentinela = (texto, nome, valor) => texto.split(`'${nome}'`).join(`'${valor}'`).split(`"${nome}"`).join(`'${valor}'`);
    const transformarJs = t => sentinela(sentinela(sentinela(t, 'PROELETRICA_CHAVE_PUBLICA_NAO_CONFIGURADA', JSON.stringify(parLicenca.publicaJwk)),
        'PROELETRICA_CHAVE_ATIVACAO_NAO_CONFIGURADA', JSON.stringify(parAtivacao.publicaJwk)), 'PROELETRICA_SERVIDOR_ATIVACAO_NAO_CONFIGURADO', SERVIDOR);
    const preparo = { transformarJs, rotas: [[`${SERVIDOR}/**`, rotaAtivacao]] };
    const chave = emitir(parLicenca.privadaPem, { titular: 'Silva Instalações Elétricas', plano: 'profissional', id: '20261129-AAAAA' });
    const saidas = p => p.evaluate(() => {
        if (!state.comodos.length) { selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto(); }
        gerarPranchasImpressao();
        const marcas = [...document.querySelectorAll('#containerPranchasImpressaoCompleta .marca-versao-gratuita')].map(m => m.textContent);
        return { marcas: [...new Set(marcas)], rodape: /Licenciado para: Silva Instalações Elétricas — licença nº 20261129-AAAAA/.test(document.getElementById('containerPranchasImpressaoCompleta').textContent),
            dxf: JSON.stringify(modeloDxfProjeto()).includes('LICENÇA NÃO ATIVADA'), ativo: estadoLicenca().ativo, situacao: textoSituacaoLicenca() };
    });
    const ativarComChave = (p, k) => p.evaluate(async k => {
        abrirLicenca();
        const r = await ativarLicenca(k);
        return { valida: r.valida, status: r.ativacao && r.ativacao.status, usados: r.ativacao && r.ativacao.corpo.usados, erro: r.ativacao && r.ativacao.corpo.erro,
            janela: document.getElementById('corpoLicenca').textContent.replace(/\s+/g, ' '), id: dispositivoAtual().id };
    }, k);
    const computadorA = await abrirApp({}, preparo);
    const computadorB = await abrirApp({}, preparo);
    const computadorC = await abrirApp({}, preparo);
    try {
        const A = computadorA.pagina, B = computadorB.pagina, C = computadorC.pagina;
        // A: a chave ativa a licença e o computador (1 de 2), sem marca nas saídas
        const a1 = await ativarComChave(A, chave);
        assert.deepEqual([a1.valida, a1.status, a1.usados], [true, 200, 1]);
        assert.match(a1.janela, /Licença Profissional ativa.*até 2 computadores.*Este computador está ativado.*Funciona sem internet até/);
        assert.match(a1.janela, /Computadores desta licença: 1 de 2/);
        const a1Saidas = await saidas(A);
        assert.deepEqual([a1Saidas.marcas, a1Saidas.rodape, a1Saidas.dxf, a1Saidas.ativo], [[], true, false, true]);
        assert.match(a1Saidas.situacao, /^Profissional — Silva Instalações Elétricas, sem vencimento\. Computador ativado \(funciona sem internet até \d{2}\/\d{2}\/\d{4}\)\.$/);
        // sem internet, A continua licenciado (o comprovante vale 30 dias), inclusive depois de reabrir
        semInternet = true;
        await A.reload({ waitUntil: 'load' });
        await A.waitForFunction(() => window.appPronto === true);
        const offline = await A.evaluate(async () => { await conferirLicencaArmazenada(); await sincronizarAtivacao(); return estadoLicenca().ativo; });
        assert.equal(offline, true);
        assert.deepEqual((await saidas(A)).marcas, []);
        semInternet = false;
        // B: 2 de 2
        const b1 = await ativarComChave(B, chave);
        assert.deepEqual([b1.status, b1.usados], [200, 2]);
        // C: limite atingido → saídas com "licença não ativada" e a lista para escolher qual computador dá a vaga
        const c1 = await ativarComChave(C, chave);
        assert.deepEqual([c1.valida, c1.status, c1.erro], [true, 409, 'limite']);
        assert.match(c1.janela, /Este computador não está ativado.*Computadores desta licença: 2 de 2.*Usar a vaga deste.*Usar a vaga deste/);
        const c1Saidas = await saidas(C);
        assert.deepEqual([c1Saidas.marcas, c1Saidas.rodape, c1Saidas.dxf, c1Saidas.ativo], [['LICENÇA NÃO ATIVADA'], false, true, false]);
        assert.match(c1Saidas.situacao, /este computador não está ativado/);
        const c2 = await C.evaluate(async ref => {
            const botao = [...document.querySelectorAll('#corpoLicenca button')].find(b => (b.getAttribute('onclick') || '').includes(ref));
            botao.click();
            for (let i = 0; i < 50 && !estadoLicenca().ativo; i++) await new Promise(r => setTimeout(r, 100));
            return { ativo: estadoLicenca().ativo, janela: document.getElementById('corpoLicenca').textContent.replace(/\s+/g, ' ') };
        }, referencia('20261129-AAAAA', a1.id));
        assert.equal(c2.ativo, true);
        assert.match(c2.janela, /Este computador está ativado.*2 de 2/);
        assert.deepEqual((await saidas(C)).marcas, []);
        // A perdeu a vaga: na renovação, o app sabe que foi desativado e volta a marcar as saídas
        const a2 = await A.evaluate(async () => {
            const r = await ativarComputador({ silenciosa: true, renovacao: true });
            const antes = estadoLicenca().ativo;
            await sincronizarAtivacao();   // não volta a pedir a vaga sozinho
            abrirLicenca();
            return { status: r.status, antes, depois: estadoLicenca().ativo, janela: document.getElementById('corpoLicenca').textContent.replace(/\s+/g, ' ') };
        });
        assert.deepEqual([a2.status, a2.antes, a2.depois], [404, false, false]);
        assert.match(a2.janela, /Este computador não está ativado.*foi desativado da licença/);
        assert.deepEqual((await saidas(A)).marcas, ['LICENÇA NÃO ATIVADA']);
        // B com comprovante vencido (emitido há 40 dias) e sem internet: marca; com internet, renova sozinho
        const antigo = novoServico(() => new Date(Date.now() - 40 * 86400000));
        const vencido = await antigo.ativar({ chave, dispositivo: { id: b1.id } });
        semInternet = true;
        const b2 = await B.evaluate(async t => { gravarAtivacao({ token: t }); const r = await sincronizarAtivacao(); return { status: r && r.status, ativo: estadoLicenca().ativo, motivo: estadoLicenca().ativacao.motivo }; }, vencido.corpo.token);
        assert.deepEqual([b2.status, b2.ativo], [0, false]);
        assert.match(b2.motivo, /venceu em .*conecte-se à internet para renovar/);
        assert.deepEqual((await saidas(B)).marcas, ['LICENÇA NÃO ATIVADA']);
        semInternet = false;
        const b3 = await B.evaluate(async () => { const r = await sincronizarAtivacao(); return { status: r && r.status, ativo: estadoLicenca().ativo }; });
        assert.deepEqual(b3, { status: 200, ativo: true });
        // C remove a licença: a vaga é liberada no servidor
        await C.evaluate(async () => { await removerLicenca(); });
        const situacao = await servico.situacao({ chave });
        assert.deepEqual([situacao.corpo.usados, situacao.corpo.dispositivos.map(d => d.nome)], [1, [situacao.corpo.dispositivos[0].nome]]);
        assert.ok(pedidos >= 7, `pedidos ao servidor: ${pedidos}`);
        for (const c of [computadorA, computadorB, computadorC]) assert.deepEqual(c.erros, []);
    } finally {
        await Promise.all([computadorA, computadorB, computadorC].map(c => c.navegador.close()));
    }
});

teste('ativação: renova sozinha a cada poucas horas com o app aberto; conferência da licença guardada em cache', async () => {
    const { criarParDeChaves, emitir } = require('../../scripts/licenca.js');
    const { criarServico } = require('../../servidor_ativacao/regras.js');
    const { armazenamentoNaMemoria } = require('../../servidor_ativacao/armazenamento.js');
    const { criarAplicacao } = require('../../servidor_ativacao/servidor.js');
    const parLicenca = criarParDeChaves(), parAtivacao = criarParDeChaves();
    const SERVIDOR = 'http://ativacao.pro-eletrica.teste';
    let deslocamentoMs = 0;
    const servico = criarServico({ armazenamento: armazenamentoNaMemoria(), chavePrivadaAtivacao: parAtivacao.privadaPem, chavePublicaLicenca: parLicenca.publicaJwk, agora: () => new Date(Date.now() + deslocamentoMs) });
    const aplicacao = criarAplicacao({ servico, limitePorMinuto: 1000 });
    let pedidos = 0;
    const rotaAtivacao = async rota => {
        pedidos++;
        const req = rota.request();
        const r = await aplicacao.responder({ metodo: req.method(), caminho: new URL(req.url()).pathname, cabecalhos: await req.allHeaders(), corpo: req.postData() || '', ip: 'e2e' });
        return rota.fulfill({ status: r.status, headers: r.cabecalhos, body: r.corpo });
    };
    const sentinela = (texto, nome, valor) => texto.split(`'${nome}'`).join(`'${valor}'`).split(`"${nome}"`).join(`'${valor}'`);
    const transformarJs = t => sentinela(sentinela(sentinela(t, 'PROELETRICA_CHAVE_PUBLICA_NAO_CONFIGURADA', JSON.stringify(parLicenca.publicaJwk)),
        'PROELETRICA_CHAVE_ATIVACAO_NAO_CONFIGURADA', JSON.stringify(parAtivacao.publicaJwk)), 'PROELETRICA_SERVIDOR_ATIVACAO_NAO_CONFIGURADO', SERVIDOR);
    const chave = emitir(parLicenca.privadaPem, { titular: 'Escritório Longo', plano: 'profissional', id: '20261129-LONGO' });
    const novo = await abrirApp({}, { transformarJs, rotas: [[`${SERVIDOR}/**`, rotaAtivacao]], relogio: {} });
    try {
        const p = novo.pagina;
        const ativo = await p.evaluate(async k => { const r = await ativarLicenca(k); return { status: r.ativacao.status, token: lerAtivacao().token }; }, chave);
        assert.equal(ativo.status, 200);
        // cache: várias saídas seguidas conferem a chave e o comprovante uma vez só; trocar a chave confere de novo
        const cache = await p.evaluate(k => {
            selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
            const a = estatisticasConferenciaLicenca();
            for (let i = 0; i < 3; i++) { gerarPranchasImpressao(); conferirLicencaParaSaida(); }
            const b = estatisticasConferenciaLicenca();
            const t0 = performance.now();
            for (let i = 0; i < 20; i++) conferirLicencaParaSaida();
            const ms = (performance.now() - t0) / 20;
            localStorage.setItem('proeletrica_licenca', k.slice(0, 20) + (k[20] === 'A' ? 'B' : 'A') + k.slice(21));   // dados adulterados
            const trocada = conferirLicencaParaSaida();
            const c = estatisticasConferenciaLicenca();
            localStorage.setItem('proeletrica_licenca', k);
            return { novas: b.verificacoes - a.verificacoes, acertos: b.acertos - a.acertos, ms, depoisDaTroca: c.verificacoes - b.verificacoes, marcou: trocada.gratuita };
        }, chave);
        assert.ok(cache.novas <= 2, `conferências refeitas: ${cache.novas}`);
        assert.ok(cache.acertos >= 4, `vindas do cache: ${cache.acertos}`);
        assert.ok(cache.ms < 5, `conferência com cache em ${cache.ms.toFixed(2)} ms`);
        assert.ok(cache.depoisDaTroca >= 1 && cache.marcou, 'chave trocada: conferida de novo e marcada');
        // 16 dias depois, com o app aberto: o intervalo de poucas horas renova o comprovante sem reabrir
        const antes = pedidos;
        deslocamentoMs = 16 * 86400000;
        await p.clock.fastForward(16 * 86400000);
        await p.waitForFunction(t => (lerAtivacao() || {}).token !== t, ativo.token, { timeout: 10000 });
        const depois = await p.evaluate(() => ({ ativo: estadoLicenca().ativo, expira: estadoLicenca().ativacao.ativacao.expira }));
        assert.ok(pedidos > antes, 'pediu a renovação ao servidor');
        assert.equal(depois.ativo, true);
        assert.ok(depois.expira > new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10), depois.expira);
        assert.deepEqual(novo.erros, []);
    } finally {
        await novo.navegador.close();
    }
});

teste('relógio atrasado e versão nova: aviso sem travar; "Nova versão disponível — recarregar" quando o service worker baixa a versão', async () => {
    const amanha = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const novo = await abrirApp({}, { localStorageInicial: { proeletrica_maior_data: amanha } });
    try {
        const r = await novo.pagina.evaluate(() => {
            selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
            gerarPranchasImpressao();
            const aviso = (document.getElementById('avisoRelogioAtrasado') || {}).textContent || '';
            abrirLicenca();
            const naJanela = !!document.getElementById('avisoRelogioLicenca');
            fecharLicenca();
            const pend = coletarPendenciasProjeto().filter(p => /Relógio/.test(p.titulo)).map(p => `${p.nivel}:${p.titulo}`);
            // service worker: só avisa quando a versão nova termina de baixar e já havia uma versão antes
            const simular = havia => {
                document.getElementById('avisoNovaVersao')?.remove();
                const reg = new EventTarget(); reg.waiting = null; reg.installing = null;
                observarAtualizacaoServiceWorker(reg, () => havia);
                const nova = new EventTarget(); nova.state = 'installing';
                reg.installing = nova; reg.dispatchEvent(new Event('updatefound'));
                const baixando = !!document.getElementById('avisoNovaVersao');
                nova.state = 'installed'; nova.dispatchEvent(new Event('statechange'));
                const el = document.getElementById('avisoNovaVersao');
                return { baixando, texto: el ? el.textContent.trim() : null, botao: el ? el.querySelector('button').textContent : null };
            };
            const versao = { atualizacao: simular(true), primeiraInstalacao: simular(false) };
            document.getElementById('avisoNovaVersao')?.remove();
            return { aviso, naJanela, pend, versao, pranchas: document.querySelectorAll('#containerPranchasImpressaoCompleta .folha-prancha-abnt').length };
        });
        assert.match(r.aviso, /relógio deste computador parece atrasado/);
        assert.ok(r.naJanela);
        assert.deepEqual(r.pend, ['aviso:Relógio do computador atrasado']);
        assert.ok(r.pranchas > 0, 'o app continua gerando as saídas');
        assert.deepEqual(r.versao.atualizacao, { baixando: false, texto: 'Nova versão disponívelRecarregar', botao: 'Recarregar' });
        assert.equal(r.versao.primeiraInstalacao.texto, null);
        assert.deepEqual(novo.erros, []);
    } finally {
        await novo.navegador.close();
    }
});

teste('origem autorizada: fora dos endereços da lista, aviso fixo e marca "cópia não autorizada" nas saídas', async () => {
    // a lista é trocada no js/produto.js servido (só no modo repositório; nos pacotes o código está minificado)
    if (process.env.E2E_RAIZ) return;
    const comLista = t => t.replace('const ORIGENS_AUTORIZADAS = Object.freeze([]);', "const ORIGENS_AUTORIZADAS = Object.freeze(['app.proeletrica.com.br']);");
    const novo = await abrirApp({}, { transformarJs: comLista });
    try {
        const r = await novo.pagina.evaluate(() => {
            selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
            gerarPranchasImpressao();
            const c = conferirLicencaParaSaida();
            return { autorizada: c.origemAutorizada, aviso: (document.getElementById('avisoOrigemNaoAutorizada') || {}).textContent || '',
                marcas: [...document.querySelectorAll('#containerPranchasImpressaoCompleta .marca-versao-gratuita')].map(m => m.textContent),
                dxf: JSON.stringify(modeloDxfProjeto()).includes('CÓPIA NÃO AUTORIZADA'), sobre: textoSituacaoLicenca() };
        });
        assert.equal(r.autorizada, false);
        assert.match(r.aviso, /Cópia não autorizada do PRO-ELÉTRICA CAD: este endereço \(pro-eletrica\.teste\)/);
        assert.ok(r.marcas.length > 0 && r.marcas.every(m => m === 'CÓPIA NÃO AUTORIZADA'));
        assert.equal(r.dxf, true);
        assert.match(r.sobre, /não autorizada/);
        assert.deepEqual(novo.erros, []);
    } finally {
        await novo.navegador.close();
    }
});

teste('pranchas: planta e unifilar de cada pavimento em escala verdadeira, sem mexer no projeto aberto', async () => {
    const r = await app.pagina.evaluate(async () => {
        selecionarTemplateNovoProjeto('sobrado_3suites'); confirmarIniciarNovoProjeto();
        const foto = () => JSON.stringify([state.comodos, state.pontosEletricos, state.transicoes, state.escadas, state.qdtPos, state.prumadaPos,
            state.alimentacaoExterna, state.terreno, state.escala, state.pavimentoAtivoId, state.estiloInstalacoes]);
        const antes = foto();
        gerarPranchasImpressao();
        const c = document.getElementById('containerPranchasImpressaoCompleta');
        const folhas = [...c.querySelectorAll('.folha-prancha-abnt')];
        const figuras = [...c.querySelectorAll('.figura-prancha')].map(f => {
            const img = f.querySelector('img');
            return { pav: f.closest('.folha-prancha-abnt').dataset.pavimento, aba: f.closest('.folha-prancha-abnt').dataset.aba, escala: Number(f.dataset.escala),
                larguraMm: parseFloat(img.style.width), alturaMm: parseFloat(img.style.height), png: img.src.startsWith('data:image/png') && img.src.length > 3000 };
        });
        const medidas = {};
        ['terreo', 'superior'].forEach(p => {
            const cs = state.comodos.filter(k => k.pavimentoId === p), e = state.escala;
            medidas[p] = { w: (Math.max(...cs.map(k => k.x + k.largura * e)) - Math.min(...cs.map(k => k.x))) / e, h: (Math.max(...cs.map(k => k.y + k.comprimento * e)) - Math.min(...cs.map(k => k.y))) / e };
        });
        const texto = c.textContent;
        return { igual: antes === foto(), abas: folhas.map(f => [f.dataset.aba, f.dataset.pavimento || ''].join(':')), figuras, medidas,
            quadro: /Quadro geral — trifásico, disjuntor geral 3P \d+ A/.test(texto), circuitos: c.querySelectorAll('.folha-prancha-abnt[data-aba="alimentador"] tbody tr').length, total: state.circuitosCalculados.length };
    });
    assert.ok(r.igual, 'gerar as pranchas não pode mover nem redimensionar o projeto');
    assert.deepEqual(r.abas, ['planta:terreo', 'planta:superior', 'instalacoes:terreo', 'instalacoes:superior', 'visualizacao3d:', 'alimentador:', 'materiais:', 'duvidas:']);
    r.figuras.forEach(f => {
        assert.ok(f.png, 'figura desenhada');
        assert.ok([20, 25, 50, 75, 100, 125, 200, 250, 500].includes(f.escala), `escala normalizada: 1:${f.escala}`);
        assert.ok(f.larguraMm <= 190 && f.alturaMm <= 260, `${f.larguraMm} × ${f.alturaMm} mm cabe no A4`);
    });
    // a imagem tem o tamanho do pavimento na escala do carimbo (mais a margem das cotas)
    ['terreo', 'superior'].forEach(p => {
        const f = r.figuras.find(x => x.pav === p && x.aba === 'instalacoes'), m = r.medidas[p];
        const sobraW = f.larguraMm * f.escala / 1000 - m.w, sobraH = f.alturaMm * f.escala / 1000 - m.h;
        assert.ok(sobraW >= 0 && sobraW < 4 && sobraH >= 0 && sobraH < 4, `${p}: margens de ${sobraW.toFixed(2)} e ${sobraH.toFixed(2)} m`);
    });
    assert.ok(r.quadro);
    assert.equal(r.circuitos, r.total);
    assert.deepEqual(errosNovos(), []);
});

teste('modelos: o quadro não fica em cima de porta nem de escada', async () => {
    const r = await app.pagina.evaluate(async () => {
        const ruins = [];
        for (const id of ModelosProjeto.ORDEM.filter(m => m !== 'em_branco')) {
            selecionarTemplateNovoProjeto(id); confirmarIniciarNovoProjeto();
            const e = state.escala, q = state.qdtPos, cx = q.x + q.w / 2, cy = q.y + q.h / 2;
            state.transicoes.filter(t => t.pavimentoId === 'terreo').forEach(t => {
                const [hw, hh] = t.orientacao === 'V' ? [0.1, 0.4] : [0.4, 0.1];           // vão de 0,80 m
                if (Math.abs(t.x - cx) < (0.56 + hw) * e && Math.abs(t.y - cy) < (0.32 + hh) * e) ruins.push(id);
            });
        }
        return ruins;
    });
    assert.deepEqual(r, []);
    assert.deepEqual(errosNovos(), []);
});

teste('atalhos: Ctrl+S salva em qualquer aba; Delete e letras só mexem no desenho nas abas de desenho', async () => {
    const p = app.pagina;
    await p.evaluate(() => { selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto(); trocarAba('materiais'); });
    const antes = await p.evaluate(() => {
        state.pontoSelecionadoId = state.pontosEletricos[0].id;
        return { pontos: state.pontosEletricos.length, copias: (state.checkpoints || []).length };
    });
    await p.locator('body').press('Delete');
    await p.locator('body').press('t');
    assert.equal(await p.evaluate(() => state.pontosEletricos.length), antes.pontos, 'Delete na lista de materiais não apaga ponto');
    await p.locator('body').press('Control+s');
    await p.waitForFunction(() => /salvo neste navegador|pasta "projetos\/"/.test(document.body.textContent));
    await p.evaluate(() => { state.pontoSelecionadoId = null; trocarAba('planta'); });
    assert.deepEqual(errosNovos(), []);
});

teste('preços: Cancelar desfaz o que foi digitado e Salvar aplica ao orçamento', async () => {
    const r = await app.pagina.evaluate(() => {
        selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto();
        const total = () => Math.round(state.quantitativoMateriaisDetalhado.reduce((s, m) => s + m.subtotal, 0) * 100) / 100;
        const inicial = total();
        const digitar = v => { abrirModalPrecosManuais(); trocarSubAbaModalPrecos('cabos'); const i = document.querySelector('#corpoTabelaInputsCabos input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };
        digitar('99'); const durante = total();
        fecharModalPrecosManuais(); const cancelado = total();
        digitar('99'); salvarPrecosManuaisModal(); const salvo = total();
        const fonte = state.tabelaPrecos.fonteAtual;
        restaurarPrecosPadraoModal(); recalcularOrcamentoComPrecos();
        return { inicial, durante, cancelado, salvo, fonte, volta: total() };
    });
    assert.ok(r.durante > r.inicial);
    assert.equal(r.cancelado, r.inicial);
    assert.equal(r.salvo, r.durante);
    assert.match(r.fonte, /Manuais/);
    assert.equal(r.volta, r.inicial);
    assert.deepEqual(errosNovos(), []);
});

teste('dica do cabo mostra o circuito, a bitola e o disjuntor calculados; pendência avisa o IDR menor que o geral', async () => {
    const r = await app.pagina.evaluate(() => {
        selecionarTemplateNovoProjeto('sobrado_3suites'); confirmarIniciarNovoProjeto();
        const cabos = obterCabosVirtuaisInstalacoes(state).filter(c => /^C\d+ — /.test(c.circuito));
        const errados = cabos.filter(c => {
            const circ = state.circuitosCalculados.find(k => `C${k.num} — ${k.nome}` === c.circuito);
            return !circ || !c.detalhes.includes(String(circ.cabo).replace('.', ',')) || !c.detalhes.includes(`disjuntor ${circ.disjuntor} A`);
        });
        const q = state.quadros[0], idr = q.planoIdr.idrs[0];
        return { cabos: cabos.length, errados: errados.length, idr: idr.corrente, geral: q.inGeral, aviso: coletarPendenciasProjeto().some(p => /Dispositivo DR/.test(p.titulo)) };
    });
    assert.ok(r.cabos > 20);
    assert.equal(r.errados, 0);
    assert.equal(r.aviso, r.idr < r.geral);
    assert.deepEqual(errosNovos(), []);
});

teste('projeto de exemplo da primeira abertura: casa dentro dos recuos, andar de cima apoiado e quadro numa parede livre', async () => {
    const novo = await abrirApp();
    try {
        const r = await novo.pagina.evaluate(() => {
            const e = state.escala, t = state.terreno, q = state.qdtPos;
            const ret = c => ({ x0: (c.x - t.x) / e, y0: (c.y - t.y) / e, x1: (c.x - t.x) / e + c.largura, y1: (c.y - t.y) / e + c.comprimento });
            const terreo = state.comodos.filter(c => c.pavimentoId === 'terreo').map(ret), superior = state.comodos.filter(c => c.pavimentoId === 'superior').map(ret);
            const foraDoRecuo = terreo.filter(c => c.x0 < t.recuoLateral - 0.01 || c.x1 > t.largura - t.recuoLateral + 0.01 || c.y0 < t.recuoFundos - 0.01 || c.y1 > t.comprimento - t.recuoFrontal + 0.01).length;
            const areaApoiada = s => terreo.reduce((a, c) => a + Math.max(0, Math.min(s.x1, c.x1) - Math.max(s.x0, c.x0)) * Math.max(0, Math.min(s.y1, c.y1) - Math.max(s.y0, c.y0)), 0) / ((s.x1 - s.x0) * (s.y1 - s.y0));
            const dentro = state.comodos.find(c => c.pavimentoId === 'terreo' && q.x >= c.x && q.x + q.w <= c.x + c.largura * e && q.y >= c.y && q.y + q.h <= c.y + c.comprimento * e);
            return { foraDoRecuo, apoio: Math.min(...superior.map(areaApoiada)), quadro: dentro && dentro.nome, sistema: coletarPendenciasProjeto().filter(p => /Padrão de entrada precisa/.test(p.titulo)).length,
                naoConformes: state.circuitosCalculados.filter(c => !c.conforme).length };
        });
        assert.deepEqual(r, { foraDoRecuo: 0, apoio: 1, quadro: 'Sala de Estar', sistema: 0, naoConformes: 0 });
        assert.deepEqual(novo.erros, []);
    } finally {
        await novo.navegador.close();
    }
});

teste('prancha de automação: uma planta por pavimento em fundo branco e nomes do sistema cabeado', async () => {
    const novo = await abrirApp();
    try {
        const r = await novo.pagina.evaluate(async () => {
            selecionarTemplateNovoProjeto('sobrado_3suites'); confirmarIniciarNovoProjeto();
            alterarAutomacao('incluir', true);
            const aut = calcularAutomacao();
            const caixa = document.createElement('div');
            caixa.innerHTML = htmlPranchaAutomacao(aut, '');
            const imgs = [...caixa.querySelectorAll('img')];
            await Promise.all(imgs.map(i => i.decode()));
            const cv = document.createElement('canvas'); cv.width = 4; cv.height = 4;
            const ctx = cv.getContext('2d'); ctx.drawImage(imgs[0], 0, 0);
            return { cabeada: aut.cabeada, plantas: imgs.map(i => i.alt), canto: [...ctx.getImageData(1, 1, 1, 1).data].slice(0, 3), atrasDoInterruptor: caixa.textContent.includes('atrás do interruptor') };
        });
        assert.equal(r.plantas.length, 2);
        assert.deepEqual(r.canto, [255, 255, 255]);
        assert.equal(r.atrasDoInterruptor, !r.cabeada);
        assert.deepEqual(novo.erros, []);
    } finally {
        await novo.navegador.close();
    }
});

teste('quadro: o desenho mostra o ramal e todos os eletrodutos dos circuitos, em todos os modos', async () => {
    const novo = await abrirApp();
    try {
        const p = novo.pagina;
        const ler = () => p.evaluate(async () => {
            await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
            const q = state.quadros[0], nums = new Set(q.circuitos.map(c => c.num));
            const tubos = [...document.querySelectorAll('#svgConduitesQuadro [data-conduite]')];
            const desenhados = tubos.map(g => g.dataset.circuitos).filter(Boolean).sort();
            const calculados = state.metragensProjeto.trechos.filter(t => ['subida', 'dedicado'].includes(t.tipo) && t.circuitos.some(n => nums.has(n))).map(t => t.circuitos.join(' ')).sort();
            const quadro = document.getElementById('quadroRealInner').getBoundingClientRect();
            const fora = tubos.filter(g => { const b = g.getBoundingClientRect(); return b.left < quadro.left - 1 || b.right > quadro.right + 1 || b.bottom > quadro.bottom + 1; }).length;
            return { desenhados, calculados, fora, tubos: tubos.length, ramal: document.querySelectorAll('[data-conduite-ramal]').length,
                semTubo: [...nums].filter(n => !desenhados.some(d => d.split(' ').includes(String(n)))),
                neutros: [...document.querySelectorAll('#svgFiacaoQuadro title')].filter(t => /neutro → eletroduto/.test(t.textContent)).length,
                pes: [...document.querySelectorAll('#svgFiacaoQuadro title')].filter(t => /^Proteção \(PE\)/.test(t.textContent)).length };
        });
        const conferir = (r, rotulo) => {
            assert.ok(r.desenhados.length > 1, rotulo);
            assert.deepEqual(r.desenhados, r.calculados, rotulo);
            assert.deepEqual([r.ramal, r.fora, r.semTubo], [1, 0, []], rotulo);
        };
        await p.evaluate(() => { selecionarTemplateNovoProjeto('sobrado_3suites'); confirmarIniciarNovoProjeto(); trocarAba('alimentador'); });
        for (const esquema of ['TN-S', 'TN-C-S', 'TT', 'TN-C']) {
            for (const idr of ['idr_geral', 'idr_grupos', 'idr_parcial', 'ddr_individual']) {
                await p.evaluate(([e, i]) => { alterarEsquemaAterramento(e); alterarTipoConfigIdr(i); }, [esquema, idr]);
                const r = await ler();
                conferir(r, `${esquema} ${idr}`);
                assert.ok(r.neutros > 0, `${esquema} ${idr}: neutros`);
                assert.equal(r.pes, r.desenhados.length, `${esquema} ${idr}: um PE por eletroduto`);
            }
        }
        // com o espelho a fiação some, os eletrodutos continuam
        await p.evaluate(() => alternarVisualQuadro());
        conferir(await ler(), 'espelho');
        await p.evaluate(() => alternarVisualQuadro());
        // automação cabeada no próprio quadro: mais um eletroduto, o do barramento
        const integrado = await p.evaluate(() => {
            alterarAutomacao('incluir', true); alterarAutomacao('tecnologia', 'knx'); alterarAutomacao('painelModo', 'integrado');
            atualizarTabelas(); trocarAba('alimentador');
            const a = calcularAutomacao();
            return a.cabeada && a.localPainel.local === 'integrado';
        });
        assert.ok(integrado);
        const comBus = await ler();
        conferir(comBus, 'automação');
        assert.equal(comBus.tubos, comBus.desenhados.length + 1);
        assert.deepEqual(novo.erros, []);
    } finally {
        await novo.navegador.close();
    }
});

teste('configurações: as unidades mudam telas, quadro, planta, Excel e Word, sem mexer no projeto, e voltam ao padrão', async () => {
    const novo = await abrirApp();
    try {
        const p = novo.pagina;
        await p.evaluate(() => { selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto(); trocarAba('alimentador'); });
        const ler = () => p.evaluate(async () => {
            await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
            const texto = id => document.getElementById(id).textContent;
            return {
                circuitos: texto('tbCircuitos'), cabo: texto('lblCaboGeral'), entrada: texto('lblEletrodutoEntradaConc'), lote: texto('lblTerrenoDimensoes'),
                tubos: [...document.querySelectorAll('#svgConduitesQuadro [data-conduite]')].map(g => [...g.querySelectorAll('text')].map(t => t.textContent).join(' ')),
                ramal: document.querySelector('[data-conduite-ramal]').textContent,
                word: JSON.stringify(documentoMemorial()), lista: textoListaDeCompras(),
                dados: JSON.stringify([state.circuitosCalculados.map(c => [c.cabo, c.eletroduto, c.pot]), state.quantitativoMateriaisDetalhado.map(m => [m.item, m.precoUnit])])
            };
        });
        const antes = await ler();
        assert.match(antes.circuitos, /DN \d+ mm \([\d./]+"\)/);
        assert.match(antes.tubos.join(), /DN 20 1\/2"/, 'o quadro mostra milímetros e polegadas');

        await p.evaluate(() => abrirConfiguracoes());
        assert.equal(await p.locator('#modalConfiguracoes fieldset').count(), 5);
        for (const [g, v] of [['eletrodutos', 'pol'], ['cabos', 'awg'], ['planta', 'cm'], ['alturas', 'cm'], ['potencia', 'kw']]) {
            await p.locator(`#modalConfiguracoes input[name="unidade_${g}"][value="${v}"]`).check();
        }
        const depois = await ler();
        assert.doesNotMatch(depois.circuitos, /DN \d/);
        assert.match(depois.circuitos, /\d+\/\d+"/);
        assert.match(depois.circuitos, /mm² \(≈ \d+ AWG\)/);
        assert.match(depois.circuitos, /\d kV?[AW]|\dk[VW]/);
        assert.match(depois.cabo, /AWG/);
        assert.doesNotMatch(depois.entrada, /DN \d|\d mm/);
        assert.match(depois.lote, /^\d+cm × \d+cm$/);
        assert.doesNotMatch(depois.tubos.join() + depois.ramal, /DN|Ø/);
        assert.match(depois.word, /AWG/);
        assert.doesNotMatch(depois.word + depois.lista, /DN \d+ mm/);
        assert.equal(depois.dados, antes.dados, 'os dados do projeto não mudam');
        // recalcular e reabrir mantém a escolha
        await p.evaluate(() => atualizarTudo());
        assert.equal((await ler()).circuitos, depois.circuitos);
        assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('proeletrica_unidades')).eletrodutos), 'pol');
        await p.reload();
        await p.waitForFunction(() => typeof Unidades === 'object' && document.readyState === 'complete');
        assert.equal(await p.evaluate(() => Unidades.atuais().eletrodutos), 'pol');

        await p.evaluate(() => { selecionarTemplateNovoProjeto('casa_popular_2q'); confirmarIniciarNovoProjeto(); trocarAba('alimentador'); restaurarUnidades(); });
        const fim = await ler();
        for (const k of ['circuitos', 'cabo', 'entrada', 'lote', 'tubos', 'ramal', 'lista']) assert.deepEqual(fim[k], antes[k], `${k} volta ao original`);
        assert.deepEqual(novo.erros, []);
    } finally {
        await novo.navegador.close();
    }
});
