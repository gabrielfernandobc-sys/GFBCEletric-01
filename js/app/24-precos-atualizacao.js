/* PRO-ELÉTRICA CAD — 24-precos-atualizacao.js
   Atualização da tabela de preços do projeto: planilha de Preços de Insumos da SINAPI (baixada
   pelo usuário no site da Caixa, por estado), planilha própria (modelo gerado pelo app, com os
   preços do fornecedor) e aviso quando a tabela passa de 90 dias. Casamento e leitura das
   planilhas: js/precos.js. Leitura de .xlsx: SheetJS (js/bibliotecas.js).
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */

        let _previaPrecos = null;   // { origem, descricao, referencia, itens: [{ cat, chave, nome, preco, fonte, detalhe }] }

        /** Referência (mês/ano ou data) da tabela de preços do projeto. */
        function referenciaTabelaPrecos() {
            inicializarTabelaPrecos();
            return state.tabelaPrecos.referencia || DATA_TABELA_PRECOS_REFERENCIA;
        }

        function precoAtualDoItem(cat, chave) {
            inicializarTabelaPrecos();
            const it = state.tabelaPrecos[cat] && state.tabelaPrecos[cat][chave];
            if (!it) return null;
            const v = Number(it.metro !== undefined ? it.metro : it.unit);
            return isFinite(v) ? v : null;
        }

        function ufPadraoPrecos() {
            const conc = NBR5410.CONCESSIONARIAS[state.concessionariaId];
            const perfil = (typeof obterPerfilEscritorio === 'function') ? obterPerfilEscritorio() : {};
            const daCidade = /\b([A-Z]{2})\s*$/.exec(String(perfil.cidade || '').toUpperCase());
            if (daCidade && Precos.UFS.includes(daCidade[1])) return daCidade[1];
            return (conc && conc.ufs.find(u => Precos.UFS.includes(u))) || 'MG';
        }

        function abrirAtualizarPrecos() {
            _previaPrecos = null;
            renderizarAtualizarPrecos();
            const modal = document.getElementById('modalAtualizarPrecos');
            if (modal) modal.classList.remove('hidden');
        }

        function fecharAtualizarPrecos() {
            const modal = document.getElementById('modalAtualizarPrecos');
            if (modal) modal.classList.add('hidden');
        }

        function renderizarAtualizarPrecos() {
            const corpo = document.getElementById('corpoAtualizarPrecos');
            if (!corpo) return;
            inicializarTabelaPrecos();
            const ref = referenciaTabelaPrecos();
            const dias = Precos.idadeTabelaDias(ref);
            const antiga = Precos.tabelaDesatualizada(ref);
            const uf = ufPadraoPrecos();
            corpo.innerHTML = `
                <section class="rounded-xl border ${antiga ? 'border-amber-500/40 bg-amber-500/10' : 'border-slate-800 bg-slate-950'} p-3 text-[11px] text-slate-300">
                    <strong class="text-white">Tabela atual:</strong> ${escHtml(state.tabelaPrecos.fonteAtual || 'Tabela de referência do app')}
                    — referência ${escHtml(ref)}${dias != null ? ` (${dias} dias)` : ''}.
                    ${antiga ? '<span class="text-amber-300 font-bold">Mais de 90 dias: atualize antes de fechar o orçamento.</span>' : ''}
                </section>
                <section class="space-y-2">
                    <h4 class="text-white font-bold text-xs">SINAPI (Caixa) por estado</h4>
                    <p class="text-[11px] text-slate-400">No site da Caixa (SINAPI → relatórios mensais), baixe o relatório de <strong>Preços de Insumos</strong> e escolha aqui o arquivo .xlsx
                        (se vier em .zip, extraia antes). O app casa cada material pela descrição e mostra a prévia antes de aplicar.</p>
                    <div class="flex flex-wrap items-end gap-2">
                        <label class="flex flex-col gap-1"><span class="text-[10px] text-slate-400">Estado</span>
                            <select id="selUfSinapi" class="bg-slate-950 border border-slate-700 text-white rounded-lg px-2 py-1.5 text-xs">${Precos.UFS.map(u => `<option ${u === uf ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
                        <label class="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"><i class="fa-solid fa-file-excel"></i> Escolher planilha da SINAPI
                            <input id="inputPlanilhaSinapi" type="file" accept=".xlsx,.xls,.csv" class="hidden" onchange="importarPlanilhaPrecos(this, 'sinapi')"></label>
                        <a href="https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/" target="_blank" rel="noopener" class="text-[11px] text-sky-300 underline">Site da SINAPI</a>
                    </div>
                </section>
                <section class="space-y-2">
                    <h4 class="text-white font-bold text-xs">Planilha própria (preços do seu fornecedor)</h4>
                    <p class="text-[11px] text-slate-400">Baixe o modelo com os materiais do app, preencha a coluna "Novo preço" e importe. Também vale uma planilha com as colunas Item e Preço.</p>
                    <div class="flex flex-wrap gap-2">
                        <button type="button" onclick="baixarModeloPlanilhaPrecos()" class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700"><i class="fa-solid fa-download"></i> Baixar modelo (.xlsx)</button>
                        <label class="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"><i class="fa-solid fa-file-import"></i> Importar planilha
                            <input id="inputPlanilhaPropria" type="file" accept=".xlsx,.xls,.csv" class="hidden" onchange="importarPlanilhaPrecos(this, 'propria')"></label>
                        <button type="button" onclick="restaurarPrecosReferencia()" class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold border border-slate-700">Voltar à tabela de referência do app</button>
                    </div>
                </section>
                <div id="previaPrecos"></div>`;
        }

        /** Linhas (arrays) de todas as abas da planilha. */
        async function lerLinhasPlanilha(arquivo) {
            await Bibliotecas.carregar('xlsx');
            const buf = await arquivo.arrayBuffer();
            const wb = XLSX.read(buf, { type: 'array' });
            return wb.SheetNames.map(nome => ({ nome, linhas: XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: '' }) }));
        }

        async function importarPlanilhaPrecos(input, origem) {
            const arquivo = input && input.files && input.files[0];
            if (!arquivo) return null;
            input.value = '';
            let abas;
            try {
                abas = await lerLinhasPlanilha(arquivo);
            } catch (e) {
                mostrarNotificacaoToast('Não foi possível ler a planilha: ' + (e.message || e), 'erro');
                return null;
            }
            if (origem === 'sinapi') {
                const ufSel = (document.getElementById('selUfSinapi') || {}).value || ufPadraoPrecos();
                const uf = Precos.ufDoArquivo(arquivo.name) || ufSel;
                let melhor = null;
                abas.forEach(a => { const r = Precos.casarSinapi(a.linhas, uf); if (!r.erro && (!melhor || r.encontrados.length > melhor.encontrados.length)) melhor = Object.assign(r, { linhas: a.linhas }); });
                if (!melhor) {
                    const erro = abas.map(a => Precos.casarSinapi(a.linhas, uf).erro).find(Boolean);
                    mostrarNotificacaoToast(erro || 'Planilha da SINAPI não reconhecida.', 'erro');
                    return null;
                }
                const mes = Precos.mesReferencia(arquivo.name, melhor.linhas) || `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`;
                _previaPrecos = { origem: 'sinapi', descricao: `SINAPI ${uf} ${mes}`, referencia: mes,
                    itens: melhor.encontrados.map(e => ({ cat: e.cat, chave: e.chave, nome: e.nome, preco: e.preco, fonte: `SINAPI ${uf} ${mes} (cód. ${e.codigo})`, detalhe: `${e.codigo} — ${e.descricao}` })),
                    naoEncontrados: melhor.naoEncontrados };
            } else {
                let lido = null;
                abas.some(a => { const r = Precos.lerPlanilhaPropria(a.linhas); if (!r.erro && r.precos.length) { lido = r; return true; } return false; });
                if (!lido) {
                    mostrarNotificacaoToast('Nenhum preço reconhecido: use o modelo baixado pelo app (colunas Item ou Chave e Preço).', 'erro');
                    return null;
                }
                const hoje = new Date().toISOString().slice(0, 10);
                const nome = arquivo.name.replace(/\.[^.]+$/, '').slice(0, 60);
                _previaPrecos = { origem: 'planilha', descricao: `Planilha própria (${nome})`, referencia: hoje,
                    itens: lido.precos.map(p => ({ cat: p.cat, chave: p.chave, nome: p.nome, preco: p.preco, fonte: `Planilha própria (${nome})`, detalhe: '' })), naoEncontrados: [], ignoradas: lido.ignoradas };
            }
            renderizarPreviaPrecos();
            return _previaPrecos;
        }

        function renderizarPreviaPrecos() {
            const el = document.getElementById('previaPrecos');
            if (!el || !_previaPrecos) return;
            const fmt = v => v == null ? '—' : 'R$ ' + Number(v).toFixed(2).replace('.', ',');
            const p = _previaPrecos;
            el.innerHTML = `
                <section class="space-y-2">
                    <h4 class="text-white font-bold text-xs">Prévia: ${escHtml(p.descricao)} — ${p.itens.length} preço(s) encontrado(s)</h4>
                    ${p.naoEncontrados && p.naoEncontrados.length ? `<details class="text-[10px] text-amber-300"><summary class="cursor-pointer">${p.naoEncontrados.length} material(is) sem correspondência na planilha: continuam com o preço atual</summary>
                        <p class="mt-1 text-slate-400">${escHtml(p.naoEncontrados.join('; '))}.</p></details>` : ''}
                    ${p.ignoradas ? `<p class="text-[10px] text-slate-500">${p.ignoradas} linha(s) sem item reconhecido ou sem preço foram ignoradas.</p>` : ''}
                    <div class="overflow-x-auto rounded-xl border border-slate-800 max-h-72"><table class="w-full text-[11px] text-slate-300">
                        <thead class="bg-slate-950 text-[10px] uppercase text-slate-400 sticky top-0"><tr><th class="p-2"></th><th class="p-2 text-left">Material</th><th class="p-2 text-left">Origem</th><th class="p-2 text-right">Atual</th><th class="p-2 text-right">Novo</th></tr></thead>
                        <tbody class="divide-y divide-slate-800">${p.itens.map((it, i) => `
                            <tr><td class="p-2"><input type="checkbox" class="chkPreviaPreco rounded bg-slate-950 border-slate-700" data-i="${i}" checked></td>
                                <td class="p-2 text-white">${escHtml(it.nome)}</td><td class="p-2 text-[10px] text-slate-400">${escHtml(it.detalhe || it.fonte)}</td>
                                <td class="p-2 text-right font-mono whitespace-nowrap">${fmt(precoAtualDoItem(it.cat, it.chave))}</td><td class="p-2 text-right font-mono whitespace-nowrap text-emerald-300">${fmt(it.preco)}</td></tr>`).join('')}
                        </tbody></table></div>
                    <button type="button" onclick="aplicarPreviaPrecos()" class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"><i class="fa-solid fa-check"></i> Aplicar os preços marcados</button>
                </section>`;
        }

        /** Grava os preços marcados na tabela do projeto e recalcula o orçamento. */
        function aplicarPreviaPrecos() {
            if (!_previaPrecos) return 0;
            const marcados = [...document.querySelectorAll('.chkPreviaPreco')].filter(c => c.checked).map(c => _previaPrecos.itens[Number(c.dataset.i)]);
            const n = aplicarPrecosTabela(marcados, _previaPrecos);
            _previaPrecos = null;
            renderizarAtualizarPrecos();
            mostrarNotificacaoToast(`${n} preço(s) atualizado(s) (${state.tabelaPrecos.fonteAtual}). Orçamento recalculado.`, 'sucesso');
            return n;
        }

        function aplicarPrecosTabela(itens, origem) {
            inicializarTabelaPrecos();
            const r2 = v => Math.round(v * 100) / 100;
            let n = 0;
            (itens || []).forEach(p => {
                const it = state.tabelaPrecos[p.cat] && state.tabelaPrecos[p.cat][p.chave];
                if (!it || !(p.preco > 0)) return;
                if (it.metro !== undefined) {
                    it.metro = r2(p.preco);
                    if (it.rolo100 !== undefined) it.rolo100 = r2(p.preco * 100);
                    if (it.rolo50 !== undefined) it.rolo50 = r2(p.preco * 50);
                } else it.unit = r2(p.preco);
                it.customizado = true;
                it.fonte = textoSeguro(String(p.fonte || origem.descricao)).slice(0, 120);
                n++;
            });
            if (n) {
                state.tabelaPrecos.fonteAtual = textoSeguro(String(origem.descricao)).slice(0, 120);
                state.tabelaPrecos.referencia = origem.referencia;
                atualizarTabelas();
                if (typeof salvarProjetoSilencioso === 'function') salvarProjetoSilencioso().catch(() => {});
            }
            return n;
        }

        function restaurarPrecosReferencia() {
            state.tabelaPrecos = JSON.parse(JSON.stringify(PRECOS_PADRAO_MATERIAIS));
            state.tabelaPrecos.fonteAtual = 'Tabela de referência do app';
            atualizarTabelas();
            if (typeof salvarProjetoSilencioso === 'function') salvarProjetoSilencioso().catch(() => {});
            renderizarAtualizarPrecos();
            mostrarNotificacaoToast('Preços de volta à tabela de referência do app.', 'info');
        }

        async function baixarModeloPlanilhaPrecos() {
            try {
                await Bibliotecas.carregar('xlsx');
            } catch (e) {
                mostrarNotificacaoToast('Não foi possível carregar o módulo do Excel.', 'erro');
                return;
            }
            const linhas = Precos.linhasPlanilhaModelo(state.tabelaPrecos, precoAtualDoItem);
            const ws = XLSX.utils.aoa_to_sheet(linhas);
            ws['!cols'] = [{ wch: 12 }, { wch: 18 }, { wch: 46 }, { wch: 8 }, { wch: 16 }, { wch: 16 }];
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Preços');
            XLSX.writeFile(wb, 'Modelo_precos_PRO-ELETRICA.xlsx');
        }
