/* PRO-ELÉTRICA CAD — 02-projetos-historico.js
   Projetos, checkpoints, sanitização de textos, desfazer/refazer, aba Arquivos e pasta projetos/.
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */
        // =========================================================================
        // SISTEMA DE PROJETOS, PONTOS DE SALVAMENTO (CHECKPOINTS) & ARQUIVOS
        // =========================================================================

        let _timerToast = null;
        function mostrarNotificacaoToast(mensagem, tipo = 'sucesso') {
            const toast = document.getElementById('toastNotificacao');
            const txt = document.getElementById('toastMensagem');
            const icone = document.getElementById('toastIcone');
            if (!toast || !txt) return;

            // no celular fica acima da barra de abas inferior
            const base = 'fixed bottom-20 lg:bottom-6 left-3 right-3 sm:left-auto sm:right-6 sm:max-w-md z-[60] bg-slate-900 border text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 text-xs transition-all duration-300';
            const estilos = {
                sucesso: ['border-emerald-500', 'fa-circle-check text-emerald-400'],
                aviso: ['border-amber-500', 'fa-triangle-exclamation text-amber-400'],
                info: ['border-sky-500', 'fa-circle-info text-sky-400'],
                erro: ['border-red-500', 'fa-circle-xmark text-red-400']
            };
            const [borda, ic] = estilos[tipo] || estilos.erro;
            txt.textContent = mensagem;
            toast.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
            toast.className = `${base} ${borda} opacity-100 translate-y-0`;
            if (icone) icone.innerHTML = `<i class="fa-solid ${ic} text-base"></i>`;

            clearTimeout(_timerToast);
            _timerToast = setTimeout(() => {
                toast.className = `${base} ${borda} pointer-events-none opacity-0 translate-y-4`;
            }, 3500);
        }

        // =========================================================================
        // SEGURANÇA: TEXTOS VINDOS DE ARQUIVOS, SERVIDOR OU NAVEGADOR
        // Nomes de cômodos, pontos e projetos são exibidos via innerHTML em vários
        // pontos do app. Para que um arquivo .proeletrica (ou DXF) de terceiros não
        // consiga injetar HTML/JavaScript, os caracteres que abrem tags, atributos e
        // strings são trocados por equivalentes tipográficos visualmente iguais.
        // =========================================================================
        // Escapa texto para inserir em HTML (títulos de anúncios, nomes de itens com aspas...)
        function escHtml(v) {
            return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
        }

        // Também neutraliza:
        //  - "&" que começa uma referência de caractere (&#39; &quot; &lt;...): dentro de um atributo
        //    onclick="f('...')" o navegador decodifica a referência ANTES de rodar o JavaScript, e um
        //    &#39; virava uma aspa de verdade, saindo da string;
        //  - "\" (barra invertida): em onclick="f('a\', 'b')" ela escapa a aspa e junta os argumentos.
        // A exceção das imagens (data URL) vale só para data URL em base64, que não tem nenhum
        // caractere perigoso — antes qualquer texto começando com "data:" passava sem tratamento.
        const _MAPA_TEXTO_SEGURO = { '<': '‹', '>': '›', '"': '”', "'": '’', '`': 'ˋ', '\\': '∖', '&': '＆' };
        const _DATA_URL_BASE64 = /^data:[A-Za-z0-9.+/-]+(;[A-Za-z0-9.+=-]+)*;base64,[A-Za-z0-9+/=]*$/;
        function textoSeguro(v) {
            if (typeof v !== 'string' || _DATA_URL_BASE64.test(v)) return v;
            return v.replace(/[<>"'`\\]|&(?=[#A-Za-z])/g, c => _MAPA_TEXTO_SEGURO[c]);
        }
        // chaves que mexeriam no protótipo dos objetos do estado (arquivo de projeto adulterado)
        const _CHAVES_PROIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);
        function sanitizarTextosProfundo(v) {
            if (typeof v === 'string') return textoSeguro(v);
            if (Array.isArray(v)) return v.map(sanitizarTextosProfundo);
            if (v && typeof v === 'object') {
                const o = {};
                Object.keys(v).forEach(k => { if (!_CHAVES_PROIBIDAS.has(k)) o[textoSeguro(k)] = sanitizarTextosProfundo(v[k]); });
                return o;
            }
            return v;
        }
        // Argumento de função para uso dentro de onclick="...": string JS com aspas escapadas para HTML
        function argJsEmAtributo(v) {
            return JSON.stringify(String(v)).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        }
        // Varredura leve dos nomes editáveis (cobre também o que o usuário digita)
        function sanitizarNomesEstado() {
            const limpar = lista => (lista || []).forEach(o => { if (o && typeof o.nome === 'string') o.nome = textoSeguro(o.nome); });
            limpar(state.comodos); limpar(state.pontosEletricos); limpar(state.pavimentos);
            limpar(state.imoveis); limpar(state.escadas); limpar(state.anotacoes);
            (state.transicoes || []).forEach(t => { if (t) { t.nomeA = textoSeguro(t.nomeA); t.nomeB = textoSeguro(t.nomeB); } });
            if (state.projetoAtual && typeof state.projetoAtual.nome === 'string') state.projetoAtual.nome = textoSeguro(state.projetoAtual.nome);
        }

        /** Nome do projeto no cabeçalho igual ao do projeto aberto. */
        function sincronizarNomeProjetoHeader() {
            const inp = document.getElementById('inputNomeProjetoHeader');
            const nome = (state.projetoAtual && state.projetoAtual.nome) || '';
            if (inp && nome && inp.value !== nome) inp.value = nome;
        }
        document.addEventListener('DOMContentLoaded', sincronizarNomeProjetoHeader);

        /** Seletor "Sistema" do Ponto de Entrada igual ao do projeto (mono, bi ou trifásico). */
        function sincronizarSeletorSistemaEntrada() {
            const sel = document.getElementById('selSistemaEntrada');
            const v = (state.alimentacaoExterna && state.alimentacaoExterna.sistema) || 'bifasico';
            if (sel && sel.value !== v) sel.value = v;
        }

        function exportarSnapshotEstado() {
            return {
                projetoAtual: JSON.parse(JSON.stringify(state.projetoAtual)),
                pavimentos: JSON.parse(JSON.stringify(state.pavimentos)),
                pavimentoAtivoId: state.pavimentoAtivoId,
                comodos: JSON.parse(JSON.stringify(state.comodos)),
                pontosEletricos: JSON.parse(JSON.stringify(state.pontosEletricos)),
                eletrodutoWaypoints: JSON.parse(JSON.stringify(state.eletrodutoWaypoints || {})),
                curvasPorComodo: true,        // chave = id do cômodo (antes: posição do cômodo no andar)
                transicoes: JSON.parse(JSON.stringify(state.transicoes || [])),
                escadas: JSON.parse(JSON.stringify(state.escadas || [])),
                imoveis: JSON.parse(JSON.stringify(state.imoveis || [])),
                regimeImovel: state.regimeImovel || 'mesmo_imovel',
                unidadeQdtAtivaId: state.unidadeQdtAtivaId || 'todos',
                qdtPos: { ...state.qdtPos },
                prumadaPos: { ...state.prumadaPos },
                prumadaAtiva: state.prumadaAtiva !== false,
                alimentacaoExterna: { ...state.alimentacaoExterna },
                parametrosNBR: { ...obterParametrosNBR() },

                // Configurações do Terreno Total (Lote)
                terreno: state.terreno ? JSON.parse(JSON.stringify(state.terreno)) : null,

                // Escala de Desenho CAD
                escala: state.escala || 40,

                // Desenhos Vetoriais e Underlay
                linhasMaoLivre: JSON.parse(JSON.stringify(state.linhasMaoLivre || [])),
                cadUnderlay: JSON.parse(JSON.stringify(state.cadUnderlay || [])),
                exibirCadUnderlay: state.exibirCadUnderlay !== false,

                // Infraestrutura Elétrica e Concessionária
                tipoPassagemCabos: state.tipoPassagemCabos || 'teto',
                concessionariaId: state.concessionariaId || 'cpfl',
                ufProjeto: state.ufProjeto || null,
                comprimentosManuaisCircuitos: JSON.parse(JSON.stringify(state.comprimentosManuaisCircuitos || {})),
                cargasFormulario: JSON.parse(JSON.stringify(state.cargasFormulario || [])),

                // Espessura Normativa das Paredes (NBR 15575)
                espessuraParede: state.espessuraParede || 0.15,

                // Parâmetros do Quadro Real de Distribuição (NBR 5410)
                esquemaAterramento: state.esquemaAterramento || 'TN-S',
                tipoConfigIdr: state.tipoConfigIdr || 'idr_geral',
                modeloIdr: state.modeloIdr || null,
                maoDeObra: state.maoDeObra ? JSON.parse(JSON.stringify(state.maoDeObra)) : null,
                // Automação residencial (aba Automação): nível, tecnologia, lista editada, hub, painel e nobreak
                automacao: state.automacao ? JSON.parse(JSON.stringify(state.automacao)) : null,
                estiloInstalacoes: state.estiloInstalacoes || 'unifilar',
                modoFiacaoQuadro: state.modoFiacaoQuadro !== false,
                modoCanaletasQuadro: state.modoCanaletasQuadro || 'abertas',
                modoVisualQuadro: state.modoVisualQuadro || 'interno',

                // Modos de CAD, Snapping e Legenda
                snapMagnetico: state.snapMagnetico !== false,
                exibirLegendaTransicoes: state.exibirLegendaTransicoes !== false,
                exibirRotulosTransicoesTexto: !!state.exibirRotulosTransicoesTexto,
                exibirRotulosInstalacoes: !!state.exibirRotulosInstalacoes,
                exibirGabaritoFantasma: state.exibirGabaritoFantasma !== false,

                // Modos e Visualizações 3D
                exibirLajesPiso3D: state.exibirLajesPiso3D !== false,
                exibirLajesTeto3D: state.exibirLajesTeto3D !== false,
                filtroPavimento3d: state.filtroPavimento3d || 'todos',
                filtroElemento3d: state.filtroElemento3d || 'todos',
                raioX3d: !!state.raioX3d,
                explodido3d: !!state.explodido3d,

                // Estado de Fixação dos Cômodos (Trava contra movimentação acidental)
                comodosFixados: !!state.comodosFixados,

                // Tabela de Preços e Cotações Personalizadas (Metros & Rolos)
                tabelaPrecos: state.tabelaPrecos ? JSON.parse(JSON.stringify(state.tabelaPrecos)) : null,

                // Onde o usuário parou (aba e ferramentas ativas)
                abaAtiva: state.abaAtiva || 'planta',
                ferramentaAtiva: state.ferramentaAtiva || 'select',
                ferramentaInstalacoes: state.ferramentaInstalacoes || 'mover_pontos'
            };
        }

        /** Projetos antigos: a curva era guardada pela posição do cômodo no andar (1, 2, 3...). */
        function migrarCurvasParaComodos() {
            const antigas = state.eletrodutoWaypoints || {}, novas = {};
            (state.pavimentos || []).forEach(pav => {
                state.comodos.filter(c => c.pavimentoId === pav.id).forEach((c, idx) => {
                    const wps = antigas[idx + 1];
                    if (Array.isArray(wps) && wps.length) novas[c.id] = JSON.parse(JSON.stringify(wps));
                });
            });
            state.eletrodutoWaypoints = novas;
        }

        function restaurarSnapshotEstado(snapshot) {
            if (!snapshot) return;
            snapshot = sanitizarTextosProfundo(snapshot);
            if (snapshot.projetoAtual) state.projetoAtual = JSON.parse(JSON.stringify(snapshot.projetoAtual));
            sincronizarNomeProjetoHeader();
            if (snapshot.pavimentos) state.pavimentos = JSON.parse(JSON.stringify(snapshot.pavimentos));
            if (snapshot.pavimentoAtivoId) state.pavimentoAtivoId = snapshot.pavimentoAtivoId;
            if (snapshot.comodos) state.comodos = JSON.parse(JSON.stringify(snapshot.comodos));
            if (snapshot.pontosEletricos) state.pontosEletricos = JSON.parse(JSON.stringify(snapshot.pontosEletricos));
            if (snapshot.eletrodutoWaypoints) {
                state.eletrodutoWaypoints = JSON.parse(JSON.stringify(snapshot.eletrodutoWaypoints));
                if (!snapshot.curvasPorComodo) migrarCurvasParaComodos();
            }
            if (snapshot.transicoes) state.transicoes = JSON.parse(JSON.stringify(snapshot.transicoes));
            state.escadas = snapshot.escadas ? JSON.parse(JSON.stringify(snapshot.escadas)) : [];
            if (snapshot.imoveis) state.imoveis = JSON.parse(JSON.stringify(snapshot.imoveis));
            if (snapshot.regimeImovel) state.regimeImovel = snapshot.regimeImovel;
            if (snapshot.unidadeQdtAtivaId) state.unidadeQdtAtivaId = snapshot.unidadeQdtAtivaId;
            if (snapshot.qdtPos) state.qdtPos = { ...snapshot.qdtPos };
            if (snapshot.prumadaPos) state.prumadaPos = { ...snapshot.prumadaPos };
            if (snapshot.prumadaAtiva !== undefined) state.prumadaAtiva = snapshot.prumadaAtiva;
            if (snapshot.esquemaAterramento) state.esquemaAterramento = snapshot.esquemaAterramento;
            if (snapshot.tipoConfigIdr) state.tipoConfigIdr = snapshot.tipoConfigIdr;
            state.modeloIdr = (snapshot.modeloIdr && typeof snapshot.modeloIdr === 'object') ? {
                polos: ['auto', '2P', '4P'].includes(snapshot.modeloIdr.polos) ? snapshot.modeloIdr.polos : 'auto',
                corrente: Number(snapshot.modeloIdr.corrente) > 0 ? Number(snapshot.modeloIdr.corrente) : 'auto',
                sensibilidade: Number(snapshot.modeloIdr.sensibilidade) === 300 ? 300 : 30,
                tipo: snapshot.modeloIdr.tipo === 'A' ? 'A' : 'AC'
            } : null;
            if (snapshot.estiloInstalacoes === 'colorido' || snapshot.estiloInstalacoes === 'unifilar') state.estiloInstalacoes = snapshot.estiloInstalacoes;
            // Mão de obra: modo, valores editados, horas, BDI e opções (só números e chaves conhecidas)
            const mo = snapshot.maoDeObra;
            if (mo && typeof mo === 'object') {
                const numeros = o => { const r = {}; Object.keys(o || {}).forEach(k => { if (/^[A-Za-z]{1,40}$/.test(k) && isFinite(Number(o[k])) && Number(o[k]) >= 0) r[k] = Number(o[k]); }); return r; };
                state.maoDeObra = {
                    modo: ['ponto', 'percentual', 'm2', 'horas'].includes(mo.modo) ? mo.modo : 'ponto',
                    tabela: numeros(mo.tabela), horas: numeros(mo.horas),
                    bdiPct: Math.max(0, Math.min(200, Number(mo.bdiPct) || 0)),
                    incluirAterramento: mo.incluirAterramento !== false, incluirPadrao: !!mo.incluirPadrao,
                    regiao: typeof mo.regiao === 'string' ? textoSeguro(mo.regiao).slice(0, 60) : ''
                };
            } else {
                state.maoDeObra = null;
            }
            // Automação residencial: só chaves e valores conhecidos (js/app/17-automacao.js)
            state.automacao = (snapshot.automacao && typeof sanitizarConfigAutomacao === 'function') ? sanitizarConfigAutomacao(snapshot.automacao) : null;
            if (snapshot.modoFiacaoQuadro !== undefined) state.modoFiacaoQuadro = snapshot.modoFiacaoQuadro;
            if (snapshot.modoCanaletasQuadro) state.modoCanaletasQuadro = snapshot.modoCanaletasQuadro;
            if (snapshot.modoVisualQuadro) state.modoVisualQuadro = snapshot.modoVisualQuadro;
            if (snapshot.alimentacaoExterna) state.alimentacaoExterna = { ...snapshot.alimentacaoExterna };
            sincronizarSeletorSistemaEntrada();
            // Projetos antigos (sem parâmetros) passam a usar a premissa padrão de 3 circuitos / 30 °C
            state.parametrosNBR = { ...NBR5410.PARAMETROS_PADRAO, ...(snapshot.parametrosNBR || {}) };
            if (typeof sincronizarControlesParametrosNBR === 'function') sincronizarControlesParametrosNBR();
            if (snapshot.tabelaPrecos) state.tabelaPrecos = JSON.parse(JSON.stringify(snapshot.tabelaPrecos));

            // Terreno Total (Lote) - Preserva fielmente as medidas e configurações salvas
            if (snapshot.terreno) {
                state.terreno = JSON.parse(JSON.stringify(snapshot.terreno));
                if (state.terreno.largura && state.terreno.comprimento) {
                    state.terreno.customizado = true;
                }
            } else if (!state.terreno) {
                if (typeof ajustarTerrenoAosComodos === 'function') ajustarTerrenoAosComodos();
            }

            // Escala de Desenho CAD
            if (snapshot.escala) {
                state.escala = snapshot.escala;
                const pct = Math.round((snapshot.escala / 35.0) * 100);
                document.querySelectorAll('.lbl-zoom-cad-pct').forEach(el => el.innerText = pct + '%');
            }

            // Linhas Livres e CAD Underlay
            if (snapshot.linhasMaoLivre) state.linhasMaoLivre = JSON.parse(JSON.stringify(snapshot.linhasMaoLivre));
            if (snapshot.cadUnderlay) state.cadUnderlay = JSON.parse(JSON.stringify(snapshot.cadUnderlay));
            if (snapshot.exibirCadUnderlay !== undefined) {
                state.exibirCadUnderlay = snapshot.exibirCadUnderlay;
                const chkUnderlay = document.getElementById('chkCadUnderlay');
                if (chkUnderlay) chkUnderlay.checked = snapshot.exibirCadUnderlay;
            }

            // Infraestrutura Elétrica e Concessionária
            if (snapshot.tipoPassagemCabos) state.tipoPassagemCabos = snapshot.tipoPassagemCabos;
            if (snapshot.concessionariaId) {
                state.concessionariaId = snapshot.concessionariaId;
            } else if (snapshot.concessionaria) {
                state.concessionariaId = snapshot.concessionaria;
            } else if (snapshot.projeto && snapshot.projeto.concessionaria) {
                state.concessionariaId = snapshot.projeto.concessionaria;
            }
            state.ufProjeto = snapshot.ufProjeto && NBR5410.REGIAO_DA_UF[snapshot.ufProjeto] ? snapshot.ufProjeto : null;
            if (snapshot.comprimentosManuaisCircuitos) state.comprimentosManuaisCircuitos = JSON.parse(JSON.stringify(snapshot.comprimentosManuaisCircuitos));
            if (snapshot.cargasFormulario) state.cargasFormulario = JSON.parse(JSON.stringify(snapshot.cargasFormulario));

            // Espessura Normativa das Paredes
            if (snapshot.espessuraParede !== undefined) {
                state.espessuraParede = snapshot.espessuraParede;
                const txtCm = `${Math.round(state.espessuraParede * 100)} cm`;
                const lblToolbar = document.getElementById('lblEspessuraParedeCadToolbar');
                if (lblToolbar) lblToolbar.innerText = txtCm;
                const lblToolbarInst = document.getElementById('lblEspessuraParedeInstToolbar');
                if (lblToolbarInst) lblToolbarInst.innerText = txtCm;
            }

            // Snapping Magnético
            if (snapshot.snapMagnetico !== undefined) {
                state.snapMagnetico = snapshot.snapMagnetico;
                const btnSnap = document.getElementById('btnToggleSnapMagnetico');
                if (btnSnap) {
                    if (state.snapMagnetico) {
                        btnSnap.classList.add('bg-cyan-500/20', 'text-cyan-300', 'border-cyan-500/40');
                        btnSnap.classList.remove('bg-slate-900', 'text-slate-400', 'border-slate-800');
                        btnSnap.title = 'Snap Magnético: LIGADO';
                    } else {
                        btnSnap.classList.remove('bg-cyan-500/20', 'text-cyan-300', 'border-cyan-500/40');
                        btnSnap.classList.add('bg-slate-900', 'text-slate-400', 'border-slate-800');
                        btnSnap.title = 'Snap Magnético: DESLIGADO';
                    }
                }
            }

            // Legenda e Rótulos de Transições
            if (snapshot.exibirLegendaTransicoes !== undefined) {
                state.exibirLegendaTransicoes = snapshot.exibirLegendaTransicoes;
            }
            if (snapshot.exibirRotulosTransicoesTexto !== undefined) {
                state.exibirRotulosTransicoesTexto = snapshot.exibirRotulosTransicoesTexto;
                const chkRot = document.getElementById('chkRotulosTransicoes');
                if (chkRot) chkRot.checked = snapshot.exibirRotulosTransicoesTexto;
            }
            if (snapshot.exibirRotulosInstalacoes !== undefined) state.exibirRotulosInstalacoes = snapshot.exibirRotulosInstalacoes;
            if (snapshot.exibirGabaritoFantasma !== undefined) state.exibirGabaritoFantasma = snapshot.exibirGabaritoFantasma;

            // Modos 3D
            if (snapshot.exibirLajesPiso3D !== undefined) state.exibirLajesPiso3D = snapshot.exibirLajesPiso3D;
            if (snapshot.exibirLajesTeto3D !== undefined) state.exibirLajesTeto3D = snapshot.exibirLajesTeto3D;
            if (snapshot.filtroPavimento3d) {
                state.filtroPavimento3d = snapshot.filtroPavimento3d;
                renderizarFiltroAndares3d();
            }
            if (snapshot.filtroElemento3d) state.filtroElemento3d = snapshot.filtroElemento3d;
            if (snapshot.raioX3d !== undefined) {
                state.raioX3d = snapshot.raioX3d;
                const btnX = document.getElementById('btn3dRaioX');
                if (btnX) btnX.className = state.raioX3d ? 'px-3 py-1.5 rounded-xl font-bold bg-sky-500 text-slate-950 flex items-center gap-1.5 shadow' : 'px-3 py-1.5 rounded-xl font-bold bg-slate-800 hover:bg-slate-700 text-sky-400 border border-slate-700 flex items-center gap-1.5';
            }
            if (snapshot.explodido3d !== undefined) {
                state.explodido3d = snapshot.explodido3d;
                const btnExp = document.getElementById('btn3dExplodir');
                if (btnExp) btnExp.className = state.explodido3d ? 'px-3 py-1.5 rounded-xl font-bold bg-purple-500 text-white flex items-center gap-1.5 shadow' : 'px-3 py-1.5 rounded-xl font-bold bg-slate-800 hover:bg-slate-700 text-purple-400 border border-slate-700 flex items-center gap-1.5';
            }

            if (snapshot.ferramentaAtiva) state.ferramentaAtiva = snapshot.ferramentaAtiva;
            if (snapshot.ferramentaInstalacoes) state.ferramentaInstalacoes = snapshot.ferramentaInstalacoes;

            // Sincroniza alinhamento do terreno apenas se ele não tiver coordenadas x, y válidas
            if ((!state.terreno || state.terreno.x === undefined || state.terreno.y === undefined) && typeof ajustarTerrenoAosComodos === 'function') {
                ajustarTerrenoAosComodos();
            }

            // Restaura Estado de Fixação dos Cômodos
            state.comodosFixados = !!snapshot.comodosFixados;
            if (typeof atualizarBotaoFixarComodos === 'function') {
                atualizarBotaoFixarComodos();
            }

            renderizarSeletorPavimentos();
            renderListaComodosSidebar();
            renderizarBarraTransicoes();
            renderizarBotoesUnidadesQDT();
            atualizarTudo();
            reconstruirCena3D(true);
            if (typeof resetarCamera3D === 'function') {
                resetarCamera3D();
            }

            // Grava silenciosamente como estado ativo
            if (typeof salvarProjetoSilencioso === 'function') {
                salvarProjetoSilencioso();
            }

            // Volta literalmente onde o usuário parou (aba ativa)
            if (snapshot.abaAtiva && typeof trocarAba === 'function') {
                setTimeout(() => {
                    trocarAba(snapshot.abaAtiva);
                }, 60);
            }
        }

        // =========================================================================
        // MOTOR DE HISTÓRICO: DESFAZER E REFAZER (UNDO / REDO) & AUXILIARES
        // =========================================================================
        const _historicoUndo = [];
        const _historicoRedo = [];
        const HISTORICO_MAXIMO = 50;

        // Campos de navegação/visualização: mudar zoom, aba, filtros etc. não é uma "edição"
        const _CHAVES_FORA_DO_HISTORICO = new Set([
            'escala', 'abaAtiva', 'ferramentaAtiva', 'ferramentaInstalacoes', 'pavimentoAtivoId', 'unidadeQdtAtivaId',
            'exibirCadUnderlay', 'exibirLegendaTransicoes', 'exibirRotulosTransicoesTexto', 'exibirRotulosInstalacoes',
            'exibirGabaritoFantasma', 'exibirLajesPiso3D', 'exibirLajesTeto3D', 'filtroPavimento3d', 'filtroElemento3d',
            'raioX3d', 'explodido3d', 'modoVisualQuadro', 'modoFiacaoQuadro', 'modoCanaletasQuadro', 'snapMagnetico',
            'comodosFixados', 'ultimaModificacao', 'dataExportacao'
        ]);

        // Assinatura do CONTEÚDO do projeto: posições em metros relativas ao terreno,
        // para que zoom e pan (que movem todas as coordenadas em pixels) não contem como edição.
        function assinaturaConteudoProjeto(snap) {
            const e = snap.escala || 40;
            const ref = (snap.terreno && typeof snap.terreno.x === 'number') ? snap.terreno
                : ((snap.comodos && snap.comodos[0]) || { x: 0, y: 0 });
            const rx = ref.x || 0, ry = ref.y || 0;
            return JSON.stringify(snap, (k, v) => {
                if (_CHAVES_FORA_DO_HISTORICO.has(k)) return undefined;
                if (typeof v === 'number') {
                    if (/^x\d?$/.test(k)) return Math.round((v - rx) / e * 1000) / 1000;
                    if (/^y\d?$/.test(k)) return Math.round((v - ry) / e * 1000) / 1000;
                }
                return v;
            });
        }

        let _assinaturaConfirmada = null;
        let _snapshotConfirmado = null;
        let _historicoSuspensoAte = 0;
        let _timerHistorico = null;
        let _ponteiroPressionado = false;

        // Compara o projeto atual com o último estado confirmado; se o conteúdo mudou,
        // o estado anterior vai para a pilha de desfazer.
        function verificarAlteracaoHistorico() {
            if (Date.now() < _historicoSuspensoAte || typeof exportarSnapshotEstado !== 'function') return;
            let snap;
            try { snap = exportarSnapshotEstado(); } catch (e) { return; }
            const ass = assinaturaConteudoProjeto(snap);
            const json = JSON.stringify(snap);
            if (_assinaturaConfirmada !== null && ass !== _assinaturaConfirmada) {
                _historicoUndo.push(_snapshotConfirmado);
                if (_historicoUndo.length > HISTORICO_MAXIMO) _historicoUndo.shift();
                _historicoRedo.length = 0;
            }
            _assinaturaConfirmada = ass;
            _snapshotConfirmado = json;   // mantém também a visualização mais recente
        }

        function agendarVerificacaoHistorico(atrasoMs = 250) {
            clearTimeout(_timerHistorico);
            _timerHistorico = setTimeout(() => {
                if (_ponteiroPressionado) { agendarVerificacaoHistorico(300); return; }  // arraste em andamento
                verificarAlteracaoHistorico();
            }, atrasoMs);
        }

        // Fim de cada interação do usuário → verifica se houve edição
        document.addEventListener('pointerdown', () => { _ponteiroPressionado = true; }, true);
        document.addEventListener('pointerup', () => { _ponteiroPressionado = false; agendarVerificacaoHistorico(); }, true);
        document.addEventListener('pointercancel', () => { _ponteiroPressionado = false; agendarVerificacaoHistorico(); }, true);
        ['click', 'change', 'keyup'].forEach(ev => document.addEventListener(ev, () => agendarVerificacaoHistorico()));
        // operações assíncronas (abrir projeto do servidor, importações) — verificação periódica leve
        setInterval(() => { if (!_ponteiroPressionado && !document.hidden) verificarAlteracaoHistorico(); }, 1500);
        // estado inicial (após o app carregar o projeto salvo)
        window.addEventListener('load', () => setTimeout(verificarAlteracaoHistorico, 1200));

        // Mantida por compatibilidade: confirma alterações pendentes antes de uma ação
        function salvarEstadoParaHistorico() {
            verificarAlteracaoHistorico();
        }

        function restaurarDoHistorico(origem, destino, mensagem) {
            verificarAlteracaoHistorico();               // confirma o que estiver pendente
            if (origem.length === 0) return false;
            destino.push(_snapshotConfirmado);
            const alvo = JSON.parse(origem.pop());
            _historicoSuspensoAte = Date.now() + 600;     // a própria restauração não vira edição
            restaurarSnapshotEstado(alvo);
            const snap = exportarSnapshotEstado();
            _assinaturaConfirmada = assinaturaConteudoProjeto(snap);
            _snapshotConfirmado = JSON.stringify(snap);
            mostrarNotificacaoToast(mensagem, 'sucesso');
            return true;
        }

        function desfazerAcao() {
            try {
                if (!restaurarDoHistorico(_historicoUndo, _historicoRedo, 'Ação desfeita (Ctrl+Z)')) {
                    mostrarNotificacaoToast('Nenhuma ação anterior para desfazer.', 'aviso');
                }
            } catch (e) {
                console.warn('Erro ao desfazer:', e);
            }
        }

        function refazerAcao() {
            try {
                if (!restaurarDoHistorico(_historicoRedo, _historicoUndo, 'Ação refeita (Ctrl+Y)')) {
                    mostrarNotificacaoToast('Nenhuma ação para refazer.', 'aviso');
                }
            } catch (e) {
                console.warn('Erro ao refazer:', e);
            }
        }

        function duplicarProjetoAtual() {
            salvarProjetoAtualNoLocalStorage(true);      // o original fica gravado como está antes de virar cópia
            const novoId = 'proj_' + Date.now();
            const clone = JSON.parse(JSON.stringify(state.projetoAtual || {}));
            clone.id = novoId;
            clone.nome = ((clone.nome || 'Projeto')) + ' (Cópia)';
            clone.dataCriacao = clone.ultimaModificacao = new Date().toISOString();
            state.projetoAtual = clone;
            sincronizarNomeProjetoHeader();
            salvarProjetoAtualNoLocalStorage(true);
            if (typeof mostrarNotificacaoToast === 'function') {
                mostrarNotificacaoToast(`Projeto duplicado: "${clone.nome}"`, 'sucesso');
            }
        }

        function limparProjetoConfirmacao() {
            if (confirm('Deseja realmente limpar todos os cômodos e instalações do projeto?')) {
                salvarEstadoParaHistorico();
                state.comodos = [];
                state.pontosEletricos = [];
                state.transicoes = [];
                state.escadas = [];
                state.eletrodutoWaypoints = {};
                state.linhasMaoLivre = [];
                state.circuitosCalculados = [];
                state.pontoSelecionadoId = null;
                state.comodoEmEdicaoId = null;
                atualizarTudo();
                if (typeof reconstruirCena3D === 'function') reconstruirCena3D();
                if (typeof salvarProjetoSilencioso === 'function') salvarProjetoSilencioso();
                if (typeof mostrarNotificacaoToast === 'function') {
                    mostrarNotificacaoToast('Projeto limpo com sucesso.', 'aviso');
                }
            }
        }

        function confirmarCriacaoNovoProjeto() {
            if (typeof confirmarIniciarNovoProjeto === 'function') {
                confirmarIniciarNovoProjeto();
            }
        }

        /** Botão "Portas e vãos": leva ao painel das ligações entre cômodos, abaixo do desenho. */
        function mostrarPortasEVaos() {
            const painel = document.getElementById('painelTransicoes');
            if (!painel) return;
            painel.scrollIntoView({ behavior: 'smooth', block: 'center' });
            painel.classList.add('ring-2', 'ring-amber-400');
            setTimeout(() => painel.classList.remove('ring-2', 'ring-amber-400'), 1800);
            const vizinhos = (state.transicoes || []).some(t => t.pavimentoId === state.pavimentoAtivoId);
            if (!vizinhos) mostrarNotificacaoToast('Encoste dois cômodos no desenho para ligar com porta, vão ou parede.', 'info');
        }

        function toggleCotasExibicao() {
            if (typeof toggleGradeCotas === 'function') {
                toggleGradeCotas();
            }
        }


        function abrirModalAnotacao() {
            const texto = prompt('Digite a anotação para inserir no CAD:');
            if (texto && texto.trim()) {
                salvarEstadoParaHistorico();
                if (!state.linhasMaoLivre) state.linhasMaoLivre = [];
                state.linhasMaoLivre.push({
                    tipo: 'texto',
                    texto: texto.trim(),
                    // no centro da área visível da planta
                    x: (() => { const cv = document.getElementById('cadCanvas'); return cv ? larguraLogicaCanvas(cv) / 2 - 40 : 120; })(),
                    y: (() => { const cv = document.getElementById('cadCanvas'); return cv ? alturaLogicaCanvas(cv) / 2 : 120; })(),
                    cor: '#38bdf8',
                    tamanho: 14,
                    pavimentoId: state.pavimentoAtivoId
                });
                desenharCAD();
                desenharInstalacoes();
                if (typeof mostrarNotificacaoToast === 'function') {
                    mostrarNotificacaoToast('Anotação adicionada ao desenho!', 'sucesso');
                }
            }
        }

        // =====================================================================
        // ARMAZENAMENTO NO NAVEGADOR (js/armazenamento.js): IndexedDB com cópia em memória.
        // Cada gravação devolve uma Promise: o app só diz "salvo" quando gravou de fato.
        // =====================================================================
        const ArmazenamentoProjetos = Armazenamento.criarPadraoNavegador(window);
        const CHAVE_PROJETOS = 'proeletrica_projetos';                        // índice (sem o estado)
        const CHAVE_PROJETO_ATIVO = 'proeletrica_projeto_ativo';
        const chaveEstadoProjeto = id => 'proeletrica_projeto_estado_' + id;
        const chaveCheckpoints = id => 'proeletrica_checkpoints_' + id;                 // índice (sem o estado)
        const chaveEstadoCheckpoint = ckptId => 'proeletrica_checkpoint_estado_' + ckptId;
        const chaveUltimaCopia = id => 'proeletrica_ultima_copia_' + id;
        const MAX_CHECKPOINTS = 30;
        let _persistenciaPedida = false;

        function lerJSONArmazenado(chave, padrao) {
            try { const v = ArmazenamentoProjetos.getItem(chave); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; }
        }
        function gravarJSONArmazenado(chave, valor) {
            return ArmazenamentoProjetos.setItem(chave, JSON.stringify(valor));
        }
        /** Na primeira gravação feita pelo usuário, pede ao navegador para não apagar os dados do site. */
        function pedirPersistenciaArmazenamento() {
            if (_persistenciaPedida) return;
            _persistenciaPedida = true;
            Armazenamento.pedirPersistencia(window);
        }
        /** Espera todas as gravações terminarem; rejeita com a primeira falha (para desfazer só depois de todas). */
        function todasGravadas(promessas) {
            return Promise.allSettled(promessas).then(rs => {
                const falha = rs.find(r => r.status === 'rejected');
                if (falha) throw falha.reason;
            });
        }
        function avisarFalhaGravacao(oQue, erro) {
            mostrarNotificacaoToast(`${oQue} NÃO foi salvo: ${Armazenamento.descreverErro(erro)}. Baixe uma cópia em arquivo (.proeletrica) pelo menu Arquivo.`, 'erro');
        }

        /**
         * Pontos de restauração do projeto aberto (até 30, do mais novo ao mais antigo), sem o estado:
         * cada estado fica numa chave própria, para salvar um ponto não regravar os outros 29.
         * Converte o formato antigo, em que a lista trazia o estado de todos os pontos.
         */
        function listaCheckpointsProjeto() {
            const id = state.projetoAtual && state.projetoAtual.id;
            let lista = id ? lerJSONArmazenado(chaveCheckpoints(id), []) : [];
            if (!Array.isArray(lista)) return [];
            if (lista.some(c => c && c.estado)) {
                lista.forEach(c => {
                    if (c && c.estado) {
                        if (!ArmazenamentoProjetos.getItem(chaveEstadoCheckpoint(c.id))) gravarJSONArmazenado(chaveEstadoCheckpoint(c.id), c.estado).catch(() => {});
                        delete c.estado;
                    }
                });
                gravarJSONArmazenado(chaveCheckpoints(id), lista).catch(() => {});
            }
            return lista;
        }

        function salvarPontoRapido(nomePonto = null, silencioso = false) {
            const agora = new Date();
            const dataHoraStr = agora.toLocaleDateString('pt-BR') + ' ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            const nome = nomePonto || `Ponto ${dataHoraStr}`;

            let totalWatts = 0;
            state.pontosEletricos.forEach(p => totalWatts += (p.pot || 0));

            const novoCheckpoint = {
                id: 'ckpt_' + Date.now(),
                projetoId: state.projetoAtual.id,
                nome: nome,
                dataHora: dataHoraStr,
                timestamp: Date.now(),
                resumo: {
                    pavimentos: state.pavimentos.length,
                    comodos: state.comodos.length,
                    pontos: state.pontosEletricos.length,
                    potenciaKva: (totalWatts / 1000).toFixed(2)
                },
                estado: exportarSnapshotEstado()
            };

            const chave = chaveCheckpoints(state.projetoAtual.id);
            const anterior = listaCheckpointsProjeto();
            const textoAnterior = ArmazenamentoProjetos.getItem(chave);
            const { estado, ...registro } = novoCheckpoint;
            const lista = [registro].concat(anterior);
            const descartados = lista.slice(MAX_CHECKPOINTS);                               // fica com os 30 mais recentes
            const gravacao = todasGravadas([
                gravarJSONArmazenado(chaveEstadoCheckpoint(registro.id), estado),
                gravarJSONArmazenado(chave, lista.slice(0, MAX_CHECKPOINTS))
            ]);
            atualizarBadgePontosSalvos();
            renderizarListaCheckpoints();
            gravacao.then(() => {
                descartados.forEach(c => ArmazenamentoProjetos.removeItem(chaveEstadoCheckpoint(c.id)).catch(() => {}));
                pedirPersistenciaArmazenamento();
                if (!silencioso) mostrarNotificacaoToast(`Ponto de restauração "${nome}" salvo!`, 'sucesso');
            }, erro => {
                // a lista volta ao que continua gravado: não mostra um ponto que não ficou salvo
                ArmazenamentoProjetos.reverter(chave, textoAnterior);
                ArmazenamentoProjetos.reverter(chaveEstadoCheckpoint(registro.id), null);
                atualizarBadgePontosSalvos();
                renderizarListaCheckpoints();
                avisarFalhaGravacao(`O ponto de restauração "${nome}"`, erro);
            });
            return gravacao;
        }

        function salvarPontoRapidoComNome() {
            const agora = new Date();
            const padrao = 'Versão ' + agora.toLocaleDateString('pt-BR') + ' ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            const nome = prompt('Digite um nome ou descrição para este Ponto de Salvamento:', padrao);
            if (nome && nome.trim()) {
                salvarPontoRapido(nome.trim());
            }
        }

        function restaurarCheckpoint(ckptId) {
            const ckpt = listaCheckpointsProjeto().find(c => c.id === ckptId);
            const estadoCkpt = ckpt ? lerJSONArmazenado(chaveEstadoCheckpoint(ckpt.id), null) : null;
            if (!ckpt || !estadoCkpt) {
                alert('Ponto de salvamento não encontrado!');
                return;
            }

            if (confirm(`Deseja restaurar o projeto para "${ckpt.nome}" (${ckpt.dataHora})?\nAs alterações não salvas serão substituídas.`)) {
                restaurarSnapshotEstado(estadoCkpt);
                mostrarNotificacaoToast(`Projeto restaurado para: "${ckpt.nome}"`, 'sucesso');
                fecharModalGerenciarProjetos();
            }
        }

        function excluirCheckpoint(ckptId) {
            if (!confirm('Tem certeza que deseja excluir este Ponto de Salvamento?')) return;
            const lista = listaCheckpointsProjeto().filter(c => c.id !== ckptId);
            Promise.all([gravarJSONArmazenado(chaveCheckpoints(state.projetoAtual.id), lista), ArmazenamentoProjetos.removeItem(chaveEstadoCheckpoint(ckptId))])
                .catch(e => avisarFalhaGravacao('A exclusão do ponto de restauração', e));
            atualizarBadgePontosSalvos();
            renderizarListaCheckpoints();
            mostrarNotificacaoToast('Ponto de salvamento excluído.', 'aviso');
        }

        function atualizarBadgePontosSalvos() {
            const badge = document.getElementById('badgeContagemSalvos');
            if (!badge) return;
            badge.textContent = listaCheckpointsProjeto().length;
        }

        function renderizarListaCheckpoints() {
            const container = document.getElementById('listaCheckpointsContainer');
            if (!container) return;

            const lista = listaCheckpointsProjeto();

            if (lista.length === 0) {
                container.innerHTML = `
                    <div class="p-8 text-center text-slate-500 bg-slate-950/40 rounded-xl border border-dashed border-slate-800 space-y-2">
                        <i class="fa-regular fa-bookmark text-3xl text-slate-600 block"></i>
                        <p class="font-bold text-slate-400">Nenhum ponto de salvamento criado ainda.</p>
                        <p class="text-[11px]">Clique em "Criar Novo Ponto Agora" acima ou no botão "Salvar Ponto" no topo para criar sua primeira versão gravada.</p>
                    </div>`;
                return;
            }

            container.innerHTML = lista.map((ckpt, idx) => `
                <div class="bg-slate-950 p-3.5 rounded-xl border border-slate-800 hover:border-slate-700 transition flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div class="space-y-1">
                        <div class="flex items-center gap-2">
                            <span class="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center text-xs font-mono font-bold">
                                ${idx + 1}
                            </span>
                            <span class="font-bold text-white text-sm">${textoSeguro(ckpt.nome)}</span>
                            <span class="text-[10px] text-slate-400 bg-slate-900 px-2 py-0.5 rounded-md border border-slate-800">
                                <i class="fa-regular fa-clock"></i> ${ckpt.dataHora}
                            </span>
                        </div>
                        <div class="flex items-center gap-3 text-slate-400 text-[11px]">
                            <span><i class="fa-solid fa-layer-group text-sky-400"></i> ${ckpt.resumo.pavimentos} Pavimento(s)</span>
                            <span><i class="fa-solid fa-door-open text-amber-400"></i> ${ckpt.resumo.comodos} Cômodo(s)</span>
                            <span><i class="fa-solid fa-plug text-emerald-400"></i> ${ckpt.resumo.pontos} Ponto(s)</span>
                            <span><i class="fa-solid fa-bolt text-yellow-400"></i> ${ckpt.resumo.potenciaKva} kVA</span>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 w-full sm:w-auto justify-end">
                        <button onclick="restaurarCheckpoint('${ckpt.id}')" class="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3.5 py-1.5 rounded-lg transition flex items-center gap-1.5 shadow" title="Restaurar projeto para este estado">
                            <i class="fa-solid fa-rotate-left"></i> Restaurar
                        </button>
                        <button onclick="excluirCheckpoint('${ckpt.id}')" class="bg-slate-900 hover:bg-red-950/80 hover:text-red-400 text-slate-400 p-2 rounded-lg border border-slate-800 transition" title="Excluir este ponto">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </div>
            `).join('');
        }

        // --- GESTÃO DE PROJETOS SALVOS NO NAVEGADOR ---

        /**
         * Índice dos projetos salvos (sem o estado, que fica numa chave por projeto). Converte o formato
         * antigo, em que o índice trazia o estado completo de todos os projetos numa chave só.
         */
        function lerIndiceProjetosSalvos() {
            let lista = lerJSONArmazenado(CHAVE_PROJETOS, []);
            if (!Array.isArray(lista)) lista = [];
            if (lista.some(p => p && p.estado)) {
                lista.forEach(p => {
                    if (p && p.estado) {
                        if (!ArmazenamentoProjetos.getItem(chaveEstadoProjeto(p.id))) gravarJSONArmazenado(chaveEstadoProjeto(p.id), p.estado).catch(() => {});
                        delete p.estado;
                    }
                });
                gravarJSONArmazenado(CHAVE_PROJETOS, lista).catch(() => {});
            }
            return lista;
        }

        function salvarProjetoAtualNoLocalStorage(silencioso = false) {
            const lista = lerIndiceProjetosSalvos();

            state.projetoAtual.ultimaModificacao = new Date().toISOString();

            let totalWatts = 0;
            state.pontosEletricos.forEach(p => totalWatts += (p.pot || 0));

            const registro = {
                id: state.projetoAtual.id,
                nome: (state.projetoAtual && state.projetoAtual.nome) || 'Projeto Sem Nome',
                template: state.projetoAtual.template || 'personalizado',
                dataCriacao: state.projetoAtual.dataCriacao || new Date().toISOString(),
                ultimaModificacao: state.projetoAtual.ultimaModificacao,
                resumo: {
                    pavimentos: state.pavimentos.length,
                    comodos: state.comodos.length,
                    pontos: state.pontosEletricos.length,
                    potenciaKva: (totalWatts / 1000).toFixed(2)
                }
            };

            const idx = lista.findIndex(p => p.id === registro.id);
            if (idx >= 0) {
                lista[idx] = registro;
            } else {
                lista.unshift(registro);
            }

            const textoIndice = ArmazenamentoProjetos.getItem(CHAVE_PROJETOS);
            const textoEstado = ArmazenamentoProjetos.getItem(chaveEstadoProjeto(registro.id));
            const gravacao = todasGravadas([
                gravarJSONArmazenado(chaveEstadoProjeto(registro.id), exportarSnapshotEstado()),
                gravarJSONArmazenado(CHAVE_PROJETOS, lista)
            ]);
            renderizarListaProjetosSalvos();
            salvarProjetoSilencioso();
            gravacao.then(() => {
                pedirPersistenciaArmazenamento();
                if (!silencioso) mostrarNotificacaoToast(`Projeto "${registro.nome}" gravado no navegador!`, 'sucesso');
            }, erro => {
                // a lista de projetos volta ao que continua gravado
                ArmazenamentoProjetos.reverter(CHAVE_PROJETOS, textoIndice);
                ArmazenamentoProjetos.reverter(chaveEstadoProjeto(registro.id), textoEstado);
                renderizarListaProjetosSalvos();
                avisarFalhaGravacao(`O projeto "${registro.nome}"`, erro);
            });
            return gravacao;
        }

        /**
         * Indicador do topo: "Salvo às …" só depois de gravar de fato; "Salvando…" enquanto grava;
         * vermelho "Não salvo" quando a gravação falha (clique: baixar uma cópia em arquivo).
         */
        function atualizarIndicadorSalvamento(texto = null, erro = null) {
            const el = document.getElementById('txtStatusSalvamento');
            const caixa = document.getElementById('indicadorStatusSalvamento');
            const icone = caixa && caixa.querySelector('i');
            const ok = !erro;
            if (caixa) {
                caixa.className = `hidden xl:inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${ok ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30' : 'text-red-300 bg-red-500/15 border-red-500/50 cursor-pointer'}`;
                caixa.title = ok ? '' : 'Clique para baixar uma cópia do projeto (.proeletrica)';
                caixa.onclick = ok ? null : () => exportarArquivoProjeto();
            }
            if (icone) icone.className = ok ? 'fa-solid fa-circle-check text-emerald-400' : 'fa-solid fa-triangle-exclamation text-red-300';
            if (el) {
                const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                el.textContent = erro ? `Não salvo: ${Armazenamento.descreverErro(erro)}` : (texto || ('Salvo às ' + hora));
            }
        }

        let _falhaAutosaveAvisada = false;
        function salvarProjetoSilencioso() {
            let snapshot;
            try { snapshot = exportarSnapshotEstado(); } catch (e) { console.warn('Não foi possível montar o projeto para salvar:', e); return Promise.resolve(); }
            const gravacao = gravarJSONArmazenado(CHAVE_PROJETO_ATIVO, {
                id: state.projetoAtual?.id || 'proj_ativo',
                nome: state.projetoAtual?.nome || 'Projeto Residencial',
                timestamp: Date.now(),
                estado: snapshot
            });
            gravacao.then(() => {
                _falhaAutosaveAvisada = false;
                atualizarIndicadorSalvamento();
            }, erro => {
                atualizarIndicadorSalvamento(null, erro);
                // um aviso por sequência de falhas (o salvamento automático roda a cada edição)
                if (!_falhaAutosaveAvisada) { _falhaAutosaveAvisada = true; avisarFalhaGravacao('O salvamento automático', erro); }
            });
            return gravacao;
        }

        function carregarProjetoSalvo(projId) {
            const proj = lerIndiceProjetosSalvos().find(p => p.id === projId);
            const estadoSalvo = proj ? lerJSONArmazenado(chaveEstadoProjeto(proj.id), null) : null;
            if (!proj || !estadoSalvo) {
                alert('Projeto não encontrado!');
                return;
            }

            if (confirm(`Deseja abrir o projeto "${proj.nome}"?\nO trabalho atual será substituído.`)) {
                restaurarSnapshotEstado(estadoSalvo);
                mostrarNotificacaoToast(`Projeto "${proj.nome}" carregado com sucesso!`, 'sucesso');
                fecharModalGerenciarProjetos();
            }
        }

        function excluirProjetoSalvo(projId) {
            if (!confirm('Deseja realmente apagar este projeto salvo da memória do navegador?')) return;
            const lista = lerIndiceProjetosSalvos().filter(p => p.id !== projId);
            Promise.all([gravarJSONArmazenado(CHAVE_PROJETOS, lista), ArmazenamentoProjetos.removeItem(chaveEstadoProjeto(projId))])
                .catch(e => avisarFalhaGravacao('A exclusão do projeto', e));
            renderizarListaProjetosSalvos();
            mostrarNotificacaoToast('Projeto excluído da memória.', 'aviso');
        }

        function renderizarListaProjetosSalvos() {
            const container = document.getElementById('listaProjetosLocalStorageContainer');
            if (!container) return;
            atualizarUsoArmazenamento();

            const lista = lerIndiceProjetosSalvos();

            if (lista.length === 0) {
                container.innerHTML = `
                    <div class="p-8 text-center text-slate-500 bg-slate-950/40 rounded-xl border border-dashed border-slate-800 space-y-2">
                        <i class="fa-regular fa-folder text-3xl text-slate-600 block"></i>
                        <p class="font-bold text-slate-400">Nenhum projeto salvo no navegador ainda.</p>
                        <p class="text-[11px]">Clique em "Salvar Projeto Atual" acima para guardar uma cópia persistente nesta máquina.</p>
                    </div>`;
                return;
            }

            container.innerHTML = lista.map(proj => {
                const dataFormatada = new Date(proj.ultimaModificacao).toLocaleString('pt-BR');
                const ehOAtual = (proj.id === state.projetoAtual.id);
                return `
                <div class="bg-slate-950 p-4 rounded-xl border ${ehOAtual ? 'border-emerald-500/60 ring-1 ring-emerald-500/30' : 'border-slate-800'} hover:border-slate-700 transition flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div class="space-y-1">
                        <div class="flex items-center gap-2">
                            <span class="font-bold text-white text-sm">${textoSeguro(proj.nome)}</span>
                            ${ehOAtual ? '<span class="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full font-bold border border-emerald-500/40">Em Edição</span>' : ''}
                        </div>
                        <div class="flex items-center gap-3 text-slate-400 text-[11px]">
                            <span><i class="fa-regular fa-clock"></i> ${dataFormatada}</span>
                            <span><i class="fa-solid fa-layer-group text-sky-400"></i> ${proj.resumo.pavimentos} Pav.</span>
                            <span><i class="fa-solid fa-door-open text-amber-400"></i> ${proj.resumo.comodos} Cômodos</span>
                            <span><i class="fa-solid fa-plug text-emerald-400"></i> ${proj.resumo.pontos} Pontos</span>
                            <span><i class="fa-solid fa-bolt text-yellow-400"></i> ${proj.resumo.potenciaKva} kVA</span>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 w-full sm:w-auto justify-end">
                        <button onclick="carregarProjetoSalvo('${proj.id}')" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3.5 py-1.5 rounded-lg transition flex items-center gap-1.5 shadow">
                            <i class="fa-solid fa-folder-open"></i> Abrir
                        </button>
                        <button onclick="excluirProjetoSalvo('${proj.id}')" class="bg-slate-900 hover:bg-red-950/80 hover:text-red-400 text-slate-400 p-2 rounded-lg border border-slate-800 transition" title="Excluir projeto">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </div>`;
            }).join('');
        }

        // --- EXPORTAR E IMPORTAR ARQUIVOS .PROELETRICA ---

        function exportarArquivoProjeto() {
            const dadosCompletos = {
                software: 'PRO-ELÉTRICA CAD NBR 5410',
                versao: '2.5',
                dataExportacao: new Date().toISOString(),
                projeto: state.projetoAtual,
                estado: exportarSnapshotEstado()
            };

            const jsonStr = JSON.stringify(dadosCompletos, null, 2);
            const blob = new Blob([jsonStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const nomeArquivo = nomeArquivoObra('', 'proeletrica');      // "Suítes" vira "Suites", não "Su_tes"
            a.href = url;
            a.download = nomeArquivo;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            if (state.projetoAtual && state.projetoAtual.id) ArmazenamentoProjetos.setItem(chaveUltimaCopia(state.projetoAtual.id), String(Date.now())).catch(() => {});
            if (typeof renderizarPendencias === 'function') renderizarPendencias();
            mostrarNotificacaoToast(`Arquivo "${nomeArquivo}" baixado com sucesso!`, 'sucesso');
        }

        /** Uso do armazenamento do navegador, mostrado em "Meus projetos". */
        function atualizarUsoArmazenamento() {
            const lbl = document.getElementById('lblUsoArmazenamento');
            if (!lbl) return;
            const est = ArmazenamentoProjetos.estado();
            const mb = v => (v / 1048576).toFixed(v < 10485760 ? 1 : 0).replace('.', ',');
            const projeto = ArmazenamentoProjetos.tamanhoAproximado();
            Armazenamento.estimarUso(window).then(u => {
                const onde = est.backend === 'indexeddb' ? 'banco local do navegador (IndexedDB)' : (est.backend === 'localStorage' ? 'armazenamento limitado do navegador (≈ 5 MB)' : 'memória desta sessão (não fica salvo)');
                lbl.innerHTML = `<i class="fa-solid fa-database text-sky-400"></i> Projetos e pontos de restauração: ${mb(projeto)} MB no ${onde}` +
                    (u && u.cota ? ` • espaço do site: ${mb(u.uso)} de ${mb(u.cota)} MB` : '') +
                    (est.aviso ? `<span class="block text-amber-300 mt-0.5">${escHtml(est.aviso)}</span>` : '');
            });
        }

        function importarArquivoProjeto(event) {
            const file = event.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const dados = JSON.parse(e.target.result);
                    if (dados.projeto) {
                        state.projetoAtual = sanitizarTextosProfundo(dados.projeto);
                        if (dados.projeto.concessionaria) {
                            state.concessionariaId = dados.projeto.concessionaria;
                        }
                    }
                    const estadoParaCarregar = dados.estado || dados;
                    restaurarSnapshotEstado(estadoParaCarregar);
                    salvarPontoRapido('Importado de arquivo: ' + file.name);
                    mostrarNotificacaoToast(`Projeto carregado do arquivo "${file.name}"!`, 'sucesso');
                    fecharModalGerenciarProjetos();
                } catch(err) {
                    alert('Erro ao ler arquivo de projeto: ' + err.message);
                }
            };
            reader.readAsText(file);
            event.target.value = '';
        }

        // --- NOVO PROJETO COM MODELOS PRÉ-DEFINIDOS ---

        function abrirModalNovoProjeto() {
            renderizarCardsModelosProjeto();
            preencherRedeNovoProjeto();
            const modal = document.getElementById('modalNovoProjeto');
            if (modal) modal.classList.remove('hidden');
        }

        /** UF, distribuidora e rede do novo projeto: começam com as do projeto atual. */
        function preencherRedeNovoProjeto() {
            const selU = document.getElementById('selNovoProjetoUf');
            const selC = document.getElementById('selNovoProjetoConcessionaria');
            const selR = document.getElementById('selNovoProjetoRede');
            if (!selC || !selR) return;
            const uf = ufDoProjeto();
            if (selU) { selU.innerHTML = opcoesUfHtml('UF da obra (opcional)'); selU.value = uf || ''; }
            selC.innerHTML = opcoesDistribuidorasHtml(uf);
            selC.value = NBR5410.CONCESSIONARIAS[state.concessionariaId] ? state.concessionariaId : 'cpfl';
            selR.value = redeAtivaProjeto().id;
            atualizarDicaRedeNovoProjeto();
        }

        /** A UF sugere a distribuidora (a primeira que atende a UF) e a rede dela; o usuário confirma ou troca. */
        function aoTrocarUfNovoProjeto() {
            const selU = document.getElementById('selNovoProjetoUf');
            const selC = document.getElementById('selNovoProjetoConcessionaria');
            if (!selU || !selC) return;
            const uf = selU.value || null;
            selC.innerHTML = opcoesDistribuidorasHtml(uf);
            if (uf) selC.value = NBR5410.distribuidoraSugerida(uf);
            aoTrocarConcessionariaNovoProjeto();
        }

        /** Ao trocar a distribuidora, sugere a rede que ela atende (Celesc: 220/380 V; CPFL: 127/220 V). */
        function aoTrocarConcessionariaNovoProjeto() {
            const selC = document.getElementById('selNovoProjetoConcessionaria');
            const selR = document.getElementById('selNovoProjetoRede');
            const conc = selC && NBR5410.CONCESSIONARIAS[selC.value];
            if (!conc || !selR) return;
            const redes = NBR5410.redesDaConcessionaria(conc);
            if (!redes.includes(selR.value)) selR.value = redes[0];
            atualizarDicaRedeNovoProjeto();
        }

        function atualizarDicaRedeNovoProjeto() {
            const selC = document.getElementById('selNovoProjetoConcessionaria');
            const selR = document.getElementById('selNovoProjetoRede');
            const lbl = document.getElementById('lblDicaRedeNovoProjeto');
            const conc = selC && NBR5410.CONCESSIONARIAS[selC.value];
            if (!conc || !selR || !lbl) return;
            const redes = NBR5410.redesDaConcessionaria(conc);
            const rede = NBR5410.obterRede(selR.value);
            const atende = redes.includes(rede.id);
            const uf = (document.getElementById('selNovoProjetoUf') || {}).value || null;
            const sugerida = uf ? NBR5410.distribuidoraSugerida(uf) : null;
            const situacaoF = NBR5410.situacaoFatores(conc.id, uf);
            const linhaUf = uf ? (conc.ufs.includes(uf)
                ? `${sugerida === conc.id ? 'Sugerida para ' + escHtml(uf) + ' — confirme' : 'Atende ' + escHtml(uf)}. `
                : `<span class="text-amber-300">${escHtml(conc.nome)} não atende ${escHtml(uf)}: confirme a distribuidora.</span> `) : '';
            const linhaFatores = `<span id="lblFatoresNovoProjeto" class="block mt-0.5 ${situacaoF.origemGeral === 'norma' ? 'text-emerald-300' : 'text-amber-300'}">Fatores de demanda: ${escHtml(rotuloFatoresDistribuidora(conc.id, uf).replace(/^fatores: /, ''))}.</span>`;
            lbl.className = `sm:col-span-2 text-[11px] ${atende ? 'text-slate-400' : 'text-amber-300'}`;
            lbl.innerHTML = (atende
                ? `<i class="fa-solid fa-circle-info text-sky-400"></i> ${linhaUf}${escHtml(conc.nome)} atende em ${escHtml(redes.map(r => NBR5410.obterRede(r).rotulo).join(' ou '))}. Rede ${rede.rotulo}: TUGs e iluminação em ${rede.fn} V; aparelhos de 220 V ${rede.fn === 220 ? 'entre fase e neutro' : 'entre fases'}.`
                : `<i class="fa-solid fa-triangle-exclamation"></i> ${linhaUf}${escHtml(conc.nome)} informa ${escHtml(conc.tensao)}: confirme com a distribuidora se a rede ${rede.rotulo} existe no local.`) + linhaFatores;
        }

        // Cores dos cartões de modelo (classes literais para o Tailwind compilado encontrar)
        const COR_CARTAO_MODELO = {
            emerald: { icone: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', etiqueta: 'bg-emerald-500/20 text-emerald-300' },
            amber: { icone: 'bg-amber-500/20 text-amber-300 border-amber-500/40', etiqueta: 'bg-amber-500/20 text-amber-300' },
            sky: { icone: 'bg-sky-500/20 text-sky-300 border-sky-500/40', etiqueta: 'bg-sky-500/20 text-sky-300' },
            violet: { icone: 'bg-violet-500/20 text-violet-300 border-violet-500/40', etiqueta: 'bg-violet-500/20 text-violet-300' },
            purple: { icone: 'bg-purple-500/20 text-purple-300 border-purple-500/40', etiqueta: 'bg-purple-500/20 text-purple-300' },
            slate: { icone: 'bg-slate-800 text-slate-300 border-slate-700', etiqueta: 'bg-slate-800 text-slate-300' }
        };
        const CLASSE_CARTAO_MODELO = 'template-card border border-slate-800 bg-slate-950/60 p-3.5 rounded-xl cursor-pointer hover:border-slate-600 transition space-y-1.5';
        const CLASSE_CARTAO_MODELO_ATIVO = 'template-card border-2 border-emerald-500 bg-emerald-950/20 p-3.5 rounded-xl cursor-pointer hover:border-emerald-400 transition space-y-1.5';

        /** Cartões dos modelos de "Novo Projeto" (modal e aba Arquivos), a partir de js/modelos-projeto.js. */
        function renderizarCardsModelosProjeto() {
            if (typeof ModelosProjeto === 'undefined') return;
            const sel = state.templateNovoProjetoSelecionado || 'em_branco';
            const nomeSistema = { monofasico: 'monofásico', bifasico: 'bifásico', trifasico: 'trifásico' };
            const cartao = (id, prefixo) => {
                const r = ModelosProjeto.resumo(id);
                if (!r) return '';
                const cor = COR_CARTAO_MODELO[r.cor] || COR_CARTAO_MODELO.slate;
                const dados = r.comodos
                    ? `${r.comodos} cômodos • ${r.areaM2} m² • ${r.pavimentos} pav. • ${r.tues} TUE${r.tues === 1 ? '' : 's'} (${String(r.potTuesKW).replace('.', ',')} kW) • ${nomeSistema[r.sistema] || r.sistema}`
                    : 'Sem cômodos • 1 pavimento';
                return `<div onclick="selecionarTemplateNovoProjeto(${argJsEmAtributo(id)})" id="${prefixo}${escHtml(id)}" data-tpl="${escHtml(id)}" class="${id === sel ? CLASSE_CARTAO_MODELO_ATIVO : CLASSE_CARTAO_MODELO}">
                    <div class="flex items-start justify-between gap-2">
                        <span class="font-bold text-white text-[13px] flex items-start gap-2 leading-snug">
                            <span class="w-7 h-7 shrink-0 rounded-lg border flex items-center justify-center ${cor.icone}"><i class="fa-solid ${escHtml(r.icone)} text-xs"></i></span>
                            ${escHtml(r.nome)}
                        </span>
                        ${r.etiqueta ? `<span class="shrink-0 text-[9px] px-2 py-0.5 rounded-full font-bold ${cor.etiqueta}">${escHtml(r.etiqueta)}</span>` : ''}
                    </div>
                    <p class="text-slate-400 text-[11px] leading-snug">${escHtml(r.descricao)}</p>
                    <p class="text-[10px] font-mono text-slate-500">${escHtml(dados)}</p>
                </div>`;
            };
            const ids = ModelosProjeto.ORDEM.filter(id => ModelosProjeto.MODELOS[id]);
            const modal = document.getElementById('gradeModelosNovoProjeto');
            if (modal) modal.innerHTML = ids.map(id => cartao(id, 'cardTpl_')).join('');
            const aba = document.getElementById('gradeModelosAbaArquivos');
            if (aba) aba.innerHTML = ids.map(id => cartao(id, 'cardTplAba_')).join('');
        }
        document.addEventListener('DOMContentLoaded', renderizarCardsModelosProjeto);

        function fecharModalNovoProjeto() {
            const modal = document.getElementById('modalNovoProjeto');
            if (modal) modal.classList.add('hidden');
        }

        function selecionarTemplateNovoProjeto(tpl) {
            state.templateNovoProjetoSelecionado = tpl;
            // destaca o modelo escolhido no modal e na aba Arquivos
            document.querySelectorAll('.template-card').forEach(c => {
                c.className = c.dataset.tpl === tpl ? CLASSE_CARTAO_MODELO_ATIVO : CLASSE_CARTAO_MODELO;
            });
            const r = (typeof ModelosProjeto !== 'undefined') ? ModelosProjeto.resumo(tpl) : null;
            const txt = document.getElementById('txtNovoProjetoNome');
            // sugere o nome do modelo só se o usuário ainda não digitou um nome próprio
            if (txt && r && tpl !== 'em_branco' && (!txt.value.trim() || txt.value === txt.dataset.valorAuto || txt.value === 'Residência Unifamiliar NBR 5410')) {
                txt.value = r.nome.replace(/\s*\(.*\)\s*$/, '');
                txt.dataset.valorAuto = txt.value;
            }
        }

        function confirmarIniciarNovoProjeto() {
            const nome = document.getElementById('txtNovoProjetoNome').value.trim() || 'Novo Projeto Elétrico';
            const tpl = state.templateNovoProjetoSelecionado || 'em_branco';
            // distribuidora e rede escolhidas no modal (sem o modal aberto, ficam as do projeto atual)
            const modalNP = document.getElementById('modalNovoProjeto');
            const escolhaRede = (modalNP && !modalNP.classList.contains('hidden')) ? {
                conc: (document.getElementById('selNovoProjetoConcessionaria') || {}).value,
                rede: (document.getElementById('selNovoProjetoRede') || {}).value,
                uf: (document.getElementById('selNovoProjetoUf') || {}).value || null
            } : null;

            // Salva um ponto automático do projeto anterior se tiver cômodos
            if (state.comodos.length > 0) {
                salvarPontoRapido('Ponto Automático antes de iniciar ' + nome, true);
            }

            state.projetoAtual = {
                id: 'proj_' + Date.now(),
                nome: nome,
                template: tpl,
                dataCriacao: new Date().toISOString(),
                ultimaModificacao: new Date().toISOString()
            };

            // Modelo montado em metros (js/modelos-projeto.js): terreno e recuos do próprio
            // modelo, cômodos encostados dentro da área construível, cargas específicas em
            // posição relativa ao cômodo — na escala atual. Antes as posições eram pixels
            // fixos (pensados para 40 px/m) e o lote do projeto anterior permanecia.
            const modelo = ModelosProjeto.montar(tpl, { escala: state.escala || 40, origem: { x: 40, y: 40 } });
            state.terreno = modelo.terreno;
            state.pavimentos = modelo.pavimentos;
            state.pavimentoAtivoId = 'terreo';
            state.comodos = modelo.comodos;
            state.pontosEletricos = modelo.pontos;
            state.escadas = modelo.escadas;
            state.qdtPos = modelo.qdtPos;
            state.prumadaPos = modelo.prumadaPos;
            state.prumadaAtiva = modelo.pavimentos.length > 1;
            state.alimentacaoExterna = Object.assign({}, state.alimentacaoExterna || {}, modelo.alimentacao, { distanciaManual: null });
            sincronizarSeletorSistemaEntrada();
            sincronizarNomeProjetoHeader();
            // nada do projeto anterior permanece no desenho
            state.eletrodutoWaypoints = {};
            state.transicoes = [];
            state.linhasMaoLivre = [];
            state.regimeImovel = 'mesmo_imovel';
            state.unidadeQdtAtivaId = 'todos';
            state.linhaAtual = null;
            state.cadUnderlay = [];
            state.comprimentosManuaisCircuitos = {};
            state.circuitosOcultos = [];
            state.circuitoDestaque = 'todos';
            state.modoIsolarCircuito = false;
            state.comodoEmEdicaoId = null;
            state.pontoSelecionadoId = null;
            state.caboHoverInstalacoes = null;
            state.comodosFixados = false;
            state.automacao = null;               // automação do projeto anterior não vale para o novo
            if (escolhaRede) {
                if (NBR5410.CONCESSIONARIAS[escolhaRede.conc]) state.concessionariaId = escolhaRede.conc;
                state.ufProjeto = escolhaRede.uf && NBR5410.REGIAO_DA_UF[escolhaRede.uf] ? escolhaRede.uf : null;
                if (escolhaRede.rede) obterParametrosNBR().redeTensao = NBR5410.obterRede(escolhaRede.rede).id;
                if (typeof sincronizarControlesParametrosNBR === 'function') sincronizarControlesParametrosNBR();
            }
            // pontos mínimos da NBR 5410 (luz, interruptor e tomadas) e portas entre cômodos vizinhos
            state.comodos.forEach(c => gerarPontosEletricosParaComodo(c));
            if (typeof detectarProximidadeComodos === 'function') {
                state.pavimentos.forEach(pv => { state.pavimentoAtivoId = pv.id; detectarProximidadeComodos(); });
                state.pavimentoAtivoId = 'terreo';
            }

            setFiltro3d('todos');
            fecharModalNovoProjeto();
            renderizarSeletorPavimentos();
            renderListaComodosSidebar();
            renderizarBotoesUnidadesQDT();
            atualizarTudo();
            if (typeof resetarZoomCad === 'function') resetarZoomCad(true);   // enquadra o novo lote inteiro
            reconstruirCena3D();
            resetarCamera3D();
            // um aviso só (o de projeto iniciado), em vez de três seguidos
            salvarProjetoAtualNoLocalStorage(true);
            salvarPontoRapido('Início do Projeto: ' + nome, true);
            mostrarNotificacaoToast(`Projeto "${nome}" iniciado com sucesso!`, 'sucesso');
        }

        function abrirModalGerenciarProjetos() {
            carregarListaProjetosPastaServidor();
            renderizarListaCheckpoints();
            renderizarListaProjetosSalvos();
            const modal = document.getElementById('modalGerenciarProjetos');
            if (modal) modal.classList.remove('hidden');
        }

        function fecharModalGerenciarProjetos() {
            const modal = document.getElementById('modalGerenciarProjetos');
            if (modal) modal.classList.add('hidden');
        }

        
        // =========================================================================
        // CONTROLE DA ABA CENTRAL DE ARQUIVOS, IMPORTAÇÕES & SALVAMENTOS
        // =========================================================================

        function trocarSubAbaArquivos(sub) {
            const subs = ['salvar', 'importar', 'historico', 'modelos'];
            subs.forEach(s => {
                const painel = document.getElementById('subpainel-' + s);
                const btn = document.getElementById('btnSubAba' + s.charAt(0).toUpperCase() + s.slice(1));
                if (painel) {
                    if (s === sub) painel.classList.remove('hidden');
                    else painel.classList.add('hidden');
                }
                if (btn) {
                    if (s === sub) {
                        btn.className = 'px-4 py-2.5 border-b-2 border-amber-400 text-amber-400 font-bold flex items-center gap-2 whitespace-nowrap transition';
                    } else {
                        btn.className = 'px-4 py-2.5 border-b-2 border-transparent text-slate-400 hover:text-slate-200 font-bold flex items-center gap-2 whitespace-nowrap transition';
                    }
                }
            });

            if (sub === 'historico') {
                if (typeof carregarListaProjetosPastaServidor === 'function') carregarListaProjetosPastaServidor();
                if (typeof renderizarListaCheckpoints === 'function') renderizarListaCheckpoints();
            }
        }

        function atualizarCabecalhoAbaArquivos() {
            const lbl = document.getElementById('lblNomeProjAba');
            if (lbl && state.projetoAtual && (state.projetoAtual && state.projetoAtual.nome)) {
                lbl.textContent = (state.projetoAtual && state.projetoAtual.nome);
            }
            // Sincroniza containers da aba com os do modal
            const contPasta = document.getElementById('listaProjetosPastaServidorContainer');
            const contPastaAba = document.getElementById('listaProjetosPastaServidorContainerAba');
            if (contPasta && contPastaAba && contPasta.innerHTML) {
                contPastaAba.innerHTML = contPasta.innerHTML;
            }

            const contCheck = document.getElementById('listaCheckpointsContainer');
            const contCheckAba = document.getElementById('listaCheckpointsContainerAba');
            if (contCheck && contCheckAba && contCheck.innerHTML) {
                contCheckAba.innerHTML = contCheck.innerHTML;
            }
        }

        function trocarAbaGerenciador(aba) {
            const painelPasta = document.getElementById('painelTabPastaProjetos');
            const painelCheck = document.getElementById('painelTabCheckpoints');
            const painelProj = document.getElementById('painelTabProjetos');
            const painelArq = document.getElementById('painelTabArquivos');

            if (painelPasta) painelPasta.classList.add('hidden');
            if (painelCheck) painelCheck.classList.add('hidden');
            if (painelProj) painelProj.classList.add('hidden');
            if (painelArq) painelArq.classList.add('hidden');

            const btnPasta = document.getElementById('btnTabPastaProjetos');
            const btnCheck = document.getElementById('btnTabCheckpoints');
            const btnProj = document.getElementById('btnTabProjetos');
            const btnArq = document.getElementById('btnTabArquivos');

            const classeInativa = 'px-4 py-2.5 border-b-2 border-transparent text-slate-400 hover:text-slate-200 flex items-center gap-2 whitespace-nowrap';
            if (btnPasta) btnPasta.className = classeInativa;
            if (btnCheck) btnCheck.className = classeInativa;
            if (btnProj) btnProj.className = classeInativa;
            if (btnArq) btnArq.className = classeInativa;

            if (aba === 'pasta') {
                if (painelPasta) painelPasta.classList.remove('hidden');
                if (btnPasta) btnPasta.className = 'px-4 py-2.5 border-b-2 border-sky-400 text-sky-400 flex items-center gap-2 whitespace-nowrap';
                carregarListaProjetosPastaServidor();
            } else if (aba === 'checkpoints') {
                if (painelCheck) painelCheck.classList.remove('hidden');
                if (btnCheck) btnCheck.className = 'px-4 py-2.5 border-b-2 border-amber-400 text-amber-400 flex items-center gap-2 whitespace-nowrap';
                renderizarListaCheckpoints();
            } else if (aba === 'projetos') {
                if (painelProj) painelProj.classList.remove('hidden');
                if (btnProj) btnProj.className = 'px-4 py-2.5 border-b-2 border-emerald-400 text-emerald-400 flex items-center gap-2 whitespace-nowrap';
                renderizarListaProjetosSalvos();
            } else if (aba === 'arquivos') {
                if (painelArq) painelArq.classList.remove('hidden');
                if (btnArq) btnArq.className = 'px-4 py-2.5 border-b-2 border-sky-400 text-sky-400 flex items-center gap-2 whitespace-nowrap';
            }
        }

        // =========================================================================
        // GESTÃO DA PASTA DE PROJETOS NO DISCO (PASTA 'projetos/')
        // =========================================================================

        /**
         * Chamada à API do servidor local. No modo rede (--rede), outros aparelhos precisam do PIN
         * mostrado na janela do servidor: o app pede uma vez e guarda só nesta sessão do navegador.
         */
        const CHAVE_PIN_SERVIDOR = 'proeletrica_pin_servidor';
        async function fetchServidorLocal(url, opcoes = {}, tentativa = 0) {
            let pin = null;
            try { pin = sessionStorage.getItem(CHAVE_PIN_SERVIDOR); } catch (e) { pin = null; }
            // X-ProEletrica-App: o servidor local recusa chamadas à API sem ele (proteção contra CSRF)
            const headers = Object.assign({}, opcoes.headers || {}, { 'X-ProEletrica-App': '1' }, pin ? { 'X-ProEletrica-Pin': pin } : {});
            const resp = await fetch(url, Object.assign({}, opcoes, { headers }));
            if (resp.status === 401 && tentativa < 3) {
                let dados = {};
                try { dados = await resp.clone().json(); } catch (e) { dados = {}; }
                if (dados.precisaPin) {
                    const digitado = prompt(`${dados.erro || 'PIN necessário.'}\nDigite o PIN mostrado na janela do servidor do PRO-ELÉTRICA:`);
                    if (digitado && /^\d{6,12}$/.test(digitado.trim())) {
                        try { sessionStorage.setItem(CHAVE_PIN_SERVIDOR, digitado.trim()); } catch (e) { /* sem sessionStorage */ }
                        return fetchServidorLocal(url, opcoes, tentativa + 1);
                    }
                }
            }
            if (resp.status === 429) {
                let dados = {};
                try { dados = await resp.clone().json(); } catch (e) { dados = {}; }
                mostrarNotificacaoToast(dados.erro || 'Muitas tentativas com PIN errado: aguarde alguns minutos.', 'erro');
            }
            return resp;
        }

        async function carregarListaProjetosPastaServidor() {
            const container = document.getElementById('listaProjetosPastaServidorContainer');
            if (!container) return;

            container.innerHTML = `
                <div class="p-6 text-center text-slate-400">
                    <i class="fa-solid fa-spinner fa-spin text-2xl text-sky-400 mb-2"></i>
                    <p>Carregando projetos da pasta 'projetos/'...</p>
                </div>`;

            try {
                const resp = await fetchServidorLocal('/api/projetos');
                if (!resp.ok) throw new Error('Servidor retornou status ' + resp.status);
                const data = await resp.json();
                marcarServidorLocal(!!data.sucesso);

                if (!data.sucesso || !data.projetos || data.projetos.length === 0) {
                    container.innerHTML = `
                        <div class="p-8 text-center text-slate-500 bg-slate-950/40 rounded-xl border border-dashed border-slate-800 space-y-2">
                            <i class="fa-solid fa-folder-open text-3xl text-slate-600 block"></i>
                            <p class="font-bold text-slate-400">Nenhum projeto salvo na pasta 'projetos/' ainda.</p>
                            <p class="text-[11px]">Clique no botão "Salvar Projeto Atual na Pasta" acima para gravar seu projeto diretamente no computador.</p>
                        </div>`;
                    return;
                }

                const htmlCardsProjetos = data.projetos.map(proj => {
                    const tamKb = (proj.tamanho_bytes / 1024).toFixed(1);
                    const resumo = proj.resumo || {};
                    return `
                    <div class="bg-slate-950 p-4 rounded-xl border border-slate-800 hover:border-slate-700 transition flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 shadow-md">
                        <div class="space-y-1">
                            <div class="flex flex-wrap items-center gap-2">
                                <i class="fa-solid fa-file-shield text-sky-400 text-sm"></i>
                                <span class="font-bold text-white text-sm">${textoSeguro(proj.nome)}</span>
                                <span class="text-[10px] bg-sky-950 text-sky-300 border border-sky-800 px-1.5 py-0.5 rounded font-mono">${textoSeguro(proj.arquivo)}</span>
                            </div>
                            <div class="flex flex-wrap items-center gap-3 text-slate-400 text-[11px]">
                                <span><i class="fa-regular fa-clock text-amber-400"></i> ${proj.modificado_em}</span>
                                <span><i class="fa-solid fa-hard-drive text-slate-500"></i> ${tamKb} KB</span>
                                ${resumo.pavimentos ? `<span><i class="fa-solid fa-layer-group text-sky-400"></i> ${resumo.pavimentos} Pav.</span>` : ''}
                                ${resumo.comodos ? `<span><i class="fa-solid fa-door-open text-amber-400"></i> ${resumo.comodos} Cômodos</span>` : ''}
                                ${resumo.pontos ? `<span><i class="fa-solid fa-plug text-emerald-400"></i> ${resumo.pontos} Pontos</span>` : ''}
                            </div>
                        </div>
                        <div class="flex items-center gap-2 w-full sm:w-auto justify-end">
                            <button onclick="carregarProjetoDaPastaServidor(${argJsEmAtributo(proj.arquivo)})" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3.5 py-1.5 rounded-lg transition flex items-center gap-1.5 shadow text-xs">
                                <i class="fa-solid fa-folder-open"></i> Abrir
                            </button>
                            <button onclick="excluirProjetoDaPastaServidor(${argJsEmAtributo(proj.arquivo)})" class="bg-slate-900 hover:bg-red-950/80 hover:text-red-400 text-slate-400 p-2 rounded-lg border border-slate-800 transition" title="Excluir da pasta">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </div>`;
                }).join('');
                container.innerHTML = htmlCardsProjetos;
            } catch (err) {
                marcarServidorLocal(false);
                container.innerHTML = `
                    <div class="p-5 bg-slate-950/80 rounded-xl border border-slate-800 space-y-2.5">
                        <div class="flex items-center gap-2 text-slate-200 font-bold">
                            <i class="fa-solid fa-folder-tree text-slate-400"></i>
                            <span>Pasta do computador indisponível</span>
                        </div>
                        <p class="text-slate-300 text-xs leading-relaxed">
                            A pasta <code class="text-emerald-300 font-mono">projetos/</code> só pode ser lida quando o sistema é aberto pelo servidor local
                            (<code class="text-emerald-300 font-mono">servidor_local.py</code>). Por aqui, os projetos ficam salvos no navegador e você pode baixar o arquivo do projeto.
                        </p>
                        <div class="pt-2 flex flex-wrap gap-2">
                            <button onclick="exportarArquivoProjeto()" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5">
                                <i class="fa-solid fa-download"></i> Baixar arquivo do projeto
                            </button>
                            <button onclick="carregarListaProjetosPastaServidor()" class="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5">
                                <i class="fa-solid fa-rotate-right"></i> Tentar de novo
                            </button>
                        </div>
                    </div>`;
            }
        }

        // Servidor local (servidor_local.py): só com ele existe a pasta projetos/ do computador.
        // null = ainda não verificado
        let _servidorLocalDisponivel = null;
        function marcarServidorLocal(disponivel) {
            _servidorLocalDisponivel = disponivel;
            document.body.classList.toggle('com-servidor-local', !!disponivel);
        }

        /**
         * Procura o servidor local ao abrir. Só em endereços da máquina ou da rede local: no site
         * publicado a resposta seria sempre "não existe".
         */
        async function procurarServidorLocal() {
            const h = location.hostname;
            const redeLocal = /^https?:$/.test(location.protocol) &&
                (/^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(h) || /\.local$/.test(h));
            if (!redeLocal) { marcarServidorLocal(false); return; }
            try {
                const resp = await fetch('/api/projetos', { headers: { 'X-ProEletrica-App': '1' } });
                const dados = await resp.json();
                // 401 = o servidor existe e vai pedir o PIN quando a pasta for usada
                marcarServidorLocal(resp.ok ? !!dados.sucesso : (resp.status === 401 && !!dados.precisaPin));
            } catch (e) { marcarServidorLocal(false); }
        }

        /**
         * Botão Salvar (e Ctrl+S): grava no navegador, cria um ponto de restauração e, com o servidor
         * local, atualiza o arquivo do projeto na pasta projetos/ — sem perguntar nada.
         */
        async function salvarProjeto() {
            const nome = (state.projetoAtual && state.projetoAtual.nome) || 'Projeto';
            try {
                await Promise.all([salvarProjetoAtualNoLocalStorage(true), salvarPontoRapido(null, true)]);
            } catch (e) { return; }                       // a própria gravação já avisou a falha
            if (_servidorLocalDisponivel) {
                const arquivo = await gravarProjetoNaPasta(nome).catch(() => null);
                if (arquivo) { mostrarNotificacaoToast(`Projeto salvo no navegador e na pasta "projetos/" (${arquivo}).`, 'sucesso'); return; }
                mostrarNotificacaoToast('Projeto salvo no navegador. A pasta "projetos/" não respondeu.', 'aviso');
                return;
            }
            mostrarNotificacaoToast(`Projeto "${nome}" salvo neste navegador. Para levar a outro aparelho, use "Baixar arquivo".`, 'sucesso');
        }

        /** Envia o projeto para a pasta projetos/ do servidor local; devolve o nome do arquivo gravado. */
        async function gravarProjetoNaPasta(nome) {
            const resp = await fetchServidorLocal('/api/projetos/salvar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    software: 'PRO-ELÉTRICA CAD NBR 5410',
                    versao: '2.5',
                    dataExportacao: new Date().toISOString(),
                    nomeArquivo: nome,
                    projeto: state.projetoAtual,
                    estado: exportarSnapshotEstado()
                })
            });
            if (!resp.ok) throw new Error('Servidor respondeu ' + resp.status);
            const res = await resp.json();
            if (!res || !res.arquivo) throw new Error('Resposta inesperada do servidor');
            return res.arquivo;
        }

        async function salvarProjetoNaPastaServidor() {
            const nomePadrao = ((state.projetoAtual && state.projetoAtual.nome) || 'Projeto_Residencial').replace(/[^a-zA-Z0-9_\- áàãâéêíóôõúçÁÀÃÂÉÊÍÓÔÕÚÇ]/g, '_');
            const nome = prompt('Digite o nome do arquivo para salvar na pasta "projetos/":', nomePadrao);
            if (!nome || !nome.trim()) return;

            if (!state.projetoAtual) state.projetoAtual = {}; state.projetoAtual.nome = nome.trim();
            state.projetoAtual.ultimaModificacao = new Date().toISOString();

            sincronizarNomeProjetoHeader();

            try {
                const arquivo = await gravarProjetoNaPasta(nome.trim());
                mostrarNotificacaoToast(`Projeto "${arquivo}" salvo na pasta "projetos/"!`, 'sucesso');
                salvarPontoRapido('Salvo na pasta projetos: ' + arquivo, true);
                salvarProjetoAtualNoLocalStorage(true);
                carregarListaProjetosPastaServidor();
                return;
            } catch (e) {
                console.warn('Servidor local não respondeu, usando download direto para a pasta:', e);
            }

            // Fallback de download direto
            exportarArquivoProjeto();
            mostrarNotificacaoToast(`Arquivo baixado. Salve-o na pasta "projetos/" do software!`, 'aviso');
        }

        async function carregarProjetoDaPastaServidor(arquivo) {
            if (!confirm(`Deseja carregar o projeto "${arquivo}" da pasta?\nO trabalho atual não salvo será substituído.`)) return;

            try {
                const resp = await fetchServidorLocal('/api/projetos/carregar?arquivo=' + encodeURIComponent(arquivo));
                if (!resp.ok) throw new Error('Não foi possível carregar o arquivo');
                const res = await resp.json();
                if (res.sucesso && res.dados) {
                    const dados = res.dados;
                    const estadoParaCarregar = dados.estado || dados;
                    restaurarSnapshotEstado(estadoParaCarregar);
                    if (dados.projeto) {
                        state.projetoAtual = sanitizarTextosProfundo(dados.projeto);
                    }
                    salvarPontoRapido('Carregado da pasta: ' + arquivo);
                    mostrarNotificacaoToast(`Projeto "${arquivo}" aberto com sucesso!`, 'sucesso');
                    fecharModalGerenciarProjetos();
                }
            } catch (e) {
                alert('Erro ao carregar projeto: ' + e.message);
            }
        }

        async function excluirProjetoDaPastaServidor(arquivo) {
            if (!confirm(`Tem certeza que deseja excluir o arquivo "${arquivo}" da pasta de projetos?`)) return;

            try {
                const resp = await fetchServidorLocal('/api/projetos/excluir', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ arquivo: arquivo })
                });
                const res = await resp.json();
                if (res.sucesso) {
                    mostrarNotificacaoToast(`Arquivo "${arquivo}" excluído da pasta.`, 'aviso');
                    carregarListaProjetosPastaServidor();
                } else {
                    alert('Erro ao excluir: ' + (res.erro || 'Falha'));
                }
            } catch (e) {
                alert('Erro ao comunicar com o servidor: ' + e.message);
            }
        }

        async function abrirPastaProjetosNoExplorer() {
            try {
                const resp = await fetchServidorLocal('/api/projetos/abrir_pasta', { method: 'POST' });
                if (resp.ok) {
                    mostrarNotificacaoToast('Pasta "projetos/" aberta no Explorador de Arquivos do Windows!', 'sucesso');
                } else {
                    mostrarNotificacaoToast('A pasta está localizada em: projeto_eletrico/projetos/', 'aviso');
                }
            } catch (e) {
                mostrarNotificacaoToast('A pasta está localizada em: projeto_eletrico/projetos/', 'aviso');
            }
        }

        // =========================================================================
        // CONTROLE VISUAL 3D: FILTROS DE ELEMENTOS (ILUMINAÇÃO, TOMADAS, TUBULAÇÕES)
        // =========================================================================

        // Aplica o filtro de elementos (state.filtroElemento3d) aos meshes da cena 3D.
        // Chamado ao final de reconstruirCena3D(), para o filtro persistir entre reconstruções.
        function aplicarFiltroElemento3d() {
            const tipo = state.filtroElemento3d || 'todos';
            if (!state.meshGroup3d) return;

            state.meshGroup3d.traverse(child => {
                if (child.userData && child.userData.elementoTipo) {
                    const elTipo = child.userData.elementoTipo;
                    if (tipo === 'todos') {
                        child.visible = true;
                    } else if (tipo === 'ilum') {
                        child.visible = (elTipo === 'ilum');
                    } else if (tipo === 'tomadas') {
                        child.visible = (elTipo === 'tomada');
                    } else if (tipo === 'tubos') {
                        child.visible = (elTipo === 'tubo' || elTipo === 'prumada');
                    }
                }
            });
        }

        // =========================================================================
        // AJUSTE DINÂMICO DO FORMULÁRIO DE PONTOS ELÉTRICOS (ILUMINAÇÃO VS TOMADAS)
        // =========================================================================

        function aoMudarTipoPontoModal(tipo) {
            if (typeof atualizarDestinoTomadaModal === 'function') atualizarDestinoTomadaModal(tipo);
            const txtNome = document.getElementById('txtModalPontoNome');
            const numPot = document.getElementById('numModalPontoPot');
            const selTensao = document.getElementById('selModalPontoTensao');
            const selAltura = document.getElementById('selModalPontoAltura');

            if (tipo === 'ILUM') {
                if (txtNome && (!txtNome.value || txtNome.value.includes('Tomada') || txtNome.value.includes('Chuveiro'))) {
                    txtNome.value = 'Plafon LED de Teto';
                }
                if (numPot && (numPot.value === '100' || numPot.value === '2200')) numPot.value = '100';
                if (selAltura) selAltura.value = 'teto';
            } else if (tipo === 'INTERRUPTOR') {
                if (txtNome) txtNome.value = 'Interruptor Simples';
                if (numPot) numPot.value = '0';
                if (selAltura) selAltura.value = 'media';
            } else if (tipo === 'TUE') {
                if (txtNome && (!txtNome.value || txtNome.value.includes('Tomada') || txtNome.value.includes('Plafon'))) {
                    txtNome.value = 'Chuveiro Elétrico / Ar Condicionado';
                }
                if (numPot) numPot.value = '2200';
                if (selTensao) selTensao.value = valorTensaoSelect('TUE', 220);
                if (selAltura) selAltura.value = 'alta';
            } else {
                if (txtNome && (!txtNome.value || txtNome.value.includes('Chuveiro') || txtNome.value.includes('Plafon'))) {
                    txtNome.value = 'Tomada Uso Geral 10A';
                }
                if (numPot) numPot.value = '100';
                if (selTensao) selTensao.value = valorTensaoSelect('TUG', 127);
                if (selAltura) selAltura.value = 'baixa';
            }
        }

