/* PRO-ELÉTRICA CAD — 23-primeiros-passos.js
   Tour de primeiros passos (na primeira abertura, depois do aceite dos termos, e de novo pelo
   menu) e a janela de novidades da versão (depois de uma atualização). O registro de mudanças
   fica em js/produto.js (Produto.NOVIDADES).
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */

        const CHAVE_TOUR_VISTO = 'proeletrica_tour_visto';
        const CHAVE_VERSAO_VISTA = 'proeletrica_versao_vista';

        /**
         * Passos do tour. `alvos`: seletores em ordem de preferência (computador, celular); sem
         * nenhum visível, o cartão aparece no centro da tela.
         */
        const PASSOS_TOUR = [
            { titulo: 'Bem-vindo ao PRO-ELÉTRICA CAD', texto: 'Em 6 passos rápidos você conhece o caminho de um projeto elétrico residencial completo: da planta às pranchas, ao memorial e à proposta para o cliente.', alvos: [] },
            { titulo: 'Comece pelo menu Arquivo', texto: 'Em "Novo projeto" há modelos prontos de casa, sobrado e apartamento. Você também pode importar a planta em DXF. No mesmo menu ficam a impressão das pranchas, o Excel, o DXF, o memorial em Word e a proposta comercial.',
                alvos: ['#btnMenuArquivo', '.mobile-top-header button[onclick="abrirDrawerMobile()"]'] },
            { titulo: 'Siga as abas na ordem', texto: 'Planta (cômodos), Instalações (pontos de luz e tomadas), 3D, Quadro (circuitos, disjuntores e cabos), Materiais (lista e orçamento) e Guia NBR. Os cálculos da NBR 5410 se atualizam sozinhos a cada mudança.',
                alvos: ['button.tab-btn[data-tab="planta"]', '.mobile-bottom-nav'] },
            { titulo: 'Confira as pendências', texto: 'Este botão mostra o que precisa de atenção antes de imprimir: circuitos fora da norma, padrão de entrada, salvamento e cópia de segurança. Cada item tem um atalho para a correção.',
                alvos: ['#btnPendenciasProjeto', '#btnPendenciasProjetoMobile'] },
            { titulo: 'Seu trabalho fica salvo', texto: 'O projeto é salvo sozinho neste navegador. "Salvar" cria um ponto de restauração. De tempo em tempo, baixe uma cópia .proeletrica na aba Arquivos.',
                alvos: ['button[onclick^="salvarPontoRapido"]', '.mobile-top-header button[onclick="abrirModalSalvarMobile()"]'] },
            { titulo: 'Coloque a sua marca', texto: 'Cadastre o logotipo, a empresa e o responsável técnico em "Dados do escritório". Eles saem nas pranchas, no memorial e na proposta. Sem nome e registro do responsável, as pranchas saem como estudo preliminar.',
                alvos: [], acao: { rotulo: 'Preencher dados do escritório', chamada: 'abrirDadosEscritorio' } }
        ];

        let _passoTour = -1;

        function lerPreferencia(chave) { try { return localStorage.getItem(chave); } catch (e) { return null; } }
        function gravarPreferencia(chave, valor) { try { localStorage.setItem(chave, valor); } catch (e) { /* sem localStorage */ } }

        function elementoVisivel(sel) {
            let el = null;
            try { el = document.querySelector(sel); } catch (e) { return null; }
            if (!el) return null;
            const r = el.getBoundingClientRect();
            const estilo = window.getComputedStyle(el);
            return (r.width > 0 && r.height > 0 && estilo.visibility !== 'hidden' && estilo.display !== 'none') ? el : null;
        }

        function iniciarTour() {
            fecharNovidades();
            _passoTour = 0;
            const camada = document.getElementById('camadaTour');
            if (camada) camada.classList.remove('hidden');
            mostrarPassoTour();
        }

        function encerrarTour() {
            _passoTour = -1;
            const camada = document.getElementById('camadaTour');
            if (camada) camada.classList.add('hidden');
            gravarPreferencia(CHAVE_TOUR_VISTO, '1');
            gravarPreferencia(CHAVE_VERSAO_VISTA, Produto.VERSAO_APP);   // quem viu o tour não precisa das novidades desta versão
        }

        function avancarTour(delta) {
            const proximo = _passoTour + delta;
            if (proximo < 0) return;
            if (proximo >= PASSOS_TOUR.length) { encerrarTour(); return; }
            _passoTour = proximo;
            mostrarPassoTour();
        }

        function executarAcaoTour() {
            const passo = PASSOS_TOUR[_passoTour];
            encerrarTour();
            if (passo && passo.acao && typeof window[passo.acao.chamada] === 'function') window[passo.acao.chamada]();
        }

        function mostrarPassoTour() {
            const passo = PASSOS_TOUR[_passoTour];
            const destaque = document.getElementById('destaqueTour');
            const cartao = document.getElementById('cartaoTour');
            if (!passo || !destaque || !cartao) return;
            const alvo = passo.alvos.map(elementoVisivel).find(Boolean) || null;
            const ultimo = _passoTour === PASSOS_TOUR.length - 1;
            cartao.innerHTML = `
                <div class="flex items-start justify-between gap-3">
                    <h4 class="text-sm font-black text-white">${escHtml(passo.titulo)}</h4>
                    <span class="text-[10px] font-mono text-slate-500 shrink-0">${_passoTour + 1}/${PASSOS_TOUR.length}</span>
                </div>
                <p class="text-xs text-slate-300 leading-relaxed mt-1.5">${escHtml(passo.texto)}</p>
                ${passo.acao ? `<button type="button" onclick="executarAcaoTour()" class="mt-2 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold">${escHtml(passo.acao.rotulo)}</button>` : ''}
                <div class="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-slate-800">
                    <button type="button" onclick="encerrarTour()" class="text-[11px] text-slate-400 hover:text-white underline">Pular o tour</button>
                    <div class="flex gap-1.5">
                        ${_passoTour > 0 ? '<button type="button" onclick="avancarTour(-1)" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700">Voltar</button>' : ''}
                        <button type="button" id="btnProximoTour" onclick="avancarTour(1)" class="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold">${ultimo ? 'Concluir' : 'Próximo'}</button>
                    </div>
                </div>`;
            posicionarTour(alvo);
            const btn = document.getElementById('btnProximoTour');
            if (btn) btn.focus({ preventScroll: true });
        }

        /** Destaca o alvo (recorte claro na tela escura) e põe o cartão abaixo ou acima dele. */
        function posicionarTour(alvo) {
            const destaque = document.getElementById('destaqueTour');
            const cartao = document.getElementById('cartaoTour');
            const larguraTela = window.innerWidth, alturaTela = window.innerHeight;
            const larguraCartao = Math.min(360, larguraTela - 24);
            cartao.style.width = larguraCartao + 'px';
            if (!alvo) {
                destaque.style.cssText = 'left: 50%; top: 50%; width: 0; height: 0; border-width: 0;';   // só escurece a tela
                cartao.style.left = Math.round((larguraTela - larguraCartao) / 2) + 'px';
                cartao.style.top = Math.max(12, Math.round(alturaTela / 2 - cartao.offsetHeight / 2)) + 'px';
                return;
            }
            const r = alvo.getBoundingClientRect();
            const margem = 6;
            destaque.style.cssText = `left: ${r.left - margem}px; top: ${r.top - margem}px; width: ${r.width + 2 * margem}px; height: ${r.height + 2 * margem}px;`;
            const altura = cartao.offsetHeight || 180;
            const cabeAbaixo = r.bottom + margem + 12 + altura < alturaTela;
            const topo = cabeAbaixo ? r.bottom + margem + 12 : Math.max(12, r.top - margem - 12 - altura);
            const esquerda = Math.min(Math.max(12, r.left + r.width / 2 - larguraCartao / 2), larguraTela - larguraCartao - 12);
            cartao.style.left = Math.round(esquerda) + 'px';
            cartao.style.top = Math.round(topo) + 'px';
        }

        window.addEventListener('resize', () => {
            if (_passoTour < 0) return;
            const passo = PASSOS_TOUR[_passoTour];
            posicionarTour(passo.alvos.map(elementoVisivel).find(Boolean) || null);
        });

        document.addEventListener('keydown', e => {
            if (_passoTour < 0) return;
            if (e.key === 'Escape') { encerrarTour(); e.preventDefault(); }
            else if (e.key === 'ArrowRight') { avancarTour(1); e.preventDefault(); }
            else if (e.key === 'ArrowLeft') { avancarTour(-1); e.preventDefault(); }
        });

        // ---------------------------------------------------------------------
        // Novidades da versão
        // ---------------------------------------------------------------------
        function htmlNovidades(lista) {
            return lista.map(n => `
                <section class="space-y-1.5">
                    <h4 class="text-white font-bold text-xs">Versão <span class="font-mono text-amber-300">${escHtml(n.versao)}</span> <span class="text-slate-500 font-normal">de ${escHtml(n.data.split('-').reverse().join('/'))}</span></h4>
                    <ul class="list-disc pl-4 text-[11px] text-slate-300 space-y-0.5">${n.itens.map(i => `<li>${escHtml(i)}</li>`).join('')}</ul>
                </section>`).join('');
        }

        /** Abre a janela; `todas` = registro completo (pelo "Sobre"), senão só o que mudou desde a última versão vista. */
        function abrirNovidades(todas) {
            const corpo = document.getElementById('corpoNovidades');
            const modal = document.getElementById('modalNovidades');
            if (!corpo || !modal) return;
            const vista = lerPreferencia(CHAVE_VERSAO_VISTA);
            const lista = todas ? Produto.NOVIDADES : Produto.novidadesDesde(vista);
            corpo.innerHTML = htmlNovidades(lista.length ? lista : Produto.NOVIDADES.slice(0, 1));
            modal.classList.remove('hidden');
        }

        function fecharNovidades() {
            const modal = document.getElementById('modalNovidades');
            if (modal && !modal.classList.contains('hidden')) modal.classList.add('hidden');
            gravarPreferencia(CHAVE_VERSAO_VISTA, Produto.VERSAO_APP);
        }

        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            const modal = document.getElementById('modalNovidades');
            if (modal && !modal.classList.contains('hidden')) { fecharNovidades(); e.preventDefault(); }
        });

        /**
         * Na abertura (termos já aceitos): primeira vez → tour; atualização → novidades.
         * Na primeira abertura de todas, o tour começa logo depois do aceite dos termos.
         */
        function verificarPrimeirosPassos() {
            if (typeof Termos !== 'undefined' && !Termos.aceiteValido(lerAceiteTermos())) return;
            if (!lerPreferencia(CHAVE_TOUR_VISTO)) { setTimeout(iniciarTour, 400); return; }
            const vista = lerPreferencia(CHAVE_VERSAO_VISTA);
            if (!vista) { gravarPreferencia(CHAVE_VERSAO_VISTA, Produto.VERSAO_APP); return; }
            if (Produto.compararVersoes(Produto.VERSAO_APP, vista) > 0 && Produto.novidadesDesde(vista).length) abrirNovidades(false);
        }
        document.addEventListener('proeletrica:pronto', verificarPrimeirosPassos);
        document.addEventListener('proeletrica:termos-aceitos', () => { if (!lerPreferencia(CHAVE_TOUR_VISTO)) setTimeout(iniciarTour, 300); });
