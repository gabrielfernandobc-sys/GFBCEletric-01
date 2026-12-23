/* PRO-ELÉTRICA CAD — 18-pendencias.js
   Painel "Pendências do projeto": junta num só lugar os avisos que antes ficavam espalhados
   pelas abas (circuitos não conformes, alimentador, padrão de entrada, distribuidora × rede,
   desequilíbrio de fases, eletroduto do trecho agrupado e pontos da automação), cada um com
   o atalho para a aba e, quando existe, a ação que resolve.
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */

        const NIVEIS_PENDENCIA = {
            erro: { rotulo: 'Corrigir', icone: 'fa-circle-xmark', texto: 'text-red-300', fundo: 'bg-red-500/10 border-red-500/40' },
            aviso: { rotulo: 'Atenção', icone: 'fa-triangle-exclamation', texto: 'text-amber-300', fundo: 'bg-amber-500/10 border-amber-500/40' },
            info: { rotulo: 'Informação', icone: 'fa-circle-info', texto: 'text-sky-300', fundo: 'bg-sky-500/10 border-sky-500/40' }
        };
        const NOME_ABA_PENDENCIA = { planta: 'Planta', instalacoes: 'Instalações', alimentador: 'Quadro e circuitos', materiais: 'Materiais', automacao: 'Automação', arquivos: 'Arquivos' };

        /**
         * Pendências do projeto calculado.
         * @returns {Array<{nivel: 'erro'|'aviso'|'info', titulo: string, detalhe: string, aba: string, acao?: {rotulo: string, chamada: string}}>}
         */
        function coletarPendenciasProjeto() {
            const lista = [];
            const add = (nivel, titulo, detalhe, aba, acao) => lista.push({ nivel, titulo, detalhe: detalhe || '', aba, acao: acao || null });

            // 0. salvamento no navegador (js/armazenamento.js)
            if (typeof ArmazenamentoProjetos !== 'undefined') {
                const arm = ArmazenamentoProjetos.estado();
                if (arm.falha) {
                    add('erro', 'O projeto não está sendo salvo no navegador', `${arm.falha.mensagem}. Baixe uma cópia em arquivo para não perder o trabalho e libere espaço (apague projetos ou pontos de restauração antigos).`,
                        'arquivos', { rotulo: 'Baixar cópia (.proeletrica)', chamada: 'exportarArquivoProjeto()' });
                } else if (arm.aviso && arm.backend !== 'indexeddb') {
                    add('aviso', 'Armazenamento limitado neste navegador', arm.aviso, 'arquivos', { rotulo: 'Baixar cópia (.proeletrica)', chamada: 'exportarArquivoProjeto()' });
                }
                const id = state.projetoAtual && state.projetoAtual.id;
                const ultima = id ? Number(ArmazenamentoProjetos.getItem('proeletrica_ultima_copia_' + id)) || 0 : 0;
                if ((state.comodos || []).length && Date.now() - ultima > 7 * 86400000) {
                    add('info', ultima ? 'Cópia de segurança com mais de 7 dias' : 'Projeto sem cópia de segurança em arquivo',
                        'O navegador pode apagar os dados ao limpar o histórico: guarde uma cópia .proeletrica no computador ou na nuvem.', 'arquivos',
                        { rotulo: 'Baixar cópia (.proeletrica)', chamada: 'exportarArquivoProjeto()' });
                }
            }
            if (!(state.comodos || []).length) return lista;

            // 1. circuitos que não atendem à NBR 5410
            (state.circuitosCalculados || []).filter(c => !c.conforme).forEach(c => {
                add('erro', `C${c.num} ${c.nome}: não conforme`, (c.alertas || []).join(' ') || 'Verifique disjuntor, seção e queda de tensão.', 'alimentador');
            });

            // 2. padrão de entrada e alimentador
            const d = (typeof dadosUltimaDemandaCalculada !== 'undefined') ? dadosUltimaDemandaCalculada : null;
            if (d) {
                const nomesSist = { monofasico: 'monofásico', bifasico: 'bifásico', trifasico: 'trifásico' };
                if (d.excedeCategorias) {
                    add('erro', 'Demanda acima da maior categoria da distribuidora', `${d.demandaTotalkVA.toFixed(1).replace('.', ',')} kVA em ${d.concessionaria.nome}: consulte a distribuidora (média tensão ou entrada especial).`, 'alimentador');
                } else if (d.migrouSistema) {
                    const atual = (state.alimentacaoExterna && state.alimentacaoExterna.sistema) || 'bifasico';
                    add('aviso', `Padrão de entrada precisa ser ${nomesSist[d.sistemaCategoria]}`,
                        `${d.ibFaseSistema.toFixed(1).replace('.', ',')} A por fase no ${nomesSist[NBR5410.normalizarSistema(atual)]}, acima do maior disjuntor (${d.maiorDisjuntorSistema} A): categoria ${d.categoriaAtend.id} (${d.categoriaAtend.disj}).`,
                        'alimentador', { rotulo: `Mudar para ${nomesSist[d.sistemaCategoria]}`, chamada: 'aplicarSistemaDaCategoria()' });
                }
                if (!d.atendeRede) {
                    const redes = NBR5410.redesDaConcessionaria(d.concessionaria);
                    const outra = redes.length === 1 ? NBR5410.obterRede(redes[0]) : null;
                    add('aviso', `${d.concessionaria.nome} não informa a rede ${d.rede.rotulo}`, `Tensão informada pela distribuidora: ${d.concessionaria.tensao}. Confirme a rede do local.`,
                        'alimentador', outra ? { rotulo: `Usar a rede ${outra.rotulo}`, chamada: `alterarRedeTensao('${outra.id}')` } : null);
                } else if (d.categoriasEstimadas) {
                    add('info', 'Categorias da distribuidora estimadas para esta rede', `Os limites de ${d.concessionaria.nome} foram escalados para ${d.rede.rotulo}: confira a norma ${d.concessionaria.norma}.`, 'alimentador');
                }
                // distribuidora ainda não conferida com a norma oficial (js/nbr5410.js, PENDENCIAS_NORMAS)
                if (!d.concessionaria.fonteCategorias) {
                    add('aviso', 'Padrão de entrada com valores de referência', `As categorias de ${d.concessionaria.nome} não foram conferidas com a norma oficial: confirme a categoria ${d.categoriaAtend.id} (${d.categoriaAtend.disj}, ${d.categoriaAtend.cabo}) na ${d.concessionaria.norma} vigente antes de aprovar o projeto.`, 'alimentador');
                }
                // fatores de demanda usados no projeto que ainda não vêm do PDF conferido da norma (norma > conhecido > referência)
                if (d.fatores && d.fatores.pendentes.length) {
                    const pend = d.fatores.pendentes;
                    const como = d.fatores.via === 'distribuidora' ? 'valores de referência' : `valores de referência ${d.fatores.viaTexto}`;
                    add('aviso', 'Fatores de demanda não conferidos com a norma', `${pend.length} fator(es) de ${d.concessionaria.nome} sem conferência no PDF da norma (${como}): ${pend.map(f => f.nome).join('; ')}. Confira com a norma da concessionária antes de aprovar o projeto.`, 'alimentador');
                }
            }
            // relógio do computador que voltou no tempo (js/app/25-licenca.js): aviso, sem travar
            if (typeof conferirRelogio === 'function') {
                const rel = conferirRelogio();
                if (rel.atrasado) add('aviso', 'Relógio do computador atrasado', textoRelogioAtrasado(rel), 'arquivos');
            }
            // tabela de preços com mais de 90 dias (js/app/24-precos-atualizacao.js)
            if (typeof Precos !== 'undefined' && typeof referenciaTabelaPrecos === 'function') {
                const refPrecos = referenciaTabelaPrecos();
                if (Precos.tabelaDesatualizada(refPrecos)) {
                    add('info', 'Tabela de preços com mais de 90 dias', `Referência ${refPrecos} (${Precos.idadeTabelaDias(refPrecos)} dias): atualize pela SINAPI do seu estado ou pela planilha do fornecedor antes de fechar o orçamento.`,
                        'materiais', { rotulo: 'Atualizar preços', chamada: 'abrirAtualizarPrecos()' });
                }
            }
            const alim = state.alimentadorNBR, quadros = state.quadros || [], variosQuadros = quadros.length > 1;
            if (alim && Array.isArray(alim.alertas)) alim.alertas.forEach(a => add('erro', state.ramalColetivo ? 'Ramal do centro de medição' : 'Alimentador do quadro', a, 'alimentador'));
            quadros.forEach(q => {
                const onde = variosQuadros ? ` (${q.nome})` : '';
                if (q.alimentador && q.alimentador !== alim) (q.alimentador.alertas || []).forEach(a => add('erro', 'Alimentador do quadro' + onde, a, 'alimentador'));
                ((q.planoIdr && q.planoIdr.alertas) || []).forEach(a => add('aviso', 'Dispositivo DR do quadro' + onde, a, 'alimentador'));
            });

            // 3. distribuição de cargas e eletroduto do trecho agrupado
            const fases = state.cargaPorFaseNBR;
            if (fases && Object.keys(fases.cargaPorFase || {}).length > 1 && fases.desequilibrio > 0.2) {
                add('aviso', `Desequilíbrio de ${Math.round(fases.desequilibrio * 100)}% entre as fases`, 'Acima de 20%: redistribua circuitos entre as fases ou divida as cargas maiores.', 'alimentador');
            }
            const trecho = state.trechoAgrupadoNBR;
            if (trecho && trecho.atende === false) {
                add('erro', 'Eletroduto do trecho agrupado acima da taxa de ocupação', `${Math.round(trecho.taxa * 100)}% em DN ${trecho.dn} (máx. ${Math.round(trecho.taxaMax * 100)}%): use dois eletrodutos ou eletrocalha.`, 'alimentador');
            }

            // 4. automação residencial incluída no projeto
            const cfg = state.automacao;
            if (cfg && cfg.incluirNoProjeto && typeof calcularAutomacao === 'function') {
                let r = null;
                try { r = calcularAutomacao(); } catch (e) { r = null; }
                if (r && r.alimentacao && r.alimentacao.semPonto) {
                    add('aviso', `${r.alimentacao.semPonto} dispositivo(s) da automação sem ponto de alimentação`, 'Lance os pontos sugeridos na seção "Pontos de alimentação" da aba Automação.',
                        'automacao', r.alimentacao.sugestoes.length ? { rotulo: `Lançar ${r.alimentacao.sugestoes.length} ponto(s)`, chamada: 'lancarPontosAlimentacaoAutomacao()' } : null);
                }
                if (r && r.sugestoesNovas && r.sugestoesNovas.length) {
                    add('info', `${r.sugestoesNovas.length} sugestão(ões) nova(s) de dispositivo`, 'Pontos novos do projeto elétrico ainda não estão na lista editada da automação.', 'automacao');
                }
            }
            if (cfg && cfg.avisoRemovidos) {
                add('info', `${cfg.avisoRemovidos} dispositivo(s) removido(s) da automação`, 'O ponto de origem foi apagado do projeto elétrico.', 'automacao');
            }
            const ordem = { erro: 0, aviso: 1, info: 2 };
            return lista.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
        }

        /** Atualiza os botões de pendências (topo no computador e no celular) e o painel, se aberto. */
        function renderizarPendencias() {
            let lista;
            try { lista = coletarPendenciasProjeto(); } catch (e) { console.warn('Pendências:', e); return; }
            state.pendenciasProjeto = lista;
            const erros = lista.filter(p => p.nivel === 'erro').length, avisos = lista.filter(p => p.nivel === 'aviso').length;
            const relevantes = erros + avisos;
            const cor = erros ? 'bg-red-500/15 text-red-300 border-red-500/50' : (avisos ? 'bg-amber-500/15 text-amber-300 border-amber-500/50' : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/40');
            const icone = erros ? 'fa-circle-xmark' : (avisos ? 'fa-triangle-exclamation' : 'fa-circle-check');
            const titulo = relevantes ? `${relevantes} pendência${relevantes === 1 ? '' : 's'} no projeto` : 'Sem pendências no projeto';
            const btn = document.getElementById('btnPendenciasProjeto');
            if (btn) {
                btn.className = `px-2.5 py-1.5 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${cor}`;
                btn.title = titulo;
                btn.innerHTML = `<i class="fa-solid ${icone}"></i> <span>${relevantes ? `${relevantes} pendência${relevantes === 1 ? '' : 's'}` : 'Sem pendências'}</span>`;
            }
            const mob = document.getElementById('btnPendenciasProjetoMobile');
            if (mob) {
                mob.className = `relative p-2 rounded-xl text-xs font-bold border transition flex items-center justify-center ${cor}`;
                mob.title = titulo;
                mob.innerHTML = `<i class="fa-solid ${icone}"></i>${relevantes ? `<span class="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] leading-4 text-center">${relevantes}</span>` : ''}`;
            }
            const modal = document.getElementById('modalPendencias');
            if (modal && !modal.classList.contains('hidden')) preencherModalPendencias(lista);
        }

        function preencherModalPendencias(lista) {
            const corpo = document.getElementById('listaPendenciasProjeto');
            if (!corpo) return;
            if (!lista.length) {
                corpo.innerHTML = '<p class="text-emerald-300 text-sm p-4 text-center"><i class="fa-solid fa-circle-check"></i> Nenhuma pendência: circuitos, alimentador, padrão de entrada e automação conferidos.</p>';
                return;
            }
            corpo.innerHTML = lista.map(p => {
                const n = NIVEIS_PENDENCIA[p.nivel];
                return `<div class="p-3 rounded-xl border ${n.fundo} flex flex-col sm:flex-row sm:items-start gap-2">
                    <div class="flex-1 min-w-0">
                        <span class="text-[10px] font-bold uppercase ${n.texto}"><i class="fa-solid ${n.icone}"></i> ${n.rotulo}</span>
                        <p class="text-white text-xs font-bold mt-0.5 break-words">${escHtml(p.titulo)}</p>
                        ${p.detalhe ? `<p class="text-slate-300 text-[11px] mt-0.5 break-words">${escHtml(p.detalhe)}</p>` : ''}
                    </div>
                    <div class="flex flex-wrap gap-1.5 shrink-0">
                        ${p.acao ? `<button type="button" onclick="${p.acao.chamada}; renderizarPendencias();" class="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold">${escHtml(p.acao.rotulo)}</button>` : ''}
                        <button type="button" onclick="irParaPendencia('${p.aba}')" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700">Abrir ${escHtml(NOME_ABA_PENDENCIA[p.aba] || p.aba)}</button>
                    </div>
                </div>`;
            }).join('');
        }

        function abrirPainelPendencias() {
            const modal = document.getElementById('modalPendencias');
            if (!modal) return;
            modal.classList.remove('hidden');
            renderizarPendencias();
            preencherModalPendencias(state.pendenciasProjeto || []);
        }

        function fecharPainelPendencias() {
            const modal = document.getElementById('modalPendencias');
            if (modal) modal.classList.add('hidden');
        }

        function irParaPendencia(aba) {
            fecharPainelPendencias();
            trocarAba(aba);
        }

        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            const modal = document.getElementById('modalPendencias');
            if (modal && !modal.classList.contains('hidden')) { fecharPainelPendencias(); e.preventDefault(); }
        });