// TOGGLE DO MODO DE EDIÇÃO E ARRASTE 3D
        function toggleModoEdicao3D() {
            state.modoEdicao3D = !state.modoEdicao3D;
            const btn = document.getElementById('btn3dModoEdicao');
            const hud = document.getElementById('hudEdicao3D');
            const txt = document.getElementById('txtInfoObjeto3D');

            if (state.modoEdicao3D) {
                if (btn) {
                    btn.className = 'px-3 py-1.5 rounded-xl font-bold bg-emerald-500 text-slate-950 flex items-center gap-1.5 shadow-lg ring-2 ring-emerald-400/50';
                    btn.innerHTML = '<i class="fa-solid fa-check"></i> Modo Edição 3D ATIVO';
                }
                if (hud) hud.classList.remove('hidden');
                if (txt) txt.textContent = 'Passe o cursor sobre tomadas ou lâmpadas e arraste para reposicionar em 3D!';
                if (state.renderer3d && state.renderer3d.domElement) {
                    state.renderer3d.domElement.style.cursor = 'grab';
                }
            } else {
                if (btn) {
                    btn.className = 'px-3 py-1.5 rounded-xl font-bold bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-slate-700 flex items-center gap-1.5 shadow';
                    btn.innerHTML = '<i class="fa-solid fa-hand-pointer"></i> Arrastar / Mover Objetos 3D';
                }
                if (hud) hud.classList.add('hidden');
                if (state.renderer3d && state.renderer3d.domElement) {
                    state.renderer3d.domElement.style.cursor = 'default';
                }
            }
            if (typeof pedirRenderizacao3D === 'function') pedirRenderizacao3D(20);
        }

        document.addEventListener('DOMContentLoaded', async () => {
            setupNavegacaoAbas();
            setupFerramentasCAD();
            setupFerramentasInstalacoes();
            setupSugestoesBR(); popularSelectModalPontoPredefinido();
            setupSubFormCargas();
            setupAlimentacaoExternaInputs();
            sincronizarControlesParametrosNBR();
            setupFormulario();
            setupCanvasEvents();
            setupInstalacoesCanvasEvents();
            setupModalPontoEletrico();
            procurarServidorLocal();
            // o motor 3D (three.js) só é carregado ao abrir a maquete ou imprimir as pranchas

            // Abre o armazenamento (IndexedDB) e migra os projetos antigos do localStorage
            const estadoArmazenamento = await ArmazenamentoProjetos.iniciar();
            ArmazenamentoProjetos.aoMudarEstado(e => {
                if (!e.pendentes && typeof renderizarPendencias === 'function') renderizarPendencias();
            });
            if (ArmazenamentoProjetos.getItem('proeletrica_checkpoints_recente') !== null) {
                ArmazenamentoProjetos.removeItem('proeletrica_checkpoints_recente').catch(() => {});   // cópia duplicada do formato antigo
            }
            lerIndiceProjetosSalvos();                    // índice antigo com o estado de todos os projetos → chaves separadas
            if (estadoArmazenamento.migradas) mostrarNotificacaoToast(`Projetos salvos movidos para o novo armazenamento do navegador (${estadoArmazenamento.migradas} itens).`, 'sucesso');
            if (estadoArmazenamento.aviso) mostrarNotificacaoToast(estadoArmazenamento.aviso, 'aviso');

            // Restaura automaticamente a última sessão ativa para literalmente voltar de onde parou
            let restaurouSessao = false;
            try {
                const salvoAtivo = ArmazenamentoProjetos.getItem(CHAVE_PROJETO_ATIVO);
                if (salvoAtivo) {
                    const parsed = JSON.parse(salvoAtivo);
                    if (parsed && parsed.estado) {
                        restaurarSnapshotEstado(parsed.estado);
                        restaurouSessao = true;
                    }
                }
            } catch(e) {
                console.warn('Não foi possível restaurar sessão salva anterior:', e);
            }

            if (!restaurouSessao) {
                carregarExemploInicial();
                renderizarBotoesUnidadesQDT();
                atualizarTudo();
            }

            setupImportDragAndDrop();
            sincronizarNomeProjetoHeader();
            atualizarBadgePontosSalvos();
            // sinal para os testes e para os módulos que dependem do projeto já aberto
            window.appPronto = true;
            document.dispatchEvent(new CustomEvent('proeletrica:pronto'));
        });

        // NAVEGAÇÃO DE ABAS
        
