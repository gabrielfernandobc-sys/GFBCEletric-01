/* PRO-ELÉTRICA CAD — 26-configuracoes.js
   Janela "Configurações": unidades de medida da exibição (regras em js/unidades.js).
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */
        // Os textos da tela são traduzidos no próprio DOM: cada nó guarda o texto original, para voltar
        // atrás ou trocar de unidade sem recalcular o projeto. Com as unidades de fábrica nada é observado.
        const _originaisUnidades = new WeakMap();      // nó → { chave: { original, exibido } }
        const FORA_DAS_UNIDADES = 'script, style, textarea, [data-sem-unidades]';
        let _observadorUnidades = null;

        function _traduzirUnidade(no, chave, atual, gravar) {
            const guardados = _originaisUnidades.get(no) || {};
            const g = guardados[chave];
            const original = g && g.exibido === atual ? g.original : atual;
            const exibido = Unidades.texto(original);
            if (exibido !== original) { guardados[chave] = { original, exibido }; _originaisUnidades.set(no, guardados); }
            else if (g) delete guardados[chave];
            if (exibido !== atual) gravar(exibido);
        }

        /** Traduz os textos e as dicas (title) de um nó e de tudo dentro dele. */
        function traduzirUnidadesNaTela(raiz) {
            if (!raiz) return;
            if (raiz.nodeType === Node.TEXT_NODE) {
                if (raiz.parentElement && !raiz.parentElement.closest(FORA_DAS_UNIDADES)) _traduzirUnidade(raiz, 'texto', raiz.data, t => { raiz.data = t; });
                return;
            }
            if (raiz.nodeType !== Node.ELEMENT_NODE || raiz.closest(FORA_DAS_UNIDADES)) return;
            const percurso = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
            const textos = [];
            while (percurso.nextNode()) if (/\d/.test(percurso.currentNode.data)) textos.push(percurso.currentNode);
            textos.forEach(traduzirUnidadesNaTela);
            [raiz, ...raiz.querySelectorAll('[title]')].forEach(el => {
                if (el.hasAttribute('title') && !el.closest(FORA_DAS_UNIDADES)) _traduzirUnidade(el, 'title', el.getAttribute('title'), t => el.setAttribute('title', t));
            });
        }

        /** Liga (ou desliga) a tradução conforme as unidades em uso. */
        function atualizarUnidadesNaTela() {
            if (_observadorUnidades) { _observadorUnidades.disconnect(); _observadorUnidades = null; }
            traduzirUnidadesNaTela(document.body);
            if (!Unidades.alteradas()) return;
            _observadorUnidades = new MutationObserver(mudancas => mudancas.forEach(m => {
                if (m.type === 'childList') m.addedNodes.forEach(traduzirUnidadesNaTela);
                else if (m.type === 'characterData') traduzirUnidadesNaTela(m.target);
                else if (m.target.hasAttribute('title') && !m.target.closest(FORA_DAS_UNIDADES)) {
                    _traduzirUnidade(m.target, 'title', m.target.getAttribute('title'), t => m.target.setAttribute('title', t));
                }
            }));
            _observadorUnidades.observe(document.body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['title'] });
        }

        function alterarUnidade(grupo, valor) {
            _aplicarUnidades(Object.assign({}, Unidades.atuais(), { [grupo]: valor }));
        }

        function restaurarUnidades() {
            _aplicarUnidades(Unidades.PADRAO);
        }

        function _aplicarUnidades(novas) {
            const u = Unidades.definir(novas);
            try { localStorage.setItem(CHAVE_UNIDADES, JSON.stringify(u)); } catch (e) { /* vale só nesta sessão */ }
            atualizarUnidadesNaTela();
            // só o que é desenhado: os cálculos não dependem da unidade
            desenharCAD();
            desenharInstalacoes();
            renderizarQuadroDIN();
            const foco = document.activeElement && document.activeElement.name ? { nome: document.activeElement.name, valor: document.activeElement.value } : null;
            renderizarConfiguracoes();
            if (foco && foco.nome.startsWith('unidade_')) document.querySelector(`input[name="${foco.nome}"][value="${foco.valor}"]`)?.focus();   // teclado continua no mesmo lugar
        }

        function renderizarConfiguracoes() {
            const corpo = document.getElementById('corpoConfiguracoes');
            if (!corpo) return;
            const u = Unidades.atuais();
            const grupos = Unidades.GRUPOS.map(g => `
                <fieldset class="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                    <legend class="px-1 text-white font-bold text-xs">${escHtml(g.nome)}</legend>
                    <div class="grid grid-cols-1 sm:grid-cols-${g.opcoes.length === 3 ? 3 : 2} gap-2">${g.opcoes.map(o => `
                        <label class="flex items-start gap-2 p-2 rounded-lg border cursor-pointer ${u[g.id] === o.id ? 'border-amber-500 bg-amber-500/20' : 'border-slate-700 bg-slate-900'}">
                            <input type="radio" name="unidade_${g.id}" value="${o.id}" ${u[g.id] === o.id ? 'checked' : ''} onchange="alterarUnidade('${g.id}', '${o.id}')" class="mt-0.5">
                            <span><span class="block text-slate-200 font-bold">${escHtml(o.nome)}</span><span class="block text-slate-400 font-mono">${escHtml(o.exemplo)}</span></span>
                        </label>`).join('')}
                    </div>
                    ${g.nota ? `<p class="text-[11px] text-slate-400 mt-2">${escHtml(g.nota)}</p>` : ''}
                </fieldset>`).join('');
            const linha = (nome, pares, sinal) => `<p class="text-slate-300"><strong class="text-white">${nome}:</strong> ${pares.map(([a, b]) => `<span class="whitespace-nowrap font-mono">${a} ${sinal} ${escHtml(b)}</span>`).join(' • ')}</p>`;
            corpo.innerHTML = `<h4 class="text-sm font-black text-white">Unidades de medida</h4>${grupos}
                <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-2 text-[11px]">
                    <h4 class="text-white font-bold text-xs">Equivalências</h4>
                    ${linha('Eletrodutos (mm = pol.)', Object.entries(Unidades.POLEGADAS), '=')}
                    ${linha('Cabos (mm² ≈ AWG)', NBR5410.SECOES_PADRONIZADAS.map(s => [String(s).replace('.', ','), Unidades.AWG[s]]), '≈')}
                </div>
                <p class="text-[11px] text-slate-400">As unidades valem para as telas, as pranchas, o Excel e o memorial em Word. Os campos de digitação e os cálculos continuam em metros, mm² e W.</p>`;
        }

        function abrirConfiguracoes() {
            renderizarConfiguracoes();
            const modal = document.getElementById('modalConfiguracoes');
            if (modal) modal.classList.remove('hidden');
        }

        function fecharConfiguracoes() {
            const modal = document.getElementById('modalConfiguracoes');
            if (modal) modal.classList.add('hidden');
        }

        document.addEventListener('keydown', e => {
            const modal = document.getElementById('modalConfiguracoes');
            if (e.key !== 'Escape' || !modal || modal.classList.contains('hidden')) return;
            fecharConfiguracoes();
            e.preventDefault();
        });

        document.addEventListener('DOMContentLoaded', () => { if (Unidades.alteradas()) atualizarUnidadesNaTela(); });
