/* PRO-ELÉTRICA CAD — 19-termos-responsavel.js
   Termos de uso e privacidade (aceite na primeira abertura e a cada nova versão, js/termos.js)
   e responsável técnico das pranchas: nome, registro profissional (CREA/CFT/CRT) e ART/TRT,
   guardados no projeto e lembrados para os próximos projetos.
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */

        const CHAVE_PERFIL_RESPONSAVEL = 'proeletrica_perfil_responsavel';

        // ---------------------------------------------------------------------
        // Responsável técnico
        // ---------------------------------------------------------------------
        function obterPerfilResponsavel() {
            try { return JSON.parse(ArmazenamentoProjetos.getItem(CHAVE_PERFIL_RESPONSAVEL) || '{}') || {}; } catch (e) { return {}; }
        }

        /** Responsável do projeto aberto (ou o último usado, para projetos que ainda não têm). */
        function obterResponsavelProjeto() {
            const doProjeto = (state.projetoAtual && state.projetoAtual.responsavel) || null;
            if (doProjeto && (doProjeto.nome || doProjeto.registro)) return doProjeto;
            const perfil = obterPerfilResponsavel();
            return { nome: perfil.nome || '', registro: perfil.registro || '', documento: '' };
        }

        /** Campo do responsável alterado no modal de impressão ('nome' | 'registro' | 'documento'). */
        function alterarResponsavelProjeto(campo, valor) {
            if (!['nome', 'registro', 'documento'].includes(campo) || !state.projetoAtual) return;
            const v = textoSeguro(String(valor || '').trim()).slice(0, 120);
            state.projetoAtual.responsavel = Object.assign({}, obterResponsavelProjeto(), { [campo]: v });
            // nome e registro valem para os próximos projetos; a ART/TRT é de cada obra
            if (campo !== 'documento') {
                const perfil = Object.assign(obterPerfilResponsavel(), { [campo]: v });
                ArmazenamentoProjetos.setItem(CHAVE_PERFIL_RESPONSAVEL, JSON.stringify(perfil)).catch(() => {});
            }
            if (typeof salvarProjetoSilencioso === 'function') salvarProjetoSilencioso();
            atualizarAvisoResponsavelPdf();
        }

        /** Preenche o modal de impressão com o projeto aberto (nome da obra e responsável). */
        function preencherCamposResponsavelPdf() {
            const r = obterResponsavelProjeto();
            const campos = { txtPdfResponsavelNome: r.nome, txtPdfResponsavelRegistro: r.registro, txtPdfResponsavelDocumento: r.documento };
            Object.entries(campos).forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.value = v || ''; });
            const obra = document.getElementById('txtPdfNomeObra');
            if (obra && state.projetoAtual && state.projetoAtual.nome && (!obra.dataset.editado)) obra.value = state.projetoAtual.nome;
            atualizarAvisoResponsavelPdf();
        }

        function atualizarAvisoResponsavelPdf() {
            const lbl = document.getElementById('lblAvisoResponsavelPdf');
            if (!lbl) return;
            const r = obterResponsavelProjeto();
            const ok = Termos.responsavelCompleto(r);
            lbl.className = `text-[11px] ${ok ? 'text-emerald-300' : 'text-amber-300'}`;
            lbl.innerHTML = ok
                ? `<i class="fa-solid fa-circle-check"></i> As pranchas saem assinadas por ${escHtml(Termos.textoResponsavel(r))}${r.documento ? ` (${escHtml(r.documento)})` : ''}.`
                : `<i class="fa-solid fa-triangle-exclamation"></i> Sem o nome e o registro (CREA, CFT ou CRT com o número), as pranchas saem marcadas como <strong>ESTUDO PRELIMINAR</strong>.`;
        }

        // ---------------------------------------------------------------------
        // Termos de uso e privacidade
        // ---------------------------------------------------------------------
        function lerAceiteTermos() {
            try { return JSON.parse(localStorage.getItem(Termos.CHAVE_ACEITE) || 'null'); } catch (e) { return null; }
        }

        function renderizarTermos() {
            const corpo = document.getElementById('corpoTermosUso');
            if (!corpo) return;
            corpo.innerHTML = Termos.SECOES.map(s => `
                <section class="space-y-1.5">
                    <h4 class="text-white font-bold text-xs">${escHtml(s.titulo)}</h4>
                    ${s.paragrafos.map(p => `<p class="text-slate-300 text-[11px] leading-relaxed">${escHtml(p)}</p>`).join('')}
                </section>`).join('');
            const versao = document.getElementById('lblVersaoTermos');
            if (versao) versao.textContent = `Versão dos termos: ${Termos.VERSAO_TERMOS.split('-').reverse().join('/')}`;
        }

        /** Abre os termos; `exigirAceite` = primeira abertura ou termos novos (sem botão de fechar). */
        function abrirTermosUso(exigirAceite) {
            renderizarTermos();
            const modal = document.getElementById('modalTermosUso');
            if (!modal) return;
            const blocoAceite = document.getElementById('blocoAceiteTermos');
            const fechar = document.getElementById('btnFecharTermos');
            const chk = document.getElementById('chkAceiteTermos');
            if (blocoAceite) blocoAceite.classList.toggle('hidden', !exigirAceite);
            if (fechar) fechar.classList.toggle('hidden', !!exigirAceite);
            if (chk) chk.checked = false;
            atualizarBotaoAceiteTermos();
            modal.dataset.exigirAceite = exigirAceite ? '1' : '';
            modal.classList.remove('hidden');
        }

        function fecharTermosUso() {
            const modal = document.getElementById('modalTermosUso');
            if (!modal || modal.dataset.exigirAceite) return;     // primeira abertura: só fecha aceitando
            modal.classList.add('hidden');
        }

        function atualizarBotaoAceiteTermos() {
            const chk = document.getElementById('chkAceiteTermos');
            const btn = document.getElementById('btnAceitarTermos');
            if (btn) btn.disabled = !(chk && chk.checked);
        }

        function aceitarTermosUso() {
            const chk = document.getElementById('chkAceiteTermos');
            if (!chk || !chk.checked) return;
            try { localStorage.setItem(Termos.CHAVE_ACEITE, JSON.stringify({ versao: Termos.VERSAO_TERMOS, data: new Date().toISOString() })); } catch (e) { /* sem localStorage: pede de novo na próxima abertura */ }
            const modal = document.getElementById('modalTermosUso');
            if (modal) { modal.dataset.exigirAceite = ''; modal.classList.add('hidden'); }
            mostrarNotificacaoToast('Termos aceitos. Bom projeto!', 'sucesso');
            document.dispatchEvent(new CustomEvent('proeletrica:termos-aceitos'));   // primeira abertura: começa o tour (23-primeiros-passos.js)
        }

        /** Na abertura do app: pede o aceite se nunca houve ou se os termos mudaram. */
        function verificarAceiteTermos() {
            if (!Termos.aceiteValido(lerAceiteTermos())) abrirTermosUso(true);
        }
        document.addEventListener('proeletrica:pronto', verificarAceiteTermos);

        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            const modal = document.getElementById('modalTermosUso');
            if (modal && !modal.classList.contains('hidden') && !modal.dataset.exigirAceite) { fecharTermosUso(); e.preventDefault(); }
        });
