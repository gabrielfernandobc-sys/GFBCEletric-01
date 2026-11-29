/* PRO-ELÉTRICA CAD — 10-demanda.js
   Concessionárias e cálculo de demanda (usa js/nbr5410.js).
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */
        // =========================================================================
        // BANCO DE DADOS DE CONCESSIONÁRIAS / DISTRIBUIDORAS BRASILEIRAS (NBR 5410 ITEM 9.5.2)
        // =========================================================================
        const CONCESSIONARIAS_BR = NBR5410.CONCESSIONARIAS; // dados em js/nbr5410.js

        // Estado do Fator de Demanda da Concessionária
        if (!state.concessionariaId) {
            state.concessionariaId = 'cpfl';
        }
        let tempConcessionariaSelecionada = state.concessionariaId || 'cpfl';
        let dadosUltimaDemandaCalculada = null;

        // =========================================================================
        // ORIGEM DOS FATORES (norma > conhecido > referência) E UF DO PROJETO
        // =========================================================================
        /** Selo da origem de um fator de demanda. */
        function seloOrigemFator(origem) {
            const o = NBR5410.ORIGENS_FATOR[origem] || NBR5410.ORIGENS_FATOR.referencia;
            const cor = { norma: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40', conhecido: 'bg-sky-500/15 text-sky-300 border-sky-500/40', referencia: 'bg-amber-500/15 text-amber-300 border-amber-500/40' }[o.id];
            return `<span class="selo-origem-fator inline-block text-[9px] font-bold px-1.5 py-0.5 rounded border ${cor}" data-origem="${o.id}" title="${escHtml(o.explicacao)}">${escHtml(o.rotulo)}</span>`;
        }

        /** Texto curto da origem dos fatores da distribuidora (listas e seletores). */
        function rotuloFatoresDistribuidora(id, uf) {
            const s = NBR5410.situacaoFatores(id, uf);
            if (s.origemGeral === 'norma') return `fatores: norma conferida (${s.perfilNome})`;
            if (s.origemGeral === 'conhecido') return 'fatores: valor conhecido';
            return `fatores: referência ${s.viaTexto}${s.perfil !== 'nacional' ? ' — ' + s.perfilNome : ''}`;
        }

        /** UF do projeto (sugere a distribuidora no Novo Projeto e escolhe a referência regional). */
        function ufDoProjeto() {
            return state.ufProjeto && NBR5410.REGIAO_DA_UF[state.ufProjeto] ? state.ufProjeto : null;
        }

        /** Opções de UF agrupadas por região. */
        function opcoesUfHtml(rotuloVazio) {
            return `<option value="">${escHtml(rotuloVazio)}</option>` + NBR5410.REGIOES.map(reg =>
                `<optgroup label="${escHtml(reg)}">${NBR5410.UFS.filter(u => NBR5410.REGIAO_DA_UF[u] === reg).map(u => `<option value="${u}">${u}</option>`).join('')}</optgroup>`).join('');
        }

        /** Opções de distribuidora: as que atendem a UF primeiro (a primeira é a sugerida); as demais por região. */
        function opcoesDistribuidorasHtml(uf) {
            const C = NBR5410.CONCESSIONARIAS;
            const daUf = uf ? NBR5410.distribuidorasDaUf(uf) : [];
            const rotulo = c => `${escHtml(c.nome)}${c.grupo ? ' (grupo ' + escHtml(c.grupo) + ')' : ''} — ${escHtml(c.ufs.join(', '))} (${escHtml(c.tensao)}) — ${escHtml(rotuloFatoresDistribuidora(c.id, uf))}`;
            const ja = new Set(daUf);
            const blocos = [];
            if (daUf.length) blocos.push(`<optgroup label="Atendem ${escHtml(uf)}">${daUf.map((id, i) => `<option value="${id}">${i === 0 ? 'Sugerida: ' : ''}${rotulo(C[id])}</option>`).join('')}</optgroup>`);
            NBR5410.REGIOES.forEach(reg => {
                const ids = Object.values(C).filter(c => !ja.has(c.id) && c.id !== 'prodist_nacional' && NBR5410.REGIAO_DA_UF[c.ufs[0]] === reg).map(c => c.id);
                ids.forEach(id => ja.add(id));
                if (ids.length) blocos.push(`<optgroup label="${escHtml(reg)}">${ids.map(id => `<option value="${id}">${rotulo(C[id])}</option>`).join('')}</optgroup>`);
            });
            blocos.push(`<optgroup label="Sem distribuidora definida"><option value="prodist_nacional">${rotulo(C.prodist_nacional)}</option></optgroup>`);
            return blocos.join('');
        }

        // =========================================================================
        // FUNÇÕES DO MODAL DA CONCESSIONÁRIA & CÁLCULO DE DEMANDA
        // =========================================================================
        function abrirModalConcessionaria() {
            tempConcessionariaSelecionada = state.concessionariaId || 'cpfl';
            renderizarListaConcessionarias();
            const modal = document.getElementById('modalConcessionariaLocal');
            if (modal) modal.classList.remove('hidden');
        }

        function fecharModalConcessionaria() {
            const modal = document.getElementById('modalConcessionariaLocal');
            if (modal) modal.classList.add('hidden');
        }

        function renderizarListaConcessionarias() {
            const grid = document.getElementById('gridConcessionarias');
            if (!grid) return;
            grid.innerHTML = '';

            const busca = (document.getElementById('txtBuscaConcessionaria')?.value || '').toLowerCase().trim();
            const selUf = document.getElementById('selFiltroUfConcessionaria');
            if (selUf && !selUf.dataset.montado) {
                selUf.innerHTML = '<option value="todos">Todas as regiões e UFs</option>' + NBR5410.REGIOES.map(reg =>
                    `<optgroup label="${escHtml(reg)}"><option value="regiao:${escHtml(reg)}">${escHtml(reg)} (todas)</option>${NBR5410.UFS.filter(u => NBR5410.REGIAO_DA_UF[u] === reg).map(u => `<option value="${u}">${u}</option>`).join('')}</optgroup>`).join('')
                    + '<option value="outros">Sem distribuidora definida</option>';
                selUf.dataset.montado = '1';
                selUf.value = ufDoProjeto() || 'todos';
            }
            const ufFiltro = (selUf && selUf.value) || 'todos';
            const regiaoFiltro = ufFiltro.startsWith('regiao:') ? ufFiltro.slice(7) : null;
            let regiaoAtual = null;

            const ordem = Object.values(CONCESSIONARIAS_BR).slice().sort((a, b) =>
                (NBR5410.REGIOES.indexOf(NBR5410.REGIAO_DA_UF[a.ufs[0]]) + 1 || 99) - (NBR5410.REGIOES.indexOf(NBR5410.REGIAO_DA_UF[b.ufs[0]]) + 1 || 99));
            ordem.forEach(c => {
                const bateUf = ufFiltro === 'todos' || c.ufs.includes(ufFiltro) || (ufFiltro === 'outros' && c.ufs.includes('outros'))
                    || (regiaoFiltro && c.ufs.some(u => NBR5410.REGIAO_DA_UF[u] === regiaoFiltro));
                const bateBusca = !busca || c.nome.toLowerCase().includes(busca) || c.norma.toLowerCase().includes(busca) || c.ufs.some(u => u.toLowerCase().includes(busca)) || c.descricao.toLowerCase().includes(busca) || String(c.grupo || '').toLowerCase().includes(busca);

                if (!bateUf || !bateBusca) return;
                const regiaoC = NBR5410.REGIAO_DA_UF[c.ufs[0]] || 'Sem distribuidora definida';
                if (ufFiltro === 'todos' && regiaoC !== regiaoAtual) {
                    regiaoAtual = regiaoC;
                    const cab = document.createElement('p');
                    cab.className = 'text-[10px] font-black uppercase tracking-wider text-slate-500 pt-1';
                    cab.textContent = regiaoC;
                    grid.appendChild(cab);
                }
                const ufFatores = ufFiltro.length === 2 ? ufFiltro : ufDoProjeto();
                const situacaoF = NBR5410.situacaoFatores(c.id, ufFatores);

                const isSelected = (c.id === tempConcessionariaSelecionada);
                const card = document.createElement('div');
                card.className = `p-3.5 rounded-xl border-2 cursor-pointer transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${isSelected ? 'bg-sky-950/60 border-sky-400 shadow-lg shadow-sky-500/20' : 'bg-slate-900 border-slate-800 hover:border-slate-700 hover:bg-slate-850'}`;
                card.onclick = () => {
                    tempConcessionariaSelecionada = c.id;
                    const lblTensao = document.getElementById('lblTensaoNominalConcessionaria');
                    if (lblTensao) lblTensao.innerText = c.tensao;
                    renderizarListaConcessionarias();
                };

                card.innerHTML = `
                    <div class="flex items-center gap-3">
                        <div class="w-8 h-8 rounded-lg ${isSelected ? 'bg-sky-500 text-slate-950 font-black' : 'bg-slate-800 text-slate-400'} flex items-center justify-center text-sm shrink-0">
                            ${isSelected ? '<i class="fa-solid fa-check"></i>' : '<i class="fa-solid fa-tower-broadcast"></i>'}
                        </div>
                        <div>
                            <div class="flex items-center gap-2">
                                <span class="font-black text-sm ${isSelected ? 'text-white' : 'text-slate-200'}">${c.nome}</span>
                                <span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-amber-300">${c.norma}</span>
                            </div>
                            <p class="text-[11px] text-slate-400 mt-0.5">${c.descricao}</p>
                            <p class="text-[10px] mt-0.5 ${situacaoF.origemGeral === 'norma' ? 'text-emerald-300' : 'text-amber-300'}">${seloOrigemFator(situacaoF.origemGeral)} Fatores de demanda: ${escHtml(rotuloFatoresDistribuidora(c.id, ufFatores).replace(/^fatores: /, ''))}</p>
                            ${NBR5410.situacaoNorma(c).verificada
                                ? `<p class="text-[10px] text-emerald-300 mt-0.5"><i class="fa-solid fa-circle-check"></i> Padrão de entrada conferido: ${escHtml(c.fonteCategorias)}</p>`
                                : `<p class="text-[10px] text-amber-300 mt-0.5"><i class="fa-solid fa-triangle-exclamation"></i> Padrão de entrada ${c.categorias ? 'com valores de referência' : 'de referência ' + (NBR5410.resolverCategorias(c, ufFatores).via === 'grupo' ? 'do grupo' : 'da região')}: confira na norma vigente</p>`}
                            <div class="flex flex-wrap items-center gap-2 mt-1 text-[10px] text-slate-400">
                                ${c.grupo ? `<span><strong class="text-violet-300">Grupo:</strong> ${escHtml(c.grupo)}</span><span>•</span>` : ''}
                                <span><strong class="text-sky-400">UF:</strong> ${c.ufs.join(', ')}</span>
                                <span>•</span>
                                <span><strong class="text-amber-400">Tensão Padrão:</strong> ${c.tensao}</span>
                            </div>
                        </div>
                    </div>
                    <div class="shrink-0 flex items-center gap-1.5 self-end sm:self-center">
                        <span class="text-xs font-bold ${isSelected ? 'text-sky-400' : 'text-slate-500'}">
                            ${isSelected ? 'SELECIONADA' : 'Selecionar'}
                        </span>
                        <i class="fa-solid fa-chevron-right text-xs ${isSelected ? 'text-sky-400' : 'text-slate-600'}"></i>
                    </div>
                `;
                grid.appendChild(card);
            });
        }

        function filtrarListaConcessionarias() {
            renderizarListaConcessionarias();
        }

        function confirmarConcessionariaSelecionada() {
            state.concessionariaId = tempConcessionariaSelecionada;
            // UF escolhida no filtro, se a distribuidora a atende: vira a UF do projeto (referência regional)
            const ufFiltro = (document.getElementById('selFiltroUfConcessionaria') || {}).value || '';
            const conc = NBR5410.CONCESSIONARIAS[state.concessionariaId];
            if (ufFiltro.length === 2 && conc && conc.ufs.includes(ufFiltro)) state.ufProjeto = ufFiltro;
            else if (state.ufProjeto && conc && !conc.ufs.includes(state.ufProjeto)) state.ufProjeto = null;
            fecharModalConcessionaria();
            atualizarTabelas();
            salvarProjetoSilencioso();
        }

        // =========================================================================
        // MOTOR DE CÁLCULO NORMATIVO DE DEMANDA DA CONCESSIONÁRIA
        // =========================================================================
        function calcularDemandaConcessionaria(totIlum, totTug, tues, sistemaAlim, concessionariaId) {
            if (totIlum === undefined || totTug === undefined || !Array.isArray(tues)) {
                totIlum = 0;
                (state.comodos || []).forEach(c => {
                    totIlum += 100 + (c.area >= 6 ? Math.floor((c.area - 6) / 4) * 60 : 0);
                });
                totTug = (state.pontosEletricos || []).filter(p => p.tipo === 'TUG').reduce((acc, curr) => acc + (curr.pot || 0), 0);
                tues = (state.pontosEletricos || []).filter(p => p.tipo === 'TUE');
                sistemaAlim = sistemaAlim || (state.alimentacaoExterna && state.alimentacaoExterna.sistema) || state.sistemaAlimentacao || 'bifasico';
                concessionariaId = concessionariaId || state.concessionariaId || 'cpfl';
            }
            // Cálculo normativo em js/nbr5410.js; aqui apenas resolvemos os padrões a partir do estado
            const sistema = sistemaAlim || (state.alimentacaoExterna && state.alimentacaoExterna.sistema) || state.sistemaAlimentacao || 'bifasico';
            return NBR5410.calcularDemanda(totIlum, totTug, tues, sistema, concessionariaId, redeAtivaProjeto(), { uf: ufDoProjeto() });
        }

        // =========================================================================
        // MEMÓRIA DE CÁLCULO MODAL
        // =========================================================================
        function abrirModalMemoriaDemanda() {
            if (!dadosUltimaDemandaCalculada) {
                atualizarTabelas();
            }
            renderizarMemoriaDemanda();
            const modal = document.getElementById('modalMemoriaDemanda');
            if (modal) modal.classList.remove('hidden');
        }

        function fecharModalMemoriaDemanda() {
            const modal = document.getElementById('modalMemoriaDemanda');
            if (modal) modal.classList.add('hidden');
        }

        function renderizarMemoriaDemanda() {
            const c = dadosUltimaDemandaCalculada;
            const container = document.getElementById('conteudoMemoriaDemanda');
            if (!container || !c) return;

            container.innerHTML = `
                <!-- CABEÇALHO DA CONCESSIONÁRIA -->
                <div class="bg-slate-950 p-4 rounded-xl border border-sky-500/40 flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
                    <div>
                        <span class="text-[10px] font-bold uppercase text-sky-400 bg-sky-500/20 px-2 py-0.5 rounded">Distribuidora Ativa</span>
                        <h4 class="text-base font-black text-white mt-1">${c.concessionaria.nome} — Norma ${c.concessionaria.norma}</h4>
                        <p class="text-xs text-slate-400">${c.concessionaria.descricao}</p>
                        <p id="lblFonteFatoresDemanda" class="text-[11px] mt-1 ${c.fatores.pendentes.length ? 'text-amber-300' : 'text-emerald-300'}">
                            Fatores de demanda: ${escHtml(c.fatores.resumo)}${c.fatores.via !== 'distribuidora' ? ` <span class="text-slate-400">(${escHtml(c.fatores.via === 'grupo' ? 'referência do grupo ' + c.fatores.grupo : 'referência ' + c.fatores.viaTexto)})</span>` : ''}
                        </p>
                    </div>
                    <div class="text-right">
                        <span class="text-[10px] text-slate-400 block">Fator de Demanda Resultante:</span>
                        <span class="text-xl font-black text-amber-400 font-mono">${(c.fatorDemandaGlobal * 100).toFixed(1)}%</span>
                    </div>
                </div>

                <!-- QUADRO RESUMO GERAL -->
                <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div class="bg-slate-950 p-3 rounded-xl border border-slate-800">
                        <span class="text-slate-400 text-[10px] block">Carga Total Instalada (C)</span>
                        <strong class="text-base font-mono text-white">${c.cargaInstaladaTotalKW.toFixed(2)} kW</strong>
                        <span class="text-[9px] text-slate-500 block">Soma de todas as potências</span>
                    </div>
                    <div class="bg-slate-950 p-3 rounded-xl border border-slate-800">
                        <span class="text-slate-400 text-[10px] block">Demanda Provável (D)</span>
                        <strong class="text-base font-mono text-emerald-400">${c.demandaTotalKW.toFixed(2)} kW</strong>
                        <span class="text-[9px] text-slate-400 block">D = a + b + c + d</span>
                    </div>
                    <div class="bg-slate-950 p-3 rounded-xl border border-slate-800">
                        <span class="text-slate-400 text-[10px] block">Demanda Aparente (kVA)</span>
                        <strong class="text-base font-mono text-emerald-300">${c.demandaTotalkVA.toFixed(2)} kVA</strong>
                        <span class="text-[9px] text-slate-500 block">FP = 0,95 Residencial</span>
                    </div>
                    <div class="bg-slate-950 p-3 rounded-xl border border-slate-800">
                        <span class="text-slate-400 text-[10px] block">Padrão da Concessionária</span>
                        <strong class="text-sm font-mono text-sky-300 block truncate">${c.categoriaAtend.id} (${c.categoriaAtend.tipo})</strong>
                        <span class="text-[9px] text-amber-300 font-bold block">Disjuntor ${c.categoriaAtend.disj}</span>
                    </div>
                </div>

                <!-- PARCELA A: ILUMINAÇÃO E TUGS -->
                <div class="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                    <div class="flex justify-between items-center border-b border-slate-850 pb-2">
                        <h5 class="font-bold text-amber-400 flex items-center gap-2">
                            <i class="fa-solid fa-lightbulb"></i> Parcela (a) — Iluminação e Tomadas de Uso Geral (TUGs)
                        </h5>
                        <div class="text-right">
                            <span class="text-slate-400 text-[10px]">Total Instalado: <strong class="text-white font-mono">${c.parcelaA.potKW.toFixed(2)} kW</strong></span>
                            <span class="mx-2 text-slate-600">•</span>
                            <span class="text-emerald-400 text-[10px]">Demanda Resultante: <strong class="font-mono text-emerald-300">${c.parcelaA.demKW.toFixed(2)} kW</strong></span>
                        </div>
                    </div>
                    <p class="text-[11px] text-slate-400">${c.parcelaA.modo === 'total' ? 'Um só fator, o da faixa em que cai a carga total' : 'Fatores acumulados faixa a faixa'} — ${seloOrigemFator(c.parcelaA.origem)} ${escHtml(c.parcelaA.fonte)}</p>
                    <div class="overflow-x-auto rounded-lg border border-slate-800">
                        <table class="w-full text-left text-[11px]">
                            <thead class="bg-slate-900 text-slate-400">
                                <tr>
                                    <th class="p-2">Faixa de Carga</th>
                                    <th class="p-2">Potência na Faixa (kW)</th>
                                    <th class="p-2">Fator de Demanda (Fd)</th>
                                    <th class="p-2 text-right">Demanda da Faixa (kW)</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-850">
                                ${c.parcelaA.memoria.map(m => `
                                    <tr>
                                        <td class="p-2 font-mono text-slate-300">${m.faixa}</td>
                                        <td class="p-2 font-mono text-white">${m.potencia.toFixed(2)} kW</td>
                                        <td class="p-2 font-mono text-amber-300 font-bold">${(m.fd * 100).toFixed(0)}%</td>
                                        <td class="p-2 font-mono text-emerald-400 font-bold text-right">${m.demanda.toFixed(3)} kW</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- PARCELAS b a e: APARELHOS DE USO ESPECÍFICO POR GRUPO DA NORMA -->
                <div class="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                    <div class="flex justify-between items-center border-b border-slate-850 pb-2">
                        <h5 class="font-bold text-rose-400 flex items-center gap-2">
                            <i class="fa-solid fa-plug"></i> Parcelas (b) a (e) — Aparelhos de uso específico, por grupo da norma
                        </h5>
                        <span class="text-emerald-400 text-[10px]">Demanda: <strong class="font-mono text-emerald-300">${(c.parcelaB.demKW + c.parcelaC.demKW + c.parcelaD.demKW + c.parcelaE.demKW).toFixed(2)} kW</strong></span>
                    </div>
                    ${c.grupos.length ? `
                    <div class="overflow-x-auto rounded-lg border border-slate-800">
                        <table id="tabelaGruposDemanda" class="w-full text-left text-[11px]">
                            <thead class="bg-slate-900 text-slate-400">
                                <tr><th class="p-2">Grupo</th><th class="p-2">Aparelhos</th><th class="p-2">Potência</th><th class="p-2">Fd</th><th class="p-2 text-right">Demanda</th><th class="p-2">Fonte</th></tr>
                            </thead>
                            <tbody class="divide-y divide-slate-850">
                                ${c.grupos.map(g => `
                                    <tr>
                                        <td class="p-2 text-slate-200">${escHtml(g.nome)}</td>
                                        <td class="p-2 text-slate-400">${g.itens.map(it => `${escHtml(it.nome)} (${it.potKW.toFixed(2)} kW)`).join('<br>')}</td>
                                        <td class="p-2 font-mono text-white">${g.potKW.toFixed(2)} kW</td>
                                        <td class="p-2 font-mono text-amber-300 font-bold">${(g.fd * 100).toFixed(0)}%</td>
                                        <td class="p-2 font-mono text-emerald-400 font-bold text-right">${g.demKW.toFixed(2)} kW</td>
                                        <td class="p-2 text-[10px] text-slate-400">${seloOrigemFator(g.origem)} ${escHtml(g.fonte)}</td>
                                    </tr>`).join('')}
                            </tbody>
                        </table>
                    </div>` : '<span class="text-slate-500 text-[11px] italic">Nenhum aparelho de uso específico (TUE) cadastrado no projeto.</span>'}
                </div>

                <!-- ENTRADA DE SERVIÇO HOMOLOGADA -->
                <div class="bg-gradient-to-r from-emerald-950/40 via-slate-950 to-slate-950 p-4 rounded-xl border border-emerald-500/50 space-y-2">
                    <h5 class="font-bold text-emerald-400 flex items-center gap-2">
                        <i class="fa-solid fa-circle-check"></i> Especificação Conclusiva do Padrão de Entrada da Concessionária
                    </h5>
                    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs pt-1">
                        <div>
                            <span class="text-slate-400 text-[10px] block">Categoria:</span>
                            <span class="font-bold text-white font-mono">${c.categoriaAtend.id} — ${c.categoriaAtend.tipo}</span>
                        </div>
                        <div>
                            <span class="text-slate-400 text-[10px] block">Disjuntor Caixa Medição:</span>
                            <span class="font-bold text-amber-300 font-mono">${c.categoriaAtend.disj} (Curva C)</span>
                        </div>
                        <div>
                            <span class="text-slate-400 text-[10px] block">Ramal Subterrâneo/Aéreo:</span>
                            <span class="font-bold text-emerald-400 font-mono">${c.categoriaAtend.cabo} Cobre</span>
                        </div>
                        <div>
                            <span class="text-slate-400 text-[10px] block">Eletroduto Padrão:</span>
                            <span class="font-bold text-sky-300 font-mono">${c.categoriaAtend.tubo}</span>
                        </div>
                    </div>
                </div>
            `;
        }

