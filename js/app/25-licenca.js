/* PRO-ELÉTRICA CAD — 25-licenca.js
   Licença do app: ativação com a chave assinada (conferida sem internet, js/licenca.js), plano
   gratuito com marca d'água nas saídas (pranchas, proposta, memorial e DXF) e a janela "Licença".
   Enquanto o fornecedor não configurar a chave pública, o licenciamento fica desligado.
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */

        const CHAVE_LICENCA_ARMAZENADA = 'proeletrica_licenca';
        let _estadoLicenca = { configurado: Licenca.chavePublicaConfigurada(), valida: false, licenca: null, motivo: null, conferida: false };
        let _conferenciaLicenca = null;

        function lerChaveLicencaArmazenada() {
            try { return localStorage.getItem(CHAVE_LICENCA_ARMAZENADA) || ''; } catch (e) { return ''; }
        }

        /** Confere a licença guardada (na abertura e depois de ativar). */
        function conferirLicencaArmazenada() {
            const chave = lerChaveLicencaArmazenada();
            _conferenciaLicenca = (chave && _estadoLicenca.configurado ? Licenca.verificar(chave) : Promise.resolve({ valida: false, motivo: null, licenca: null }))
                .then(r => {
                    _estadoLicenca = Object.assign({}, _estadoLicenca, { valida: !!r.valida, licenca: r.licenca || null, motivo: chave ? r.motivo : null, conferida: true });
                    document.dispatchEvent(new CustomEvent('proeletrica:licenca', { detail: estadoLicenca() }));
                    return estadoLicenca();
                });
            return _conferenciaLicenca;
        }
        conferirLicencaArmazenada();

        function estadoLicenca() {
            return Object.assign({}, _estadoLicenca, { plano: !_estadoLicenca.configurado ? 'sem-licenciamento' : (_estadoLicenca.valida ? _estadoLicenca.licenca.plano : 'gratuito') });
        }

        const TEXTO_VERSAO_GRATUITA = 'Gerado com a versão gratuita do PRO-ELÉTRICA CAD';
        const TEXTO_COPIA_NAO_AUTORIZADA = 'Cópia não autorizada do PRO-ELÉTRICA CAD';

        function appInstalado() {
            try { return !!((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true); } catch (e) { return false; }
        }

        /** Endereço em que o app roda é autorizado? (Produto.ORIGENS_AUTORIZADAS vazio = sem verificação) */
        function conferirOrigem() {
            return Licenca.origemAutorizada({ hostname: location.hostname, protocolo: location.protocol, instalado: appInstalado() }, Produto.ORIGENS_AUTORIZADAS);
        }

        /**
         * Conferência feita a cada saída (pranchas, proposta, memorial e DXF): lê a chave guardada e confere
         * a assinatura na hora (js/licenca.js, síncrono), sem depender do resultado da abertura. Devolve a
         * marca d'água e o rodapé "Licenciado para" daquela saída.
         */
        function conferirLicencaParaSaida() {
            const origem = conferirOrigem();
            const configurado = Licenca.chavePublicaConfigurada();
            const r = configurado ? Licenca.verificarSincrono(lerChaveLicencaArmazenada()) : { valida: false };
            const licenca = configurado && r.valida ? r.licenca : null;
            const gratuita = configurado && !licenca;
            const marcas = [];
            if (!origem.autorizada) marcas.push(TEXTO_COPIA_NAO_AUTORIZADA);
            if (gratuita) marcas.push(TEXTO_VERSAO_GRATUITA);
            return {
                configurado, gratuita, licenca, origemAutorizada: origem.autorizada, marcas,
                rodape: licenca ? `Licenciado para: ${licenca.titular} — licença nº ${licenca.id}` : '',
                marcaDagua: !origem.autorizada ? 'CÓPIA NÃO AUTORIZADA' : (gratuita ? 'VERSÃO GRATUITA' : '')
            };
        }

        /** Plano gratuito (sem licença válida neste momento). */
        function versaoGratuita() {
            return conferirLicencaParaSaida().gratuita;
        }

        /** Marca d'água das pranchas e da proposta, a partir da conferência daquela saída (vazia com licença ativa). */
        function marcaVersaoGratuitaHtml(conferencia) {
            const c = conferencia || conferirLicencaParaSaida();
            if (!c.marcaDagua) return '';
            const aviso = c.marcas.join(' • ') + (c.gratuita ? ' — ative a licença para remover esta marca.' : '.');
            return `<div class="marca-versao-gratuita" aria-hidden="true">${escHtml(c.marcaDagua)}</div><p class="aviso-versao-gratuita">${escHtml(aviso)}</p>`;
        }

        // aviso fixo (sem bloquear o uso) quando o app roda fora dos endereços autorizados
        document.addEventListener('proeletrica:pronto', () => {
            const origem = conferirOrigem();
            if (origem.autorizada) return;
            const barra = document.createElement('div');
            barra.id = 'avisoOrigemNaoAutorizada';
            barra.className = 'no-print fixed bottom-0 inset-x-0 z-[60] bg-red-700 text-white text-[11px] font-bold text-center px-3 py-1.5';
            barra.textContent = `${TEXTO_COPIA_NAO_AUTORIZADA}: este endereço (${location.hostname}) não é um endereço autorizado. Os documentos gerados levam essa marca.`;
            document.body.appendChild(barra);
        });

        async function ativarLicenca(texto) {
            const r = await Licenca.verificar(texto);
            if (!r.valida) {
                mostrarNotificacaoToast(r.motivo || 'Chave de licença inválida.', 'erro');
                return r;
            }
            try { localStorage.setItem(CHAVE_LICENCA_ARMAZENADA, String(texto).replace(/\s+/g, '')); } catch (e) { /* sem localStorage: vale só nesta sessão */ }
            await conferirLicencaArmazenada();
            renderizarLicenca();
            mostrarNotificacaoToast(`Licença ${r.licenca.nomePlano} ativada para ${r.licenca.titular}.`, 'sucesso');
            return r;
        }

        function removerLicenca() {
            try { localStorage.removeItem(CHAVE_LICENCA_ARMAZENADA); } catch (e) { /* sem localStorage */ }
            return conferirLicencaArmazenada().then(() => { renderizarLicenca(); mostrarNotificacaoToast('Licença removida deste navegador.', 'info'); });
        }

        function abrirLicenca() {
            renderizarLicenca();
            const modal = document.getElementById('modalLicenca');
            if (modal) modal.classList.remove('hidden');
        }

        function fecharLicenca() {
            const modal = document.getElementById('modalLicenca');
            if (modal) modal.classList.add('hidden');
        }

        /** Resumo de uma linha (Sobre e menu). */
        function textoSituacaoLicenca() {
            const e = estadoLicenca();
            if (!conferirOrigem().autorizada) return `${TEXTO_COPIA_NAO_AUTORIZADA} (endereço ${location.hostname}).`;
            if (e.plano === 'sem-licenciamento') return 'Licenciamento não configurado nesta cópia.';
            if (!e.valida) return 'Versão gratuita (saídas com marca d\'água).';
            const l = e.licenca;
            return `${l.nomePlano} — ${l.titular}${l.validade ? `, válida até ${l.validade.split('-').reverse().join('/')}` : ', sem vencimento'}.`;
        }

        function renderizarLicenca() {
            const corpo = document.getElementById('corpoLicenca');
            if (!corpo) return;
            const e = estadoLicenca();
            const compra = Produto.LINK_COMPRA;
            const l = e.licenca;
            corpo.innerHTML = `
                <section class="rounded-xl border ${e.valida ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-amber-500/40 bg-amber-500/10'} p-3 text-[11px] text-slate-200 space-y-1">
                    ${e.plano === 'sem-licenciamento'
                        ? '<p>O licenciamento ainda não foi configurado nesta cópia do app: tudo funciona sem chave.</p>'
                        : (e.valida
                            ? `<p class="text-emerald-300 font-bold"><i class="fa-solid fa-circle-check"></i> Licença ${escHtml(l.nomePlano)} ativa</p>
                               <p>Titular: <strong>${escHtml(l.titular)}</strong>${l.documento ? ` — ${escHtml(l.documento)}` : ''}</p>
                               <p>${l.validade ? `Válida até ${escHtml(l.validade.split('-').reverse().join('/'))}` : 'Sem vencimento'}${l.id ? ` • nº ${escHtml(l.id)}` : ''}</p>`
                            : `<p class="text-amber-300 font-bold"><i class="fa-solid fa-triangle-exclamation"></i> Versão gratuita</p>
                               <p>Todas as funções estão liberadas; as pranchas, a proposta, o memorial e o DXF saem com a marca "versão gratuita".</p>
                               ${e.motivo ? `<p class="text-red-300">${escHtml(e.motivo)}</p>` : ''}`)}
                </section>
                ${e.plano === 'sem-licenciamento' ? '' : `
                <section class="space-y-2">
                    <label class="flex flex-col gap-1"><span class="text-[10px] text-slate-400">Chave de licença (recebida por e-mail na compra)</span>
                        <textarea id="txtChaveLicenca" rows="3" placeholder="PROEL1...." class="bg-slate-950 border border-slate-700 text-white rounded-lg px-2.5 py-2 text-[11px] font-mono break-all"></textarea></label>
                    <div class="flex flex-wrap gap-2">
                        <button type="button" onclick="ativarLicenca(document.getElementById('txtChaveLicenca').value)" class="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"><i class="fa-solid fa-key"></i> Ativar licença</button>
                        ${e.valida ? '<button type="button" onclick="removerLicenca()" class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700">Remover deste navegador</button>' : ''}
                        ${compra ? `<a href="${escHtml(compra)}" target="_blank" rel="noopener" class="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold"><i class="fa-solid fa-cart-shopping"></i> Comprar licença</a>` : ''}
                    </div>
                    <p class="text-[10px] text-slate-500">A chave é conferida neste aparelho, sem internet, e fica salva só neste navegador.</p>
                </section>`}`;
        }

        document.addEventListener('keydown', ev => {
            if (ev.key !== 'Escape') return;
            const modal = document.getElementById('modalLicenca');
            if (modal && !modal.classList.contains('hidden')) { fecharLicenca(); ev.preventDefault(); }
        });
