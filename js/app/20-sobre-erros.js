/* PRO-ELÉTRICA CAD — 20-sobre-erros.js
   "Sobre o PRO-ELÉTRICA": versão, base normativa, armazenamento, licenças de terceiros, termos
   e suporte. Registro local de erros (exceções e promessas rejeitadas sem tratamento), que só sai
   do computador no relatório que o próprio usuário baixa ou envia ao suporte (js/produto.js).
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */

        const CHAVE_REGISTRO_ERROS = 'proeletrica_registro_erros';

        function obterRegistroErros() {
            try { const v = JSON.parse(localStorage.getItem(CHAVE_REGISTRO_ERROS) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
        }

        let _registrandoErro = false;
        /** Guarda o erro no registro local (até 50, iguais em sequência viram um só com a contagem). */
        function registrarErroApp(dados) {
            if (_registrandoErro) return;              // um erro dentro do próprio registro não entra em laço
            _registrandoErro = true;
            try {
                const aba = (document.body && document.body.dataset && document.body.dataset.aba) || '';
                const lista = Produto.registrarErro(obterRegistroErros(), Object.assign({ aba }, dados));
                localStorage.setItem(CHAVE_REGISTRO_ERROS, JSON.stringify(lista));
                const lbl = document.getElementById('lblContagemErrosSobre');
                if (lbl) lbl.textContent = String(lista.length);
            } catch (e) { /* sem localStorage: o erro só aparece no console */ }
            _registrandoErro = false;
        }

        window.addEventListener('error', ev => {
            if (!ev || !ev.message) return;            // erros de carregamento de arquivos não chegam aqui
            const arquivo = String(ev.filename || '').replace(/^.*\/\/[^/]+\//, '');
            registrarErroApp({ mensagem: ev.message, origem: arquivo ? `${arquivo}:${ev.lineno || 0}:${ev.colno || 0}` : '', pilha: ev.error && ev.error.stack });
        });
        window.addEventListener('unhandledrejection', ev => {
            const r = ev && ev.reason;
            registrarErroApp({ mensagem: 'Promessa rejeitada: ' + ((r && (r.message || r.name)) || String(r)), pilha: r && r.stack });
        });

        function limparRegistroErros() {
            try { localStorage.removeItem(CHAVE_REGISTRO_ERROS); } catch (e) { /* sem localStorage */ }
            renderizarSobre();
            mostrarNotificacaoToast('Registro de erros limpo.', 'info');
        }

        /** Relatório para o suporte (só leva o projeto se o usuário marcar). */
        function montarRelatorioSuporte() {
            const incluir = !!(document.getElementById('chkRelatorioIncluirProjeto') || {}).checked;
            const descricao = (document.getElementById('txtRelatorioDescricao') || {}).value || '';
            return Produto.montarRelatorio({
                ambiente: {
                    navegador: navigator.userAgent, idioma: navigator.language, tela: `${screen.width}×${screen.height} @${window.devicePixelRatio || 1}x`,
                    janela: `${window.innerWidth}×${window.innerHeight}`, instalado: window.matchMedia && window.matchMedia('(display-mode: standalone)').matches,
                    aba: (document.body && document.body.dataset.aba) || ''
                },
                armazenamento: (typeof ArmazenamentoProjetos !== 'undefined') ? ArmazenamentoProjetos.estado() : null,
                descricao,
                erros: obterRegistroErros(),
                incluirProjeto: incluir,
                projeto: incluir ? { projeto: state.projetoAtual, estado: exportarSnapshotEstado() } : null
            });
        }

        function baixarRelatorioSuporte() {
            const rel = montarRelatorioSuporte();
            const blob = new Blob([JSON.stringify(rel, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `relatorio-proeletrica-${Produto.VERSAO_APP}-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            mostrarNotificacaoToast('Relatório baixado. Envie o arquivo ao suporte.', 'sucesso');
            return rel;
        }

        function enviarRelatorioPorEmail() {
            const email = Produto.CONTATO_SUPORTE.email;
            if (!email) return;
            const rel = baixarRelatorioSuporte();
            const assunto = `${Produto.NOME} ${Produto.VERSAO_APP} — relato de problema`;
            window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(Produto.resumoRelatorio(rel))}`;
        }

        // ---------------------------------------------------------------------
        // Janela "Sobre"
        // ---------------------------------------------------------------------
        function renderizarSobre() {
            const corpo = document.getElementById('corpoSobre');
            if (!corpo) return;
            const dataBR = d => String(d).split('-').reverse().join('/');
            const arm = (typeof ArmazenamentoProjetos !== 'undefined') ? ArmazenamentoProjetos.estado() : null;
            const ondeArm = !arm ? '—' : (arm.backend === 'indexeddb' ? 'Banco local do navegador (IndexedDB)' : (arm.backend === 'localStorage' ? 'Armazenamento limitado do navegador (≈ 5 MB)' : 'Somente nesta sessão'));
            const erros = obterRegistroErros();
            const suporte = Produto.CONTATO_SUPORTE;
            corpo.innerHTML = `
                <section class="space-y-1">
                    <p class="text-white text-sm font-black">${escHtml(Produto.NOME)}</p>
                    <p class="text-slate-300 text-[11px]">Versão <strong class="font-mono text-amber-300">${escHtml(Produto.VERSAO_APP)}</strong> de ${dataBR(Produto.DATA_VERSAO)}</p>
                    <p class="text-slate-400 text-[11px]">${escHtml(Produto.COPYRIGHT)} Software proprietário: uso sujeito ao <button type="button" onclick="fecharSobre(); abrirTermosUso(false)" class="text-sky-300 underline">contrato de licença de uso</button>; proibido copiar, redistribuir, descompilar ou revender.</p>
                    ${typeof textoSituacaoLicenca === 'function' ? `<p class="text-slate-300 text-[11px]">Licença: ${escHtml(textoSituacaoLicenca())} <button type="button" onclick="fecharSobre(); abrirLicenca()" class="text-sky-300 underline">gerenciar</button></p>` : ''}
                </section>
                <section class="space-y-1">
                    <h4 class="text-white font-bold text-xs">Novidades desta versão</h4>
                    <ul class="list-disc pl-4 text-[11px] text-slate-300 space-y-0.5">${((Produto.NOVIDADES[0] && Produto.NOVIDADES[0].itens) || []).map(i => `<li>${escHtml(i)}</li>`).join('')}</ul>
                    <div class="flex flex-wrap gap-3 pt-0.5">
                        <button type="button" onclick="fecharSobre(); abrirNovidades(true)" class="text-sky-300 underline text-[11px]">Todas as versões</button>
                        <button type="button" onclick="fecharSobre(); iniciarTour()" class="text-sky-300 underline text-[11px]">Tour de primeiros passos</button>
                    </div>
                </section>
                <section class="space-y-1">
                    <h4 class="text-white font-bold text-xs">Base técnica</h4>
                    <ul class="list-disc pl-4 text-[11px] text-slate-300 space-y-0.5">
                        <li>ABNT NBR 5410 (instalações elétricas de baixa tensão): Tabelas 35 a 37, 40, 42, 47 e 58.</li>
                        <li>Distribuidoras conferidas com a norma oficial: ${Object.values(NBR5410.CONCESSIONARIAS).filter(c => c.fonteCategorias).map(c => `${escHtml(c.nome)} (${escHtml(c.fonteCategorias)})`).join('; ')}. As demais usam valores de referência: confira o padrão de entrada na norma vigente.</li>
                        <li>Fatores de demanda conferidos no PDF da norma: ${Object.values(NBR5410.PERFIS_FATORES).filter(p => p.origem === 'norma').map(p => `${escHtml(p.fonte.norma)} (${escHtml(p.fonte.revisao)}, conferida em ${escHtml(p.fonte.conferidoEm.split('-').reverse().join('/'))})`).join('; ')}. Sem PDF, vale a referência do grupo econômico ou da região (norma &gt; conhecido &gt; referência), sempre marcada como "valor de referência".</li>
                        <li>Tabela de preços de referência: ${escHtml(typeof DATA_TABELA_PRECOS_REFERENCIA !== 'undefined' ? DATA_TABELA_PRECOS_REFERENCIA : '—')}.</li>
                    </ul>
                </section>
                <section class="space-y-1">
                    <h4 class="text-white font-bold text-xs">Onde ficam os projetos</h4>
                    <p class="text-[11px] text-slate-300">${escHtml(ondeArm)}${arm && arm.falha ? ` — <span class="text-red-300">${escHtml(arm.falha.mensagem)}</span>` : ''}. Guarde cópias .proeletrica dos projetos importantes.</p>
                </section>
                <section class="space-y-1.5">
                    <h4 class="text-white font-bold text-xs">Licenças de terceiros</h4>
                    <div class="overflow-x-auto rounded-xl border border-slate-800"><table class="w-full text-[11px] text-slate-300">
                        <thead class="bg-slate-950 text-[10px] uppercase text-slate-400"><tr><th class="p-2 text-left">Componente</th><th class="p-2 text-left">Uso</th><th class="p-2 text-left">Licença</th></tr></thead>
                        <tbody class="divide-y divide-slate-800">${Produto.LICENCAS.map(l => `
                            <tr><td class="p-2 text-white">${escHtml(l.nome)}</td><td class="p-2">${escHtml(l.uso)}</td>
                            <td class="p-2"><a href="${escHtml(l.arquivo)}" target="_blank" rel="noopener" class="text-sky-300 underline">${escHtml(l.licenca)}</a></td></tr>`).join('')}
                        </tbody></table></div>
                </section>
                <section class="space-y-2">
                    <h4 class="text-white font-bold text-xs">Relatar um problema</h4>
                    <p class="text-[11px] text-slate-400">Erros registrados neste navegador: <strong id="lblContagemErrosSobre" class="text-white font-mono">${erros.length}</strong>. O relatório só sai do seu computador quando você o baixa e envia ao suporte.</p>
                    <textarea id="txtRelatorioDescricao" rows="3" maxlength="4000" placeholder="O que aconteceu? (opcional)" class="w-full bg-slate-950 border border-slate-700 text-white rounded-lg p-2 text-[11px]"></textarea>
                    <label class="flex items-center gap-2 text-[11px] text-slate-300"><input id="chkRelatorioIncluirProjeto" type="checkbox" class="rounded bg-slate-950 border-slate-700"> Incluir o projeto aberto (pode conter nome e endereço da obra)</label>
                    <div class="flex flex-wrap gap-2">
                        <button type="button" onclick="baixarRelatorioSuporte()" class="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold"><i class="fa-solid fa-file-arrow-down"></i> Baixar relatório</button>
                        ${suporte.email ? `<button type="button" onclick="enviarRelatorioPorEmail()" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"><i class="fa-solid fa-envelope"></i> Enviar ao suporte</button>` : ''}
                        <button type="button" onclick="limparRegistroErros()" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700">Limpar registro</button>
                    </div>
                    ${suporte.site ? `<p class="text-[11px]"><a href="${escHtml(suporte.site)}" target="_blank" rel="noopener" class="text-sky-300 underline">Central de ajuda</a></p>` : ''}
                </section>
                <section class="pt-1 border-t border-slate-800">
                    <button type="button" onclick="fecharSobre(); abrirTermosUso(false)" class="text-sky-300 underline text-[11px]">Termos de uso e política de privacidade</button>
                </section>`;
        }

        function abrirSobre() {
            renderizarSobre();
            const modal = document.getElementById('modalSobre');
            if (modal) modal.classList.remove('hidden');
        }

        function fecharSobre() {
            const modal = document.getElementById('modalSobre');
            if (modal) modal.classList.add('hidden');
        }

        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            const modal = document.getElementById('modalSobre');
            if (modal && !modal.classList.contains('hidden')) { fecharSobre(); e.preventDefault(); }
        });

        // versão no rodapé do menu do celular
        document.addEventListener('proeletrica:pronto', () => {
            const lbl = document.getElementById('lblVersaoAppMobile');
            if (lbl) lbl.textContent = `PRO-ELÉTRICA CAD NBR 5410 • versão ${Produto.VERSAO_APP}`;
        });
