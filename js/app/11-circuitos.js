/* PRO-ELÉTRICA CAD — 11-circuitos.js
   Tela cheia, parâmetros NBR e tabela de circuitos (atualizarTabelas).
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */
        // =========================================================================
        // GERENCIAMENTO DE TELA CHEIA (FULLSCREEN 2D CAD, CABOS E 3D)
        // =========================================================================
        let viewportFullscreenAtivo = null;

        function toggleFullscreenViewport(tipo) {
            if (viewportFullscreenAtivo === tipo) {
                sairFullscreen();
            } else {
                entrarFullscreen(tipo);
            }
        }

        /** Botão do cabeçalho: tela cheia do desenho da aba aberta (sem desenho na aba, o navegador inteiro). */
        function alternarTelaCheiaDaAba() {
            const viewport = { planta: 'cad', instalacoes: 'instalacoes', visualizacao3d: '3d' }[document.body.dataset.aba];
            if (viewport) { toggleFullscreenViewport(viewport); return; }
            if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
            const pedido = document.fullscreenEnabled && document.documentElement.requestFullscreen ? document.documentElement.requestFullscreen() : null;
            if (pedido) pedido.catch(() => {});
            else mostrarNotificacaoToast('Este navegador não permite tela cheia.', 'aviso');
        }

        function entrarFullscreen(tipo) {
            // Se já tem outro ativo, sai antes
            if (viewportFullscreenAtivo) {
                sairFullscreen();
            }

            let container = null;
            if (tipo === 'cad') container = document.getElementById('containerCad2D');
            else if (tipo === 'instalacoes') container = document.getElementById('containerInstalacoes2D');
            else if (tipo === '3d') container = document.getElementById('container3D');

            if (!container) return;

            viewportFullscreenAtivo = tipo;
            container.classList.add('viewport-fullscreen-mode');

            // Ajusta dimensões específicas por viewport
            if (tipo === 'cad') {
                const canvas = document.getElementById('cadCanvas');
                if (canvas) {
                    ajustarResolucaoCanvas(canvas, window.innerWidth, window.innerHeight);
                    canvas.style.height = window.innerHeight + 'px';
                    centralizarProjetoNoCanvas('cadCanvas');
                    desenharCAD();
                }
            } else if (tipo === 'instalacoes') {
                const canvas = document.getElementById('instalacoesCanvas');
                if (canvas) {
                    ajustarResolucaoCanvas(canvas, window.innerWidth, window.innerHeight);
                    canvas.style.height = window.innerHeight + 'px';
                    centralizarProjetoNoCanvas('instalacoesCanvas');
                    desenharInstalacoes();
                }
            } else if (tipo === '3d') {
                const vp = document.getElementById('viewport3d');
                if (vp) {
                    vp.style.height = window.innerHeight + 'px';
                    setTimeout(() => {
                        onWindowResize3d();
                        reconstruirCena3D();
                    }, 50);
                }
            }

            atualizarBotoesFullscreen(tipo, true);

            // Tenta ativar a Fullscreen API nativa do navegador se suportada
            if (document.fullscreenEnabled && !document.fullscreenElement) {
                try {
                    container.requestFullscreen().catch(() => {});
                } catch (e) {}
            }
        }

        function sairFullscreen() {
            if (!viewportFullscreenAtivo) return;

            const tipo = viewportFullscreenAtivo;
            let container = null;
            if (tipo === 'cad') container = document.getElementById('containerCad2D');
            else if (tipo === 'instalacoes') container = document.getElementById('containerInstalacoes2D');
            else if (tipo === '3d') container = document.getElementById('container3D');

            if (container) {
                container.classList.remove('viewport-fullscreen-mode');
            }

            if (tipo === 'cad') {
                const canvas = document.getElementById('cadCanvas');
                if (canvas) {
                    canvas.style.height = '520px';          // o desenho reajusta a resolução ao tamanho exibido
                    centralizarProjetoNoCanvas('cadCanvas');
                    desenharCAD();
                }
            } else if (tipo === 'instalacoes') {
                const canvas = document.getElementById('instalacoesCanvas');
                if (canvas) {
                    canvas.style.height = '620px';
                    centralizarProjetoNoCanvas('instalacoesCanvas');
                    desenharInstalacoes();
                }
            } else if (tipo === '3d') {
                const vp = document.getElementById('viewport3d');
                if (vp) {
                    vp.style.height = '620px';
                    setTimeout(() => {
                        onWindowResize3d();
                        reconstruirCena3D();
                    }, 50);
                }
            }

            atualizarBotoesFullscreen(tipo, false);
            viewportFullscreenAtivo = null;

            if (document.fullscreenElement) {
                try {
                    document.exitFullscreen().catch(() => {});
                } catch (e) {}
            }
        }

        function atualizarBotoesFullscreen(tipo, isFullscreen) {
            const configs = [
                { idBtn: 'btnFullscreenCad', idExit: 'btnExitFullscreenCad', label: 'Tela Cheia', labelExit: 'Sair da Tela Cheia (ESC)' },
                { idBtn: 'btnFullscreenInstalacoes', idExit: 'btnExitFullscreenInstalacoes', label: 'Tela Cheia', labelExit: 'Sair da Tela Cheia (ESC)' },
                { idBtn: 'btnFullscreen3D', idExit: 'btnExitFullscreen3D', label: 'Tela Cheia 3D', labelExit: 'Sair da Tela Cheia (ESC)' }
            ];

            if (tipo === 'cad') {
                const btn = document.getElementById('btnFullscreenCad');
                if (btn) btn.innerHTML = isFullscreen ? '<i class="fa-solid fa-compress"></i> <span class="hidden sm:inline text-[11px]">Recolher</span>' : '<i class="fa-solid fa-expand"></i> <span class="hidden sm:inline text-[11px]">Tela Cheia</span>';
                const exit = document.getElementById('btnExitFullscreenCad');
                if (exit) {
                    if (isFullscreen) exit.classList.remove('hidden');
                    else exit.classList.add('hidden');
                }
            } else if (tipo === 'instalacoes') {
                const btn = document.getElementById('btnFullscreenInstalacoes');
                if (btn) btn.innerHTML = isFullscreen ? '<i class="fa-solid fa-compress"></i> <span class="hidden sm:inline text-[11px]">Recolher</span>' : '<i class="fa-solid fa-expand"></i> <span class="hidden sm:inline text-[11px]">Tela Cheia</span>';
                const exit = document.getElementById('btnExitFullscreenInstalacoes');
                if (exit) {
                    if (isFullscreen) exit.classList.remove('hidden');
                    else exit.classList.add('hidden');
                }
            } else if (tipo === '3d') {
                const btn1 = document.getElementById('btnFullscreen3D');
                const htmlStr = isFullscreen ? '<i class="fa-solid fa-compress"></i> <span>Recolher 3D</span>' : '<i class="fa-solid fa-expand"></i> <span>Tela Cheia 3D</span>';
                if (btn1) btn1.innerHTML = htmlStr;
                const exit = document.getElementById('btnExitFullscreen3D');
                if (exit) {
                    if (isFullscreen) exit.classList.remove('hidden');
                    else exit.classList.add('hidden');
                }
            }
        }

        // Suporte à tecla ESC e evento nativo de fullscreen
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && viewportFullscreenAtivo) {
                sairFullscreen();
            }
        });

        document.addEventListener('fullscreenchange', () => {
            if (!document.fullscreenElement && viewportFullscreenAtivo) {
                sairFullscreen();
            }
        });

        window.addEventListener('resize', () => {
            if (viewportFullscreenAtivo === 'cad') {
                const canvas = document.getElementById('cadCanvas');
                if (canvas) {
                    ajustarResolucaoCanvas(canvas, window.innerWidth, window.innerHeight);
                    canvas.style.height = window.innerHeight + 'px';
                    desenharCAD();
                }
            } else if (viewportFullscreenAtivo === 'instalacoes') {
                const canvas = document.getElementById('instalacoesCanvas');
                if (canvas) {
                    ajustarResolucaoCanvas(canvas, window.innerWidth, window.innerHeight);
                    canvas.style.height = window.innerHeight + 'px';
                    desenharInstalacoes();
                }
            } else if (viewportFullscreenAtivo === '3d') {
                const vp = document.getElementById('viewport3d');
                if (vp) {
                    vp.style.height = window.innerHeight + 'px';
                    onWindowResize3d();
                }
            }
        });

        /**
         * Perfil vertical das rotas de um cômodo: pé-direito e passagem dos cabos do seu pavimento
         * ('teto' = pela laje, padrão das construções brasileiras tradicionais; 'chao' = pelo piso),
         * subida da prumada até o pavimento e sobra deixada em cada caixa.
         */
        function perfilVerticalComodo(c) {
            const par = obterParametrosNBR();
            const pavs = state.pavimentos || [];
            const pav = pavs.find(p => p.id === c.pavimentoId) || pavs[0] || {};
            const pe = Number(pav.alturaPeDireito) || 2.8;
            const passagem = pav.tipoPassagemCabos || state.tipoPassagemCabos || 'teto';
            const sobra = isFinite(Number(par.sobraCaixaM)) ? Math.max(0, Number(par.sobraCaixaM)) : NBR5410.PARAMETROS_PADRAO.sobraCaixaM;
            // prumada: soma o pé-direito e a laje de cada pavimento abaixo deste
            let prumada = 0;
            if (state.prumadaAtiva !== false && state.regimeImovel === 'mesmo_imovel') {
                const nivel = Number(pav.nivel) || 0;
                const base = Math.min(...pavs.map(p => Number(p.nivel) || 0));
                pavs.filter(p => (Number(p.nivel) || 0) >= base && (Number(p.nivel) || 0) < nivel)
                    .forEach(p => { prumada += (Number(p.alturaPeDireito) || 2.8) + (Number(p.espessuraLajeTeto) || 0.15); });
            }
            return {
                pe, passagem, sobra, prumada,
                vQuadro: NBR5410.trechoVertical(passagem, pe, NBR5410.ALTURA_CENTRO_QUADRO)   // do quadro até a laje (ou ao piso)
            };
        }

        /** TUG de 220 V (F+F) na rede 127/220 V: vai para um circuito próprio de 2 polos. */
        function ehTug220Dedicada(pt) {
            return !!pt && pt.tipo === 'TUG' && !!pt.tomada220 && redeAtivaProjeto().fn === 127;
        }

        /** Arredonda metragens para cima sem o ruído de ponto flutuante do zoom (16,0000001 m → 16 m). */
        const tetoMetros = v => Math.ceil((Number(v) || 0) - 1e-6);

        /** Altura (m) de um ponto elétrico: a informada, ou a padrão do tipo. */
        function alturaDoPontoEletrico(pt, pe) {
            if (pt.alturaM !== null && pt.alturaM !== undefined && pt.alturaM !== '' && isFinite(Number(pt.alturaM))) return Number(pt.alturaM);
            if (pt.tipo === 'INTERRUPTOR') return NBR5410.ALTURAS_PONTO.media;
            if (pt.tipo === 'ILUM') return pe;
            return NBR5410.alturaDoPonto(pt.altura || (pt.tipo === 'TUE' ? 'media' : 'baixa'), pe);
        }

        /**
         * Mede fios e eletrodutos pelos mesmos trechos do diagrama unifilar (js/metragens.js) e dá a cada
         * circuito o fio lançado (rotaCad) e o comprimento usado na queda de tensão (distanciaCritica).
         * @returns {{trechos: Array, porCircuito: Object}}
         */
        function medirCircuitosProjeto(comodos, circuitos, mapa, potIlum, potPonto) {
            const med = Metragens.medir({
                escala: state.escala,
                circuitosPorEletroduto: obterParametrosNBR().circuitosAgrupados,
                circuitosExclusivos: new Set(circuitos.filter(c => NBR5410.usaEletrodutoProprio(c, obterParametrosNBR())).map(c => c.num)),
                comodos: comodos.map((c, i) => {
                    const pv = perfilVerticalComodo(c);
                    return {
                        id: c.id, pavimentoId: c.pavimentoId, circIlum: mapa.ilumPorComodo[c.id],
                        trechos: trechosDoComodo(c, i, mapa).trechos,
                        perfil: Object.assign({}, pv, { altura: pt => alturaDoPontoEletrico(pt, pv.pe) })
                    };
                })
            });
            circuitos.forEach(circ => {
                const m = med.porCircuito[circ.num];
                if (m) {
                    const cargas = m.destinos.map(d => ({ dist: d.dist, pot: d.tipo === 'ilum' ? potIlum[d.id] : potPonto[d.id] }));
                    circ.rotaCad = tetoMetros(m.rota);
                    circ.distanciaCritica = Math.round(Metragens.distanciaEquivalente(cargas, { corrente: circ.ibVal, tomadas: circ.tipo === 'TUG' }) * 10) / 10;
                } else {
                    // fora do desenho (rack e painel de automação): eletroduto próprio com a rota informada
                    circ.rotaCad = tetoMetros(circ.rotaCad) || 1;
                    circ.distanciaCritica = circ.distanciaCritica || circ.rotaCad;
                    const cond = Unifilar.condutoresCircuito(circ.num, mapa.polos[circ.num]).concat([{ tipo: 'T' }]);
                    const fios = { F: 0, N: 0, R: 0 };
                    cond.forEach(k => { if (fios[k.tipo] !== undefined) fios[k.tipo] += circ.rotaCad; });
                    med.trechos.push({ tipo: 'dedicado', comodoId: null, pavimentoId: null, pontoId: null, metros: circ.rotaCad, condutores: cond.map(k => Object.assign({}, k, { m: circ.rotaCad })), circuitos: [circ.num] });
                    med.porCircuito[circ.num] = { rota: circ.rotaCad, fios, destinos: [] };
                }
            });
            return med;
        }

        /**
         * Circuitos terminais de um quadro (a casa, ou uma unidade quando os imóveis são separados):
         * iluminação e tomadas repartidas pelos pontos reais até o limite por circuito; TUEs e tomadas
         * de 220 V da rede 127/220 V em circuito próprio.
         * @returns {{circuitos: Array, ilum: number, tug: number, tues: Array, potIlum: Object}}
         */
        function montarCircuitosTerminais(comodos, rede, imovel) {
            const limites = NBR5410.limitesPotenciaCircuito(rede);     // 1200/2200 VA em 127 V; 2000/3800 VA em 220 V
            const nomePav = c => ((state.pavimentos || []).find(p => p.id === c.pavimentoId) || {}).nome || 'Térreo';
            const rotulo = lista => {
                const nomes = [...new Set(lista.map(nomePav))];
                const andares = nomes.length > 2 ? 'Todos os andares' : nomes.join(' + ');
                return imovel ? `${imovel.nome} • ${andares}` : andares;
            };
            const comuns = [], proprios = [];
            const novo = (destino, lista, d) => {
                const ib = d.ib !== undefined ? d.ib : d.pot / d.tensao;
                destino.push({
                    num: 0, andar: rotulo(lista), nome: d.nome, escopo: d.escopo, tipo: d.tipo, tensao: d.tensao,
                    potVal: d.pot, pot: d.rotuloPot || `${Math.round(d.pot)} VA (${d.tensao}V)`,
                    ibVal: ib, ib: `${ib.toFixed(1)} A`, curva: d.curva || 'C', polos: d.polos || '1P',
                    imovelId: imovel ? imovel.id : null
                });
            };

            const infos = comodos.map(c => {
                const pts = state.pontosEletricos.filter(p => p.comodoId === c.id);
                const luzes = pts.filter(p => p.tipo === 'ILUM').reduce((s, p) => s + (Number(p.pot) || 100), 0);
                const tugs = pts.filter(p => p.tipo === 'TUG' && !ehTug220Dedicada(p));
                return {
                    c, tugs, tugs220: pts.filter(ehTug220Dedicada), tues: pts.filter(p => p.tipo === 'TUE'),
                    ilum: luzes || (100 + (c.area >= 6 ? Math.floor((c.area - 6) / 4) * 60 : 0)),   // NBR 5410 9.5.2.1.2
                    tug: tugs.reduce((s, p) => s + (Number(p.pot) || 0), 0)
                };
            });
            const potDe = lista => lista.reduce((s, it) => s + it.pot, 0);

            // 1. ILUMINAÇÃO: um circuito; acima do limite, por andar e, se preciso, por grupo de cômodos
            const luzItens = infos.map(i => ({ c: i.c, id: i.c.id, pot: i.ilum }));
            const novaIlum = (itens, nome, chave) => novo(comuns, itens.map(i => i.c), {
                nome, tipo: 'Iluminação', tensao: rede.fn, pot: potDe(itens), escopo: { tipo: 'ilum', grupo: 'ilum:' + chave, ids: itens.map(i => i.id) }
            });
            const uid = imovel ? imovel.id + ':' : '';
            if (luzItens.length && potDe(luzItens) <= limites.iluminacao) novaIlum(luzItens, 'Iluminação Social e Serviços', uid + 'todos');
            else {
                [...new Set(comodos.map(c => c.pavimentoId))].forEach(pavId => {
                    const partes = NBR5410.repartirEmCircuitos(luzItens.filter(i => i.c.pavimentoId === pavId), limites.iluminacao);
                    partes.forEach((itens, k) => novaIlum(itens, `Iluminação - ${nomePav(itens[0].c)}${partes.length > 1 ? ` (Circuito ${k + 1})` : ''}`, `${uid}${pavId}:${k}`));
                });
            }

            // 2. TOMADAS DE USO GERAL: cozinha/copa, banheiros e serviço separados das demais (NBR 5410 9.5.3.2)
            const novaTug = (itens, nome, chave) => novo(comuns, itens.map(i => i.c), {
                nome, tipo: 'TUG', tensao: rede.fn, pot: potDe(itens), escopo: { tipo: 'pontos', grupo: 'tug:' + uid + chave, ids: [].concat(...itens.map(i => i.ids)) }
            });
            const porPonto = lista => [].concat(...lista.map(i => i.tugs.map(p => ({ c: i.c, ids: [p.id], pot: Number(p.pot) || 0 }))));
            const comTug = infos.filter(i => i.tug > 0);
            const classe = i => {
                const n = String(i.c.nome || '').toLowerCase(), amb = NBR5410.classificarAmbiente(n);
                if (i.c.tipo !== 'servico' && amb !== 'cozinha_servico' && amb !== 'banheiro') return 'geral';
                if (/banheiro|lavabo|su[íi]te|bwc|sanit/.test(n)) return 'banheiro';
                return /cozinha|copa|gourmet/.test(n) ? 'cozinha' : 'servico';
            };
            const partesGeral = NBR5410.repartirEmCircuitos(porPonto(comTug.filter(i => classe(i) === 'geral')), limites.tug);
            partesGeral.forEach((itens, k) => novaTug(itens, partesGeral.length > 1 ? `TUG - Tomadas Gerais (Circuito ${k + 1})` : 'TUG - Tomadas Gerais (Salas, Quartos, Circulação)', `geral:${k}`));

            const partesCoz = NBR5410.repartirEmCircuitos(porPonto(comTug.filter(i => classe(i) === 'cozinha')), limites.tug);
            partesCoz.forEach((itens, k) => novaTug(itens, partesCoz.length > 1
                ? `TUG - Cozinha (${['Bancada Principal e Preparo', 'Eletrodomésticos e Copa'][k] || `Circuito ${k + 1}`})`
                : 'TUG - Cozinha e Copa (Bancadas e Eletrodomésticos)', `cozinha:${k}`));

            const banheiros = comTug.filter(i => classe(i) === 'banheiro').map(i => ({ c: i.c, ids: i.tugs.map(p => p.id), pot: i.tug }));
            const partesBan = NBR5410.repartirEmCircuitos(banheiros, limites.tug);
            partesBan.forEach((itens, k) => novaTug(itens, itens.length === 1 ? `TUG - Tomadas ${itens[0].c.nome}`
                : `TUG - Tomadas Banheiros e Lavabos${partesBan.length > 1 ? ` (Circuito ${k + 1})` : ''}`, `banheiros:${k}`));

            comTug.filter(i => classe(i) === 'servico').forEach(i => {
                const partes = NBR5410.repartirEmCircuitos(porPonto([i]), limites.tug);
                partes.forEach((itens, k) => novaTug(itens, `TUG - Tomadas ${i.c.nome}${partes.length > 1 ? ` (Circuito ${k + 1})` : ''}`, `comodo:${i.c.id}:${k}`));
            });

            // 3. CIRCUITOS PRÓPRIOS: TUEs e tomadas de 220 V (F+F) da rede 127/220 V
            infos.forEach(i => {
                i.tues.forEach(tue => {
                    const tensao = Number(tue.tensao) || 220;
                    // trifásico (3F+N, tensão entre fases da rede): Ib = P / (√3 · V · cos φ);
                    // cos φ 1 nas cargas resistivas e 0,95 nas demais (potência em W)
                    const tri = NBR5410.ehCargaTrifasica(tue);
                    novo(proprios, [i.c], {
                        nome: `TUE - ${tue.nome} (${i.c.nome})`, tipo: 'TUE', tensao, pot: Number(tue.pot) || 0,
                        escopo: { tipo: 'pontos', grupo: 'tue:' + tue.id, ids: [tue.id] },
                        rotuloPot: `${tue.pot} W (${tri ? '3F ' : ''}${tensao}V)`,
                        ib: NBR5410.correnteDaCarga(tue.pot, tensao, tri ? 3 : 1, NBR5410.fatorPotenciaCarga(tue.nome)),
                        curva: NBR5410.ehCargaResistiva(tue.nome) ? 'B' : 'C',
                        polos: NBR5410.polosDaCarga(tensao, tri ? 3 : 1, rede)
                    });
                });
                i.tugs220.forEach(tg => novo(proprios, [i.c], {
                    nome: `TUG 220 V - ${tg.destino || tg.nome || 'Tomada'} (${i.c.nome})`, tipo: 'TUG', tensao: rede.ff, polos: '2P',
                    pot: Number(tg.pot) || 0, escopo: { tipo: 'pontos', grupo: 'tug220:' + tg.id, ids: [tg.id] }
                }));
            });

            const potIlum = {};
            infos.forEach(i => { potIlum[i.c.id] = i.ilum; });
            return {
                circuitos: comuns.concat(proprios), potIlum,
                ilum: infos.reduce((s, i) => s + i.ilum, 0),
                tug: infos.reduce((s, i) => s + i.tug + i.tugs220.reduce((t, p) => t + (Number(p.pot) || 0), 0), 0),
                tues: [].concat(...infos.map(i => i.tues))
            };
        }

        // CÁLCULOS TÉCNICOS CONSOLIDADOS (CONFORME NBR 5410 & REGIME DE IMÓVEIS)
        // Premissas de correção da capacidade de condução (FCA / FCT) do projeto
        function obterParametrosNBR() {
            if (!state.parametrosNBR) state.parametrosNBR = { ...NBR5410.PARAMETROS_PADRAO };
            // projetos antigos: completa as premissas novas (sobra nas caixas e reserva de cabo)
            Object.keys(NBR5410.PARAMETROS_PADRAO).forEach(k => { if (state.parametrosNBR[k] === undefined) state.parametrosNBR[k] = NBR5410.PARAMETROS_PADRAO[k]; });
            return state.parametrosNBR;
        }

        function alterarEletrodutoProprioTue(marcado) {
            obterParametrosNBR().tueEletrodutoProprio = !!marcado;
            atualizarTabelas();
            renderizarMemorialAba6();
        }

        function alterarParametroNBR(campo, valor) {
            const v = parseFloat(String(valor).replace(',', '.'));
            if (!isFinite(v)) return;
            const p = obterParametrosNBR();
            if (campo === 'circuitosAgrupados') p.circuitosAgrupados = Math.min(30, Math.max(1, Math.round(v)));
            if (campo === 'temperaturaAmbiente') p.temperaturaAmbiente = Math.min(60, Math.max(10, v));
            if (campo === 'sobraCaixaM') p.sobraCaixaM = Math.min(1, Math.max(0, Math.round(v * 100) / 100));
            if (campo === 'reservaCabosPct') p.reservaCabosPct = Math.min(50, Math.max(0, Math.round(v)));
            sincronizarControlesParametrosNBR();
            atualizarTabelas();
            renderizarMemorialAba6();
        }

        /**
         * Ajusta os pontos (e as cargas dos cômodos) à rede do projeto: modelos, catálogo e atalhos
         * usam a convenção 127/220 V e são convertidos aqui (NBR5410.tensaoNaRede). Idempotente:
         * roda a cada cálculo e só altera o que não corresponde à rede.
         * @returns {number} quantidade de pontos alterados
         */
        function normalizarPontosNaRede(rede) {
            const r = rede || redeAtivaProjeto();
            let alterados = 0;
            const outra = r.id === '220/380' ? '127/220' : '220/380';
            const foto = (obj, campoPot) => ({ tensao: Number(obj.tensao), nome: String(obj.nome || ''), pot: Number(obj[campoPot]) });
            const ajustar = (obj, campoPot) => {
                // volta para a rede de origem: restaura tensão, nome e potência originais se o ponto não foi
                // editado depois da conversão (ex.: torneira de 127 V que virou 220 V na rede 220/380 V)
                const conv = obj.conversaoRede;
                if (conv && conv.de === r.id) {
                    const atual = foto(obj, campoPot);
                    const inalterado = atual.tensao === conv.para.tensao && atual.nome === conv.para.nome && atual.pot === conv.para.pot;
                    delete obj.conversaoRede;
                    if (inalterado) {
                        obj.tensao = conv.original.tensao; obj.nome = conv.original.nome; obj[campoPot] = conv.original.pot;
                        return true;
                    }
                }
                const antes = foto(obj, campoPot);
                const tri = obj.tipo === 'TUE' && NBR5410.ehCargaTrifasica(obj);
                const v = NBR5410.tensaoNaRede(obj, r);
                let mudou = false;
                if (Number(obj.tensao) !== v) { obj.tensao = v; mudou = true; }
                if (r.fn === 220 && /127\s?V/.test(obj.nome || '')) { obj.nome = obj.nome.replace(/127\s?V/g, '220V'); mudou = true; }
                const iFase = tri ? NBR5410.correntePorFaseNoNome(obj.nome) : null;
                if (iFase) {
                    const pot = NBR5410.potenciaTrifasicaPorCorrente(iFase, r);
                    if (Number(obj[campoPot]) !== pot) { obj[campoPot] = pot; mudou = true; }
                }
                if (mudou) {
                    // guarda o cadastro na rede de origem para a volta exata
                    if (obj.conversaoRede && obj.conversaoRede.de === outra) obj.conversaoRede.para = foto(obj, campoPot);
                    else obj.conversaoRede = { de: outra, original: antes, para: foto(obj, campoPot) };
                }
                return mudou;
            };
            (state.pontosEletricos || []).forEach(pt => { if (ajustar(pt, 'pot')) alterados++; });
            (state.comodos || []).forEach(c => (c.cargas || []).forEach(cg => ajustar(Object.assign(cg, { tipo: cg.tipo || 'TUE' }), 'potencia')));
            return alterados;
        }

        /** Adota no projeto o sistema (mono, bi ou trifásico) exigido pela categoria de atendimento. */
        function aplicarSistemaDaCategoria() {
            const d = (typeof dadosUltimaDemandaCalculada !== 'undefined') ? dadosUltimaDemandaCalculada : null;
            if (!d || !d.sistemaCategoria || !state.alimentacaoExterna) return;
            state.alimentacaoExterna.sistema = d.sistemaCategoria;
            if (typeof sincronizarSeletorSistemaEntrada === 'function') sincronizarSeletorSistemaEntrada();
            atualizarTudo();
            if (typeof reconstruirCena3D === 'function') reconstruirCena3D();
            if (typeof mostrarNotificacaoToast === 'function') mostrarNotificacaoToast(`Sistema de alimentação alterado para ${d.sistemaCategoria}: circuitos redistribuídos nas fases.`, 'sucesso');
        }

        /** Descrição do método de queda de tensão e da isolação adotados (premissas e memorial). */
        function textoMetodoQuedaNBR() {
            const p = obterParametrosNBR();
            const iso = NBR5410.obterIsolacao(p.isolacao);
            if (p.metodoQueda !== 'detalhado') return `Queda de tensão pelo método simplificado: ΔV = 2·ρ·L·Ib/S (monofásico) e √3·ρ·L·Ib/S (trifásico), ρ = 0,0221 Ω·mm²/m (cobre a 70 °C). Isolação ${iso.rotulo}.`;
            const rho = NBR5410.resistividadeCobre(iso.temperaturaServico);
            return `Queda de tensão pelo método detalhado: ΔV = k·L·Ib·(ρθ/S·cos φ + X·sen φ), ρ${iso.temperaturaServico} = ${rho.toFixed(4).replace('.', ',')} Ω·mm²/m (cobre, isolação ${iso.rotulo}), X = 0,08 mΩ/m a partir de 25 mm², cos φ 1 nas cargas resistivas e nos carregadores veiculares e 0,95 nas demais.`;
        }

        /** Método da queda de tensão (premissas): 'simplificado' (padrão) ou 'detalhado'. */
        function alterarMetodoQueda(metodo) {
            obterParametrosNBR().metodoQueda = metodo === 'detalhado' ? 'detalhado' : 'simplificado';
            sincronizarControlesParametrosNBR();
            atualizarTudo();
        }

        /** Isolação dos condutores (premissas): PVC 70 °C (padrão) ou EPR/XLPE 90 °C. */
        function alterarIsolacaoCabos(isolacao) {
            obterParametrosNBR().isolacao = NBR5410.obterIsolacao(isolacao).id;
            sincronizarControlesParametrosNBR();
            atualizarTudo();
        }

        /** Troca a rede de BT do projeto (premissas): 127/220 V ou 220/380 V. */
        function alterarRedeTensao(id) {
            const p = obterParametrosNBR();
            const nova = NBR5410.obterRede(id);
            if (p.redeTensao === nova.id) { atualizarInterfaceRede(); return; }
            p.redeTensao = nova.id;
            const n = normalizarPontosNaRede(nova);
            atualizarInterfaceRede();
            atualizarTudo();
            if (typeof reconstruirCena3D === 'function') reconstruirCena3D();
            if (typeof mostrarNotificacaoToast === 'function') {
                mostrarNotificacaoToast(`Rede ${nova.rotulo}: ${n} ponto(s) ajustado(s) — TUGs e iluminação em ${nova.fn} V (F+N), aparelhos de 220 V ${nova.fn === 220 ? 'entre fase e neutro' : 'entre fases'}${nova.fn === 220 ? ', trifásicos em 380 V' : ''}.`, 'sucesso');
            }
        }

        /** Seletores, rótulos e catálogo da interface conforme a rede do projeto. */
        function atualizarInterfaceRede() {
            const r = redeAtivaProjeto();
            const sel = document.getElementById('selRedeTensao');
            if (sel) sel.value = r.id;
            const lbl = document.getElementById('lblRedeTensaoNBR');
            if (lbl) {
                lbl.textContent = r.fn === 220
                    ? 'F+N 220 V em TUGs, iluminação e aparelhos de 220 V; F+F 380 V; trifásico 3F+N em 380 V.'
                    : 'F+N 127 V em TUGs e iluminação; aparelhos de 220 V entre fases (F+F); trifásico 3F+N em 220 V.';
            }
            document.querySelectorAll('[data-rede-rotulo]').forEach(el => {
                const tipo = el.getAttribute('data-rede-rotulo');
                el.textContent = tipo === 'fn' ? `${r.fn}V` : (tipo === 'ff' ? `${r.ff}V` : (tipo === 'tue' ? `${r.fn === 220 ? '220V F+N' : '220V'}` : `${r.fn}V/${r.ff}V`));
            });
            const opcoesSistema = { bifasico: `Bifásico ${r.rotulo} (2 Fases + Neutro + Terra = 4 Condutores)`, trifasico: `Trifásico ${r.rotulo} (3 Fases + Neutro + Terra = 5 Condutores)`, monofasico: `Monofásico ${r.fn} V (Fase + Neutro + Terra = 3 Condutores)` };
            const selSist = document.getElementById('selSistemaEntrada');
            if (selSist) Array.from(selSist.options).forEach(o => { if (opcoesSistema[o.value]) o.textContent = opcoesSistema[o.value]; });
            if (typeof atualizarOpcoesTensaoRede === 'function') atualizarOpcoesTensaoRede();
            if (typeof setupSugestoesBR === 'function') setupSugestoesBR();
            if (typeof popularSelectModalPontoPredefinido === 'function') popularSelectModalPontoPredefinido();
        }

        function sincronizarControlesParametrosNBR() {
            const p = obterParametrosNBR();
            atualizarInterfaceRede();
            const inpN = document.getElementById('inpCircuitosAgrupados');
            const inpT = document.getElementById('inpTemperaturaAmbiente');
            const lbl = document.getElementById('lblFatoresCorrecaoNBR');
            if (inpN) inpN.value = p.circuitosAgrupados;
            if (inpT) inpT.value = p.temperaturaAmbiente;
            const chkProprio = document.getElementById('chkTueEletrodutoProprio');
            if (chkProprio) chkProprio.checked = p.tueEletrodutoProprio !== false;
            const inpS = document.getElementById('inpSobraCaixa');
            const inpR = document.getElementById('inpReservaCabos');
            if (inpS) inpS.value = p.sobraCaixaM;
            if (inpR) inpR.value = p.reservaCabosPct;
            renderizarPassagemCabosPavimentos();
            if (lbl) {
                const fca = NBR5410.fatorAgrupamento(p.circuitosAgrupados);
                const fct = NBR5410.fatorTemperatura(p.temperaturaAmbiente, p.isolacao);
                lbl.textContent = `FCA ${fca.toFixed(2)} × FCT ${fct.toFixed(2)} = ${(fca * fct).toFixed(2)} × Iz`;
            }
            const selQ = document.getElementById('selMetodoQueda');
            if (selQ) selQ.value = p.metodoQueda === 'detalhado' ? 'detalhado' : 'simplificado';
            const selIso = document.getElementById('selIsolacaoCabos');
            if (selIso) selIso.value = NBR5410.obterIsolacao(p.isolacao).id;
            const lblQ = document.getElementById('lblMetodoQuedaNBR');
            if (lblQ) lblQ.textContent = textoMetodoQuedaNBR();
        }

        /** Passagem dos cabos de cada pavimento (pela laje ou pelo piso) na aba do quadro. */
        function renderizarPassagemCabosPavimentos() {
            const alvo = document.getElementById('lblPassagemCabosPavs');
            if (!alvo) return;
            const pavs = (state.pavimentos || []).slice().sort((a, b) => (Number(a.nivel) || 0) - (Number(b.nivel) || 0));
            alvo.innerHTML = pavs.map(pv => {
                const tp = pv.tipoPassagemCabos || state.tipoPassagemCabos || 'teto';
                return `<label class="flex items-center gap-1.5"><span class="text-slate-400">${escHtml(pv.nome)} (pé-direito ${String(Number(pv.alturaPeDireito) || 2.8).replace('.', ',')} m):</span>
                    <select onchange="alterarPassagemCabos(this.value, ${argJsEmAtributo(pv.id)})" class="bg-slate-900 border border-slate-700 text-amber-300 font-bold px-2 py-1 rounded">
                        <option value="teto" ${tp !== 'chao' ? 'selected' : ''}>Pela laje (desce pelas paredes)</option>
                        <option value="chao" ${tp === 'chao' ? 'selected' : ''}>Pelo piso (sobe pelas paredes)</option>
                    </select></label>`;
            }).join('');
        }

        function atualizarTabelas() {
            renderizarPassagemCabosPavimentos();
            const rede = redeAtivaProjeto();
            normalizarPontosNaRede(rede);      // modelos, catálogo e atalhos vêm em 127/220 V
            // 1. Determina quais cômodos entram no cálculo (respeita regime de imóveis)
            let comodosParaCalcular = state.comodos;
            let ehUnidadeEspecifica = false;
            let imovelAtivo = null;

            if (state.regimeImovel === 'imoveis_separados' && state.unidadeQdtAtivaId !== 'todos') {
                imovelAtivo = state.imoveis.find(i => i.id === state.unidadeQdtAtivaId);
                if (imovelAtivo && imovelAtivo.pavimentos && imovelAtivo.pavimentos.length > 0) {
                    comodosParaCalcular = state.comodos.filter(c => imovelAtivo.pavimentos.includes(c.pavimentoId));
                    ehUnidadeEspecifica = true;
                }
            }

            const qdtCx = state.qdtPos.x + state.qdtPos.w / 2;
            const qdtCy = state.qdtPos.y + state.qdtPos.h / 2;

            // Um grupo de circuitos por quadro: a casa inteira ou, com imóveis separados, cada unidade
            const consolidado = state.regimeImovel === 'imoveis_separados' && !ehUnidadeEspecifica;
            let grupos = [{ imovel: ehUnidadeEspecifica ? imovelAtivo : null, comodos: comodosParaCalcular }];
            if (consolidado && (state.imoveis || []).length) {
                grupos = state.imoveis.map(im => ({ imovel: im, comodos: state.comodos.filter(c => (im.pavimentos || []).includes(c.pavimentoId)) }));
                const sobra = state.comodos.filter(c => !grupos.some(g => g.comodos.includes(c)));
                if (sobra.length) grupos.push({ imovel: null, comodos: sobra });
            }
            grupos.forEach(g => Object.assign(g, montarCircuitosTerminais(g.comodos, rede, g.imovel)));
            const totIlum = grupos.reduce((s, g) => s + g.ilum, 0);
            const totTug = grupos.reduce((s, g) => s + g.tug, 0);

            // circuitos dedicados da automação residencial (rack/nobreak e painel), quando incluída no projeto
            const circuitosAutomacao = (!ehUnidadeEspecifica && typeof obterCircuitosAutomacao === 'function') ? obterCircuitosAutomacao() : [];
            grupos[0].circuitos = grupos[0].circuitos.concat(circuitosAutomacao);
            const circuitosFinais = [].concat(...grupos.map(g => g.circuitos));

            // Distribuição dos circuitos nas fases equilibrando a carga (js/nbr5410.js)
            const distFases = NBR5410.distribuirFases(circuitosFinais, state.alimentacaoExterna && state.alimentacaoExterna.sistema);
            state.cargaPorFaseNBR = distFases;
            circuitosFinais.forEach((circ, index) => {
                circ.num = index + 1;
                circ.fase = distFases.fases[index];
            });

            // Circuito de cada ponto e de cada cômodo: o mesmo mapa no diagrama unifilar e nas metragens
            const potIlum = Object.assign({}, ...grupos.map(g => g.potIlum));
            const potPonto = {};
            state.pontosEletricos.forEach(pt => { potPonto[pt.id] = Number(pt.pot) || 0; });
            const mapa = Unifilar.atribuirCircuitos(circuitosFinais, potIlum, potPonto);
            mapa.polos = {};
            circuitosFinais.forEach(c => { mapa.polos[c.num] = (c.polos === '2P' && c.tipo === 'TUE' && NBR5410.tueComNeutro(c.nome)) ? '2P+N' : c.polos; });
            state.unifilar = mapa;
            const medicao = medirCircuitosProjeto(comodosParaCalcular, circuitosFinais, mapa, potIlum, potPonto);

            circuitosFinais.forEach(circ => {
                // comprimento digitado pelo projetista: muda na mesma proporção o fio e a queda de tensão
                const compManual = state.comprimentosManuaisCircuitos[circ.num];
                circ.ehManual = compManual !== undefined;
                circ.rota = circ.ehManual ? compManual : circ.rotaCad;
                circ.fatorComprimento = circ.rota / circ.rotaCad;
                circ.distanciaCritica *= circ.fatorComprimento;

                // Dimensionamento normativo (Ib ≤ In ≤ Iz, queda de tensão, eletroduto, IDR) — js/nbr5410.js
                NBR5410.dimensionarCircuito(circ, obterParametrosNBR());
                if (circ.polos === '3P' && distFases.sistema !== 'trifasico') {
                    circ.alertas.push('Circuito trifásico (3F+N) exige alimentação trifásica: altere o sistema de alimentação do Ponto de Entrada para trifásico ou use um aparelho monofásico/bifásico.');
                    circ.conforme = false;
                }
                if (distFases.sistema === 'monofasico' && circ.polos === '2P') {
                    circ.alertas.push(rede.fn === 220
                        ? `Sistema monofásico não tem duas fases: o aparelho de ${rede.ff} V entre fases exige sistema bifásico ou trifásico (ou use a versão de 220 V, F+N).`
                        : 'Sistema monofásico não tem duas fases: com rede de 127 V, use aparelho de 127 V ou altere o sistema para bifásico; na rede 220/380 V (premissas) o aparelho de 220 V é ligado entre fase e neutro.');
                    circ.conforme = false;
                }
            });

            state.circuitosCalculados = circuitosFinais;
            state.circuitos = circuitosFinais;

            // Fios e eletrodutos do projeto, já com as seções dimensionadas (lista de materiais e mão de obra)
            const porNumero = {};
            circuitosFinais.forEach(c => { porNumero[c.num] = { secao: c.secaoMm2, secaoPE: c.secaoPE, fator: c.fatorComprimento }; });
            state.metragensProjeto = Object.assign({ trechos: medicao.trechos, porCircuito: medicao.porCircuito },
                Metragens.consolidar(medicao.trechos, porNumero, NBR5410.dimensionarEletrodutoPorOcupacao));

            // DR 30 mA obrigatório pelos ambientes que o circuito atende (NBR 5410 5.1.3.2.2):
            // a) locais com banheira ou chuveiro (inclusive a iluminação); b)/c) tomadas em áreas
            // externas ou que possam alimentar equipamentos no exterior (varanda, garagem...);
            // d) tomadas de cozinha, copa, lavanderia, área de serviço e áreas molhadas.
            // TUE: mantido sempre com DR (critério conservador do projeto).
            const comodoPorId = new Map(state.comodos.map(c => [String(c.id), c]));
            const pontoPorId = new Map(state.pontosEletricos.map(pt => [String(pt.id), pt]));
            const ehExterno = n => /varanda|sacada|garag|extern|quintal|jardim|piscina|churrasq|gourmet|terra[çc]o|[áa]rea descoberta/i.test(n || '');
            const temChuveiro = c => /banh|ducha/i.test(c.nome || '') ||
                state.pontosEletricos.some(pt => pt.comodoId === c.id && pt.tipo === 'TUE' && /chuveiro|banheira|hidromassagem|ducha/i.test(pt.nome || ''));
            circuitosFinais.forEach(circ => {
                let obrig = circ.tipo === 'TUE';
                if (circ.tipo === 'Iluminação') {
                    obrig = Object.keys(mapa.ilumPorComodo).some(id => mapa.ilumPorComodo[id] === circ.num && comodoPorId.has(id) && temChuveiro(comodoPorId.get(id)));
                } else if (circ.tipo === 'TUG') {
                    obrig = Object.keys(mapa.porPonto).some(id => {
                        if (mapa.porPonto[id] !== circ.num) return false;
                        const pt = pontoPorId.get(id);
                        const c = pt && comodoPorId.get(String(pt.comodoId));
                        if (!c) return false;
                        const classe = NBR5410.classificarAmbiente(c.nome);
                        return classe === 'banheiro' || classe === 'cozinha_servico' || classe === 'varanda' || ehExterno(c.nome);
                    });
                }
                circ.drObrigatorio = obrig;
                circ.idrTag = obrig ? 'IDR 30mA (Obrigatório)' : 'IDR 30mA (Geral)';
            });

            // Eletroduto do trecho compartilhado pelos circuitos agrupados (premissa do FCA)
            const parNBR = obterParametrosNBR();
            state.trechoAgrupadoNBR = (parNBR.circuitosAgrupados > 1)
                ? NBR5410.dimensionarTrechoAgrupado(circuitosFinais.filter(c => !c.eletrodutoProprio), parNBR.circuitosAgrupados) : null;
            const lblFases = document.getElementById('lblCargaFasesNBR');
            if (lblFases && state.cargaPorFaseNBR) {
                const d = state.cargaPorFaseNBR;
                const pct = Math.round(d.desequilibrio * 100);
                const cor = pct <= 10 ? 'text-emerald-300' : (pct <= 20 ? 'text-amber-300' : 'text-red-300');
                lblFases.innerHTML = `<i class="fa-solid fa-scale-balanced text-sky-400"></i> Carga por fase: ` +
                    Object.entries(d.cargaPorFase).map(([f, v]) => `<strong class="font-mono">${f} ${(v / 1000).toFixed(2).replace('.', ',')} kVA</strong>`).join(' • ') +
                    (Object.keys(d.cargaPorFase).length > 1 ? ` — desequilíbrio <strong class="font-mono ${cor}">${pct}%</strong>` : '');
            }
            const lblTrecho = document.getElementById('lblTrechoAgrupadoNBR');
            if (lblTrecho) {
                const t = state.trechoAgrupadoNBR;
                lblTrecho.innerHTML = t
                    ? `<i class="fa-solid fa-circle-info text-sky-400"></i> Trecho com ${t.circuitos.length} circuitos agrupados (pior caso: C${t.circuitos.join(', C')}): ` +
                      `<strong class="font-mono ${t.atende ? 'text-emerald-300' : 'text-red-300'}">${t.rotulo}</strong> de ocupação ` +
                      `(${t.numCondutores} condutores, máx. ${Math.round(t.taxaMax * 100)}% — item 6.2.11.1.6)`
                    : '';
            }

            // Renderiza Tabela de Circuitos
            const tb = document.getElementById('tbCircuitos');
            if (tb) {
                tb.innerHTML = '';
                circuitosFinais.forEach(c => {
                    const tr = document.createElement('tr');
                    tr.className = 'hover:bg-slate-800/40';
                    tr.innerHTML = `
                        <td class="p-3 font-bold text-amber-400">${c.num}</td>
                        <td class="p-3 font-semibold text-slate-300 font-mono text-[11px]">${c.andar}</td>
                        <td class="p-3 font-semibold text-white">${c.nome}${(c.alertas && c.alertas.length) ? `<div class="mt-1 text-[10px] font-bold text-red-300"><i class="fa-solid fa-triangle-exclamation"></i> ${c.alertas.join(' ')}</div>` : ''}</td>
                        <td class="p-3"><span class="px-2 py-0.5 rounded border text-[10px] font-bold ${c.tipo === 'TUE' ? 'bg-blue-900/40 text-blue-300 border-blue-500/40' : (c.tipo === 'TUG' ? 'bg-emerald-900/40 text-emerald-300 border-emerald-500/40' : 'bg-slate-800 text-amber-300 border-amber-500/40')}">${c.tipo}</span></td>
                        <td class="p-3 font-mono text-slate-300">${c.pot}</td>
                        <td class="p-3 font-mono text-slate-300">${c.ib}</td>
                        <td class="p-3 font-bold font-mono ${c.ampacidadeOk ? 'text-emerald-400' : 'text-red-400'}" title="Iz corrigida ${c.izCorrigida.toFixed(1)} A (FCA ${c.fca.toFixed(2)} × FCT ${c.fct.toFixed(2)}) • PE ${c.secaoPE} mm² (Tab. 58)">${c.cabo}</td>
                        <td class="p-3 font-bold font-mono text-amber-300">${c.disj}</td>
                        <td class="p-3 font-bold text-amber-400">Curva ${c.curva}</td>
                        <td class="p-3"><span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-950 border border-slate-700 text-slate-300">Fase ${c.fase}</span></td>
                        <td class="p-3">
                            <div class="flex items-center gap-1.5" title="Percurso do circuito, com todas as derivações: ${c.rota} m • Comprimento usado na queda de tensão: ${Math.round(c.distanciaCritica)} m">
                                <input type="number" step="0.5" min="1" value="${c.rota}" 
                                    onchange="definirComprimentoManualCircuito(${c.num}, this.value)"
                                    class="w-16 bg-slate-950 border ${c.ehManual ? 'border-amber-500/80 text-amber-300 font-bold' : 'border-slate-800 text-blue-400'} font-mono px-1.5 py-1 rounded text-xs focus:ring-1 focus:ring-amber-400 outline-none text-center">
                                <span class="text-slate-400 font-mono text-xs">m</span>
                                ${c.ehManual ? `<button onclick="restaurarComprimentoCadCircuito(${c.num})" class="text-amber-400 hover:text-amber-300 p-0.5" title="Voltar ao comprimento medido no desenho (${c.rotaCad} m)"><i class="fa-solid fa-rotate-left text-[10px]"></i></button>` : `<span class="text-[9px] bg-slate-800 text-slate-500 px-1 py-0.5 rounded font-mono" title="Medido no desenho • queda de tensão calculada com ${Math.round(c.distanciaCritica)} m">CAD</span>`}
                            </div>
                        </td>
                        <td class="p-3">
                            <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold ${c.quedaTensaoOk ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-red-500/20 text-red-300 border border-red-500/40'}">
                                ${c.quedaStatus}
                            </span>
                        </td>
                        <td class="p-3">
                            <span class="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-950 text-sky-300 border border-slate-700">
                                ${c.eletroduto}
                            </span>
                        </td>
                        <td class="p-3">
                            <span class="px-1.5 py-0.5 rounded text-[9px] font-bold ${c.idrTag.includes('Obrigatório') ? 'bg-purple-950/80 text-purple-300 border border-purple-500/40' : 'bg-slate-950 text-slate-400 border border-slate-800'}">
                                ${c.idrTag}
                            </span>
                        </td>
                    `;
                    tb.appendChild(tr);
                });
            }

            // =====================================================================
            // DIMENSIONAMENTO DA DEMANDA CONFORME NORMA DA CONCESSIONÁRIA LOCAL (NBR 5410 ITEM 9.5.2)
            // =====================================================================
            const sistemaAlimAtual = (ehUnidadeEspecifica && imovelAtivo && imovelAtivo.sistema) ? imovelAtivo.sistema : ((state.alimentacaoExterna && state.alimentacaoExterna.sistema) || state.sistemaAlimentacao || 'bifasico');
            const todosTuesDoProjeto = [].concat(...grupos.map(g => g.tues));

            const calculoDemanda = calcularDemandaConcessionaria(totIlum, totTug, todosTuesDoProjeto, sistemaAlimAtual, state.concessionariaId || 'cpfl');
            dadosUltimaDemandaCalculada = calculoDemanda;

            const potTotalW = calculoDemanda.cargaInstaladaTotalKW * 1000.0;
            const potDemandaKW = calculoDemanda.demandaTotalKW;
            const potDemandakVA = calculoDemanda.demandaTotalkVA;
            const tensaoAlim = (sistemaAlimAtual === 'monofasico') ? rede.fn : rede.ff;
            const corrGeral = (potDemandaKW * 1000) / tensaoAlim;

            // Disjuntor e Cabo Geral calculados segundo Norma da Concessionária e NBR 5410
            let caboGeral = calculoDemanda.categoriaAtend.cabo || '10.0 mm²';
            let disjGeral = calculoDemanda.categoriaAtend.disj || '50 A';

            // Atualiza o painel da Concessionária
            const elNomeConc = document.getElementById('lblNomeConcessionaria');
            const elNormaConc = document.getElementById('lblNormaConcessionaria');
            const elCargaKW = document.getElementById('lblCargaInstaladakW');
            const elCargakVA = document.getElementById('lblCargaInstaladakVA');
            const elFdGlobal = document.getElementById('lblFatorDemandaGlobal');
            const elDemKW = document.getElementById('lblDemandaCalculadakW');
            const elDemkVA = document.getElementById('lblDemandaCalculadakVA');
            const elCatAtend = document.getElementById('lblCategoriaAtendimento');
            const elDisjConc = document.getElementById('lblDisjuntorConcessionaria');
            const elRamalConc = document.getElementById('lblRamalConcessionaria');
            const elEletroConc = document.getElementById('lblEletrodutoEntradaConc');

            if (elNomeConc) elNomeConc.innerText = calculoDemanda.concessionaria.nome;
            if (elNormaConc) elNormaConc.innerText = calculoDemanda.concessionaria.norma;
            if (elCargaKW) elCargaKW.innerText = calculoDemanda.cargaInstaladaTotalKW.toFixed(2) + ' kW';
            if (elCargakVA) elCargakVA.innerText = (calculoDemanda.cargaInstaladaTotalKW / 0.95).toFixed(2) + ' kVA';
            if (elFdGlobal) elFdGlobal.innerText = (calculoDemanda.fatorDemandaGlobal * 100).toFixed(1) + ' %';
            if (elDemKW) elDemKW.innerText = calculoDemanda.demandaTotalKW.toFixed(2) + ' kW';
            if (elDemkVA) elDemkVA.innerText = calculoDemanda.demandaTotalkVA.toFixed(2) + ' kVA';
            if (elCatAtend) elCatAtend.innerText = calculoDemanda.categoriaAtend.id + ' (' + calculoDemanda.categoriaAtend.tipo + ')';
            if (elDisjConc) elDisjConc.innerText = calculoDemanda.categoriaAtend.disj;
            if (elRamalConc) elRamalConc.innerText = calculoDemanda.categoriaAtend.cabo;
            if (elEletroConc) elEletroConc.innerText = 'Eletroduto ' + calculoDemanda.categoriaAtend.tubo;

            const alimCx = state.alimentacaoExterna.x + state.alimentacaoExterna.w / 2;
            const alimCy = state.alimentacaoExterna.y + state.alimentacaoExterna.h / 2;
            const distPxAlim = Math.sqrt(Math.pow(qdtCx - alimCx, 2) + Math.pow(qdtCy - alimCy, 2));
            const distCadAlim = Math.max(4, tetoMetros((distPxAlim / state.escala) + 3.0));
            const distAlimUsada = (ehUnidadeEspecifica && imovelAtivo && imovelAtivo.distancia) ? imovelAtivo.distancia : ((state.alimentacaoExterna && state.alimentacaoExterna.distanciaManual) || distCadAlim);

            // o padrão de entrada (ramal, alimentador, disjuntor geral) segue a categoria da distribuidora:
            // se a demanda não cabe no sistema escolhido, a categoria migra (ex.: bifásico → trifásico)
            let sistemaUsado = calculoDemanda.sistemaCategoria || (state.alimentacaoExterna && state.alimentacaoExterna.sistema) || 'bifasico';
            if (ehUnidadeEspecifica && imovelAtivo && imovelAtivo.sistema && !calculoDemanda.migrouSistema) {
                sistemaUsado = imovelAtivo.sistema;
            }

            let numCondutores = 4;
            let detCondutores = '2x Fases, 1x Neutro, 1x Terra';
            if (sistemaUsado === 'trifasico') {
                numCondutores = 5;
                detCondutores = '3x Fases, 1x Neutro, 1x Terra';
            } else if (sistemaUsado === 'monofasico') {
                numCondutores = 3;
                detCondutores = '1x Fase, 1x Neutro, 1x Terra';
            }

            const totalMetrosAlimentador = numCondutores * distAlimUsada;

            const elDistAlimInput = document.getElementById('numDistAlimExterna');
            if (elDistAlimInput && state.alimentacaoExterna.distanciaManual) {
                elDistAlimInput.value = state.alimentacaoExterna.distanciaManual;
            } else if (elDistAlimInput) {
                elDistAlimInput.placeholder = distCadAlim;
            }

            const prefixoDesc = (ehUnidadeEspecifica && imovelAtivo) ? `[${imovelAtivo.nome || 'Unidade'}] ` : (state.regimeImovel === 'imoveis_separados' ? '[Centro Medição Coletivo] ' : '');

            document.getElementById('lblQtdCondutoresRamal').innerText = `${numCondutores} Condutores (${sistemaUsado.toUpperCase()})`;
            document.getElementById('lblDetFiosRamal').innerText = `${prefixoDesc}${detCondutores}`;
            document.getElementById('lblBitolaAlimExterna').innerText = caboGeral;
            document.getElementById('lblMetragemTotalCaboAlim').innerText = `${totalMetrosAlimentador} m`;
            document.getElementById('lblFormulaCaboAlim').innerText = `${numCondutores} condutores × ${distAlimUsada}m`;

            // Alimentador conforme a NBR 5410: Iz (B1, condutores carregados do sistema) ≥ disjuntor
            // geral, PE pela Tabela 58 e queda total (alimentador + terminal) ≤ 5% — a seção da
            // concessionária é mantida como mínimo
            const quedaTerminalMax = circuitosFinais.reduce((m, c) => Math.max(m, Number(c.deltaVPct) || 0), 0);
            const alimNBR = NBR5410.dimensionarAlimentador({
                inDisjuntor: parseInt(disjGeral, 10) || 0,
                secaoMinima: parseFloat(caboGeral) || 0,
                sistema: sistemaUsado,
                comprimento: distAlimUsada,
                demandaKVA: calculoDemanda.demandaTotalkVA,
                quedaTerminalMaxPct: quedaTerminalMax,
                temperaturaAmbiente: obterParametrosNBR().temperaturaAmbiente,
                tensaoFN: rede.fn,
                metodoQueda: obterParametrosNBR().metodoQueda,
                isolacao: obterParametrosNBR().isolacao
            });
            state.alimentadorNBR = alimNBR;
            caboGeral = NBR5410.formatarSecao(alimNBR.secao).replace(/^(\d+) mm²$/, '$1.0 mm²');
            document.getElementById('lblBitolaAlimExterna').innerText = caboGeral;
            const notaAlim = document.getElementById('lblNotaAlimentadorNBR');
            if (notaAlim) {
                const conc = calculoDemanda.concessionaria;
                const avisosRede = [];
                const nomesSist = { monofasico: 'monofásico', bifasico: 'bifásico', trifasico: 'trifásico' };
                if (calculoDemanda.migrouSistema) {
                    const de = nomesSist[NBR5410.normalizarSistema(sistemaAlimAtual)], para = nomesSist[calculoDemanda.sistemaCategoria];
                    avisosRede.push(`<span class="block text-amber-300 mt-0.5"><i class="fa-solid fa-triangle-exclamation"></i> A demanda de ${calculoDemanda.demandaTotalkVA.toFixed(1).replace('.', ',')} kVA dá ${calculoDemanda.ibFaseSistema.toFixed(1).replace('.', ',')} A por fase no ${de}, acima do maior disjuntor ${de} de ${escHtml(conc.nome)} (${calculoDemanda.maiorDisjuntorSistema} A): o padrão de entrada passa a ${para} (${escHtml(calculoDemanda.categoriaAtend.id)}, ${escHtml(calculoDemanda.categoriaAtend.disj)}). `
                        + (ehUnidadeEspecifica ? '' : `<button type="button" onclick="aplicarSistemaDaCategoria()" class="ml-1 px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold">Mudar o projeto para ${para}</button>`) + '</span>');
                }
                if (calculoDemanda.excedeCategorias) avisosRede.push(`<span class="block text-rose-400 mt-0.5">A demanda de ${calculoDemanda.demandaTotalkVA.toFixed(1).replace('.', ',')} kVA passa da maior categoria de ${escHtml(conc.nome)}: consulte a distribuidora (atendimento em média tensão ou entrada especial).</span>`);
                if (!calculoDemanda.atendeRede) {
                    const redesConc = NBR5410.redesDaConcessionaria(conc);
                    const outra = redesConc.length === 1 ? NBR5410.obterRede(redesConc[0]) : null;
                    avisosRede.push(`<span class="block text-rose-400 mt-0.5">${escHtml(conc.nome)} informa tensão ${escHtml(conc.tensao)}: confirme com a distribuidora se a rede ${rede.rotulo} existe no local.`
                        + (outra ? ` <button type="button" onclick="alterarRedeTensao('${outra.id}')" class="ml-1 px-2 py-0.5 rounded bg-rose-500 hover:bg-rose-400 text-white font-bold">Usar a rede ${outra.rotulo}</button>` : '') + '</span>');
                }
                else if (calculoDemanda.categoriasEstimadas) avisosRede.push(`<span class="block text-amber-400 mt-0.5">Categorias de ${escHtml(conc.nome)} cadastradas para outra rede: limites de demanda estimados para ${rede.rotulo} pela razão das tensões (confira a norma ${escHtml(conc.norma)}).</span>`);
                notaAlim.innerHTML = `Rede ${rede.rotulo}${calculoDemanda.fonteCategorias ? ` • Categorias: ${escHtml(calculoDemanda.fonteCategorias)}` : ` • <span class="text-amber-300">Categorias de referência (confira a norma ${escHtml(conc.norma)} vigente)</span>`} • Iz ${alimNBR.izCorrigida.toFixed(0)} A (B1, ${alimNBR.condutoresCarregados} carregados) • ΔV ${alimNBR.quedaPct.toFixed(1)}% (total ${alimNBR.quedaTotalPct.toFixed(1)}% ≤ 5%)`
                    + (alimNBR.aumentouPorNorma ? ` • <span class="text-amber-400">maior que o da concessionária (${calculoDemanda.categoriaAtend.cabo})</span>` : '')
                    + avisosRede.join('')
                    + alimNBR.alertas.map(a => `<span class="block text-rose-400 mt-0.5">${escHtml(a)}</span>`).join('');
            }
            document.getElementById('lblCaboGeral').innerText = caboGeral;
            const lblTipoCabo = document.getElementById('lblTipoCaboAlimentador');
            if (lblTipoCabo) lblTipoCabo.innerText = NBR5410.obterIsolacao(obterParametrosNBR().isolacao).id === 'epr' ? 'Cobre Flexível 0,6/1 kV (EPR/XLPE 90°C)' : 'Cobre Flexível 750V (PVC 70°C)';
            document.getElementById('lblTerraGeral').innerText = NBR5410.formatarSecao(alimNBR.secaoPE).replace(/^(\d+) mm²$/, '$1.0 mm²');
            document.getElementById('lblDisjGeral').innerText = disjGeral;
            // Um quadro por grupo (a casa, a unidade escolhida ou cada unidade): disjuntor geral, alimentador,
            // DPS, IDRs e caixa. O desenho do quadro e a lista de materiais leem daqui.
            const extrasDin = (typeof obterDispositivosDinAutomacaoQdc === 'function') ? obterDispositivosDinAutomacaoQdc() : [];
            state.quadros = grupos.map((g, idx) => {
                let sistema = sistemaUsado, inGeral = parseInt(disjGeral, 10) || 0, alimentador = alimNBR, categoria = calculoDemanda.categoriaAtend;
                if (consolidado) {
                    const dem = calcularDemandaConcessionaria(g.ilum, g.tug, g.tues, (g.imovel && g.imovel.sistema) || sistemaAlimAtual, state.concessionariaId || 'cpfl');
                    categoria = dem.categoriaAtend;
                    sistema = dem.sistemaCategoria || (g.imovel && g.imovel.sistema) || sistemaUsado;
                    inGeral = parseInt(categoria.disj, 10) || 0;
                    alimentador = NBR5410.dimensionarAlimentador({
                        inDisjuntor: inGeral, secaoMinima: parseFloat(categoria.cabo) || 0, sistema,
                        comprimento: (g.imovel && g.imovel.distancia) || distAlimUsada, demandaKVA: dem.demandaTotalkVA,
                        // a queda do ramal coletivo já consumiu parte do limite desta unidade
                        quedaTerminalMaxPct: g.circuitos.reduce((m, c) => Math.max(m, Number(c.deltaVPct) || 0), 0) + (Number(alimNBR.quedaPct) || 0),
                        temperaturaAmbiente: obterParametrosNBR().temperaturaAmbiente, tensaoFN: rede.fn,
                        metodoQueda: obterParametrosNBR().metodoQueda, isolacao: obterParametrosNBR().isolacao
                    });
                }
                return Object.assign({
                    nome: g.imovel ? g.imovel.nome : 'Quadro geral', imovelId: g.imovel ? g.imovel.id : null, sistema, inGeral, categoria,
                    alimentador, distancia: (consolidado && g.imovel && g.imovel.distancia) || distAlimUsada, circuitos: g.circuitos
                }, NBR5410.montarQuadro({
                    circuitos: g.circuitos, sistema, configIdr: state.tipoConfigIdr || 'idr_geral',
                    esquema: state.esquemaAterramento || 'TN-S', inGeral, modelo: state.modeloIdr, tensaoFF: rede.ff,
                    extras: idx === 0 ? extrasDin : []
                }));
            });
            // imóveis separados vistos juntos: ramal da rede até o centro de medição, antes dos alimentadores
            state.ramalColetivo = consolidado ? {
                nome: 'Ramal coletivo', sistema: sistemaUsado, inGeral: parseInt(disjGeral, 10) || 0, secao: alimNBR.secao, secaoPE: alimNBR.secaoPE,
                distancia: distAlimUsada, categoria: calculoDemanda.categoriaAtend
            } : null;
            state.planoIdr = state.quadros[0].planoIdr;
            const idrsPlano = state.planoIdr.idrs;
            document.getElementById('lblIdrGeral').innerText = !idrsPlano.length
                ? ((state.esquemaAterramento === 'TN-C') ? 'Sem DR (TN-C)' : 'DDR em cada circuito')
                : `${idrsPlano.length > 1 ? idrsPlano.length + ' × ' : ''}IDR ${idrsPlano[0].polos} ${idrsPlano[0].corrente} A / ${idrsPlano[0].sensibilidade} mA`;

            // Quantitativo Consolidado de Materiais Avançado NBR 5410
            const materiaisDetalhados = calcularQuantitativoMateriaisCompleto(comodosParaCalcular, circuitosFinais);
            renderizarTabelaMateriaisCompleta(materiaisDetalhados);

            renderizarQuadroDIN();
            // painel de pendências do projeto (js/app/18-pendencias.js)
            if (typeof renderizarPendencias === 'function') renderizarPendencias();
        }

