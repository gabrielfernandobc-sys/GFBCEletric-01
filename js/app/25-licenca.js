/* PRO-ELÉTRICA CAD — 25-licenca.js
   Licença do app: ativação com a chave assinada (conferida sem internet, js/licenca.js), plano
   gratuito com marca d'água nas saídas (pranchas, proposta, memorial e DXF) e a janela "Licença".
   Enquanto o fornecedor não configurar a chave pública, o licenciamento fica desligado.
   Ativação online (opcional, servidor_ativacao/): com Produto.SERVIDOR_ATIVACAO e a chave pública da
   ativação configurados, cada computador ativa uma vez com internet (limite de computadores por
   licença) e recebe um comprovante assinado que vale 30 dias sem internet; passada a metade do
   prazo, o app renova sozinho quando houver conexão. Sem comprovante válido, as saídas levam a marca
   "licença não ativada".
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */

        const CHAVE_LICENCA_ARMAZENADA = 'proeletrica_licenca';
        const CHAVE_DISPOSITIVO = 'proeletrica_dispositivo';
        const CHAVE_ATIVACAO = 'proeletrica_ativacao';
        const TEMPO_LIMITE_ATIVACAO_MS = 10000;
        // sessões longas: confere a renovação a cada poucas horas com o app aberto (só fala com o servidor se precisar)
        const INTERVALO_RENOVACAO_ATIVACAO_MS = 3 * 3600000;
        // maior data já vista neste computador (relógio que volta no tempo: aviso, sem travar)
        const CHAVE_MAIOR_DATA = 'proeletrica_maior_data';
        let _estadoLicenca = { configurado: Licenca.chavePublicaConfigurada(), valida: false, licenca: null, motivo: null, conferida: false };
        let _conferenciaLicenca = null;
        // última resposta do servidor de ativação (lista de computadores da licença) e pedido em andamento
        let _computadoresLicenca = null;
        let _ativacaoEmAndamento = false;
        let _dispositivoMemoria = null;
        let _ativacaoMemoria;
        const dataBr = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');

        function lerChaveLicencaArmazenada() {
            try { return localStorage.getItem(CHAVE_LICENCA_ARMAZENADA) || ''; } catch (e) { return ''; }
        }

        /** A licença exige a ativação online deste computador? (servidor e chave pública da ativação configurados) */
        function ativacaoExigida() {
            return Licenca.chavePublicaConfigurada() && Licenca.ativacaoConfigurada() && !!Produto.servidorAtivacao();
        }

        function nomePadraoComputador() {
            const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
            const so = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad'
                : /CrOS/.test(ua) ? 'Chromebook' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Computador';
            const nav = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
                : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'navegador';
            return `${so} — ${nav}`;
        }

        /** Identificador aleatório deste computador (deste navegador), criado na primeira vez e guardado no localStorage. */
        function dispositivoAtual() {
            try {
                const d = JSON.parse(localStorage.getItem(CHAVE_DISPOSITIVO) || 'null');
                if (d && /^[A-Za-z0-9_-]{8,64}$/.test(d.id)) return { id: d.id, nome: String(d.nome || nomePadraoComputador()).slice(0, 60) };
            } catch (e) { /* sem localStorage ou valor estragado: cria outro */ }
            if (_dispositivoMemoria) return _dispositivoMemoria;
            const bytes = new Uint8Array(16);
            if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
            else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
            _dispositivoMemoria = { id: Licenca.bytesParaB64url(bytes), nome: nomePadraoComputador() };
            try { localStorage.setItem(CHAVE_DISPOSITIVO, JSON.stringify(_dispositivoMemoria)); } catch (e) { /* vale só nesta sessão */ }
            return _dispositivoMemoria;
        }

        /** Nome que aparece na lista de computadores da licença (o servidor recebe na próxima ativação ou renovação). */
        function renomearComputador(nome) {
            const d = Object.assign(dispositivoAtual(), { nome: String(nome || '').replace(/[<>"]/g, '').trim().slice(0, 60) || nomePadraoComputador() });
            _dispositivoMemoria = d;
            try { localStorage.setItem(CHAVE_DISPOSITIVO, JSON.stringify(d)); } catch (e) { /* idem */ }
            return d;
        }

        /** Registro da ativação deste computador: { token } ou { desativado: true, motivo }. */
        function lerAtivacao() {
            try {
                const v = localStorage.getItem(CHAVE_ATIVACAO);
                if (v !== null) return JSON.parse(v) || null;
            } catch (e) { /* sem localStorage: usa a cópia da sessão */ }
            return _ativacaoMemoria || null;
        }

        function gravarAtivacao(registro) {
            _ativacaoMemoria = registro || null;
            try {
                if (registro) localStorage.setItem(CHAVE_ATIVACAO, JSON.stringify(registro));
                else localStorage.removeItem(CHAVE_ATIVACAO);
            } catch (e) { /* vale só nesta sessão */ }
        }

        // Cache das conferências (cada uma custa ~22 ms em JavaScript puro): o resultado vale enquanto a
        // chave, o comprovante, o computador e o dia não mudarem — trocar qualquer um deles confere de novo.
        const _cacheConferencia = { licenca: null, ativacao: null, verificacoes: 0, acertos: 0 };
        function hojeIso() { return new Date().toISOString().slice(0, 10); }
        function verificarLicencaComCache(chave) {
            const k = `${chave}|${hojeIso()}`;
            if (_cacheConferencia.licenca && _cacheConferencia.licenca.k === k) { _cacheConferencia.acertos++; return _cacheConferencia.licenca.r; }
            _cacheConferencia.verificacoes++;
            const r = Licenca.verificarSincrono(chave);
            _cacheConferencia.licenca = { k, r };
            return r;
        }
        function verificarAtivacaoComCache(token, licencaId, dispositivoId) {
            const k = `${token}|${licencaId}|${dispositivoId}|${hojeIso()}`;
            if (_cacheConferencia.ativacao && _cacheConferencia.ativacao.k === k) { _cacheConferencia.acertos++; return _cacheConferencia.ativacao.r; }
            _cacheConferencia.verificacoes++;
            const r = Licenca.verificarAtivacaoSincrona(token, { licencaId, dispositivoId });
            _cacheConferencia.ativacao = { k, r };
            return r;
        }
        /** Quantas conferências foram feitas de fato e quantas vieram do cache (diagnóstico e testes). */
        function estatisticasConferenciaLicenca() {
            return { verificacoes: _cacheConferencia.verificacoes, acertos: _cacheConferencia.acertos };
        }

        /** Confere o comprovante de ativação deste computador para a licença (síncrono, sem internet). */
        function conferirAtivacaoDeste(licenca) {
            if (!ativacaoExigida()) return { exigida: false, valida: true };
            if (!licenca) return { exigida: true, valida: false, motivo: null };
            const reg = lerAtivacao() || {};
            const r = verificarAtivacaoComCache(reg.token, licenca.id, dispositivoAtual().id);
            const saida = Object.assign({ exigida: true, desativado: !!reg.desativado }, r);
            if (!r.valida && reg.desativado && reg.motivo) saida.motivo = reg.motivo;
            return saida;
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
            const ativacao = _estadoLicenca.valida ? conferirAtivacaoDeste(_estadoLicenca.licenca) : { exigida: ativacaoExigida(), valida: false };
            const plano = !_estadoLicenca.configurado ? 'sem-licenciamento' : (_estadoLicenca.valida ? _estadoLicenca.licenca.plano : 'gratuito');
            return Object.assign({}, _estadoLicenca, { plano, ativacao, ativo: _estadoLicenca.valida && ativacao.valida });
        }

        const TEXTO_VERSAO_GRATUITA = 'Gerado com a versão gratuita do PRO-ELÉTRICA CAD';
        const TEXTO_COPIA_NAO_AUTORIZADA = 'Cópia não autorizada do PRO-ELÉTRICA CAD';
        const TEXTO_NAO_ATIVADO = 'Gerado em computador sem ativação da licença do PRO-ELÉTRICA CAD';

        /** Rótulo curto (DXF, memorial) de cada marca das saídas. */
        function rotuloMarcaLicenca(marca) {
            if (marca === TEXTO_VERSAO_GRATUITA) return 'VERSÃO GRATUITA';
            if (marca === TEXTO_NAO_ATIVADO) return 'LICENÇA NÃO ATIVADA';
            return 'CÓPIA NÃO AUTORIZADA';
        }

        function appInstalado() {
            try { return !!((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true); } catch (e) { return false; }
        }

        /** Endereço em que o app roda é autorizado? (Produto.ORIGENS_AUTORIZADAS vazio = sem verificação) */
        function conferirOrigem() {
            return Licenca.origemAutorizada({ hostname: location.hostname, protocolo: location.protocol, instalado: appInstalado() }, Produto.ORIGENS_AUTORIZADAS);
        }

        /**
         * Conferência feita a cada saída (pranchas, proposta, memorial e DXF): lê a chave guardada e confere
         * a assinatura na hora (js/licenca.js, síncrono), sem depender do resultado da abertura; com a
         * ativação online ligada, confere também o comprovante deste computador. Devolve a marca d'água e
         * o rodapé "Licenciado para" daquela saída.
         */
        function conferirLicencaParaSaida() {
            const origem = conferirOrigem();
            const configurado = Licenca.chavePublicaConfigurada();
            const r = configurado ? verificarLicencaComCache(lerChaveLicencaArmazenada()) : { valida: false };
            let licenca = configurado && r.valida ? r.licenca : null;
            let naoAtivado = false;
            if (licenca && !conferirAtivacaoDeste(licenca).valida) { licenca = null; naoAtivado = true; }
            const gratuita = configurado && !licenca;
            const marcas = [];
            if (!origem.autorizada) marcas.push(TEXTO_COPIA_NAO_AUTORIZADA);
            if (naoAtivado) marcas.push(TEXTO_NAO_ATIVADO);
            else if (gratuita) marcas.push(TEXTO_VERSAO_GRATUITA);
            return {
                configurado, gratuita, naoAtivado, licenca, origemAutorizada: origem.autorizada, marcas,
                rodape: licenca ? `Licenciado para: ${licenca.titular} — licença nº ${licenca.id}` : '',
                marcaDagua: !origem.autorizada ? 'CÓPIA NÃO AUTORIZADA' : (naoAtivado ? 'LICENÇA NÃO ATIVADA' : (gratuita ? 'VERSÃO GRATUITA' : ''))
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
            const fim = c.naoAtivado ? ' — ative este computador na janela Licença (precisa de internet uma vez) para remover esta marca.'
                : (c.gratuita ? ' — ative a licença para remover esta marca.' : '.');
            return `<div class="marca-versao-gratuita" aria-hidden="true">${escHtml(c.marcaDagua)}</div><p class="aviso-versao-gratuita">${escHtml(c.marcas.join(' • ') + fim)}</p>`;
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

        // ---------------------------------------------------------------- ativação online
        /** POST ao servidor de ativação: { ok, status, corpo }. status 0 = sem conexão (ou tempo esgotado). */
        async function pedirServidorAtivacao(rota, corpo) {
            const base = Produto.servidorAtivacao();
            const controle = typeof AbortController === 'function' ? new AbortController() : null;
            const tempo = setTimeout(() => { if (controle) controle.abort(); }, TEMPO_LIMITE_ATIVACAO_MS);
            try {
                // text/plain: pedido "simples", sem a pré-verificação de CORS (o servidor lê o JSON assim mesmo)
                const resp = await fetch(`${base}${rota}`, {
                    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(corpo),
                    cache: 'no-store', credentials: 'omit', signal: controle ? controle.signal : undefined
                });
                const json = await resp.json().catch(() => ({}));
                return { ok: resp.ok, status: resp.status, corpo: json || {} };
            } catch (e) {
                return { ok: false, status: 0, corpo: { erro: 'sem_conexao', mensagem: 'Sem conexão com o servidor de ativação: confira a internet e tente de novo.' } };
            } finally {
                clearTimeout(tempo);
            }
        }

        function guardarComputadores(corpo) {
            if (corpo && Array.isArray(corpo.dispositivos)) {
                _computadoresLicenca = { limite: corpo.limite, usados: corpo.usados, trocasRestantes: corpo.trocasRestantes, dispositivos: corpo.dispositivos, erro: corpo.erro || null, mensagem: corpo.erro ? corpo.mensagem : null };
            }
        }

        /**
         * Ativa (ou renova) este computador na licença guardada.
         * opcoes: { renovacao (pedido automático: não volta a ocupar a vaga de um computador desativado),
         *           substituir (ref do computador que dá a vaga), silenciosa (sem mensagens) }.
         */
        async function ativarComputador(opcoes) {
            const op = opcoes || {};
            const chave = lerChaveLicencaArmazenada();
            if (!ativacaoExigida() || !chave) return { ok: false, status: 0, corpo: {} };
            if (_ativacaoEmAndamento) return { ok: false, status: 0, corpo: { erro: 'em_andamento' } };
            _ativacaoEmAndamento = true;
            renderizarLicencaSeAberta();
            const disp = dispositivoAtual();
            let r;
            try {
                r = await pedirServidorAtivacao('/v1/ativar', Object.assign({ chave, dispositivo: { id: disp.id, nome: disp.nome } },
                    op.renovacao ? { renovacao: true } : {}, op.substituir ? { substituir: String(op.substituir) } : {}));
            } finally {
                _ativacaoEmAndamento = false;
            }
            guardarComputadores(r.corpo);
            if (r.ok && r.corpo.token) {
                gravarAtivacao({ token: r.corpo.token });
                if (_computadoresLicenca) _computadoresLicenca.erro = _computadoresLicenca.mensagem = null;
                if (!op.silenciosa) mostrarNotificacaoToast(`Computador ativado (${r.corpo.usados} de ${r.corpo.limite}). Funciona sem internet até ${String(r.corpo.expira).split('-').reverse().join('/')} e renova sozinho.`, 'sucesso');
            } else if ((r.status === 404 && r.corpo.erro === 'nao_ativado') || (r.status === 403 && r.corpo.erro === 'revogada')) {
                // desativado pela lista de computadores (ou pelo suporte), ou licença bloqueada: o comprovante sai
                gravarAtivacao({ desativado: true, motivo: r.corpo.mensagem });
                if (op.silenciosa) mostrarNotificacaoToast(r.corpo.mensagem, 'aviso');
            }
            if (!r.ok && !op.silenciosa && r.corpo.mensagem) mostrarNotificacaoToast(r.corpo.mensagem, r.status === 409 ? 'aviso' : 'erro');
            document.dispatchEvent(new CustomEvent('proeletrica:licenca', { detail: estadoLicenca() }));
            renderizarLicencaSeAberta();
            return r;
        }

        /** Dá a vaga de outro computador da licença para este (conta como troca). */
        function usarVagaDoComputador(ref) {
            return ativarComputador({ substituir: ref });
        }

        /** Desativa outro computador da lista (conta como troca). */
        async function desativarOutroComputador(ref) {
            const chave = lerChaveLicencaArmazenada();
            if (!ativacaoExigida() || !chave) return null;
            const r = await pedirServidorAtivacao('/v1/desativar', { chave, ref: String(ref), dispositivo: { id: dispositivoAtual().id } });
            guardarComputadores(r.corpo);
            mostrarNotificacaoToast(r.ok ? 'Computador desativado: a vaga está livre.' : (r.corpo.mensagem || 'Não foi possível desativar.'), r.ok ? 'sucesso' : 'erro');
            renderizarLicencaSeAberta();
            return r;
        }

        /** Lista os computadores ativados da licença (janela Licença). */
        async function carregarComputadores() {
            const chave = lerChaveLicencaArmazenada();
            if (!ativacaoExigida() || !chave) return null;
            const r = await pedirServidorAtivacao('/v1/situacao', { chave, dispositivo: { id: dispositivoAtual().id } });
            guardarComputadores(r.corpo);
            if (!r.ok) mostrarNotificacaoToast(r.corpo.mensagem || 'Não foi possível consultar o servidor de ativação.', 'erro');
            renderizarLicencaSeAberta();
            return r;
        }

        /**
         * Na abertura (e quando a conexão volta): ativa o computador cuja chave foi digitada sem internet
         * ou renova o comprovante passada a metade do prazo. Sem conexão, não faz nada (o comprovante vale).
         */
        async function sincronizarAtivacao() {
            if (!ativacaoExigida()) return null;
            if (_conferenciaLicenca) await _conferenciaLicenca;
            if (!_estadoLicenca.valida || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null;
            const reg = lerAtivacao();
            if (reg && reg.desativado) return null;
            if (!reg || !reg.token) return ativarComputador({ silenciosa: true });
            const a = conferirAtivacaoDeste(_estadoLicenca.licenca);
            if (a.valida && !a.renovar) return null;
            return ativarComputador({ silenciosa: true, renovacao: true });
        }
        document.addEventListener('proeletrica:pronto', () => {
            sincronizarAtivacao();
            setInterval(() => { sincronizarAtivacao(); }, INTERVALO_RENOVACAO_ATIVACAO_MS);
        });
        window.addEventListener('online', () => { sincronizarAtivacao(); });
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizarAtivacao(); });

        // ---------------------------------------------------------------- relógio atrasado
        /**
         * Guarda a maior data já vista e compara com a de hoje: relógio que voltou mais de 1 dia no tempo
         * gera aviso (no topo, na janela Licença e nas pendências), sem travar nada.
         */
        function conferirRelogio() {
            const hoje = hojeIso();
            let maior = null;
            try { maior = localStorage.getItem(CHAVE_MAIOR_DATA); } catch (e) { maior = null; }
            if (!/^\d{4}-\d{2}-\d{2}$/.test(maior || '')) maior = null;
            const atrasado = !!maior && Licenca.somarDias(hoje, 1) < maior;
            if (!maior || hoje > maior) { try { localStorage.setItem(CHAVE_MAIOR_DATA, hoje); } catch (e) { /* sem localStorage */ } }
            return { atrasado, hoje, maior: maior && maior > hoje ? maior : hoje };
        }
        function textoRelogioAtrasado(r) {
            return `O relógio deste computador parece atrasado: hoje ele marca ${r.hoje.split('-').reverse().join('/')}, mas o app já foi usado aqui em ${r.maior.split('-').reverse().join('/')}. Acerte a data e a hora do sistema (as datas dos documentos e da licença dependem dela).`;
        }
        document.addEventListener('proeletrica:pronto', () => {
            const r = conferirRelogio();
            if (!r.atrasado || document.getElementById('avisoRelogioAtrasado')) return;
            const barra = document.createElement('div');
            barra.id = 'avisoRelogioAtrasado';
            barra.setAttribute('role', 'status');
            barra.className = 'no-print fixed top-14 left-1/2 -translate-x-1/2 z-[65] bg-amber-950/95 border border-amber-500 text-amber-100 text-[11px] rounded-2xl shadow-2xl px-4 py-2 flex items-center gap-3 max-w-[92vw]';
            barra.innerHTML = `<i class="fa-solid fa-clock text-amber-400"></i><span>${escHtml(textoRelogioAtrasado(r))}</span><button type="button" class="text-amber-300 hover:text-white" aria-label="Fechar"><i class="fa-solid fa-xmark"></i></button>`;
            barra.querySelector('button').onclick = () => barra.remove();
            document.body.appendChild(barra);
        });

        async function ativarLicenca(texto) {
            const r = await Licenca.verificar(texto);
            if (!r.valida) {
                mostrarNotificacaoToast(r.motivo || 'Chave de licença inválida.', 'erro');
                return r;
            }
            const limpa = String(texto).replace(/\s+/g, '');
            if (lerChaveLicencaArmazenada() !== limpa) { gravarAtivacao(null); _computadoresLicenca = null; }
            try { localStorage.setItem(CHAVE_LICENCA_ARMAZENADA, limpa); } catch (e) { /* sem localStorage: vale só nesta sessão */ }
            await conferirLicencaArmazenada();
            const texto1 = `Licença ${r.licenca.nomePlano} ativada para ${r.licenca.titular}`;
            if (ativacaoExigida() && !conferirAtivacaoDeste(r.licenca).valida) {
                const a = await ativarComputador({ silenciosa: true });
                renderizarLicenca();
                if (a.ok) mostrarNotificacaoToast(`${texto1} neste computador (${a.corpo.usados} de ${a.corpo.limite}).`, 'sucesso');
                else mostrarNotificacaoToast(`Chave aceita, mas este computador ainda não foi ativado: ${a.corpo.mensagem || 'tente de novo.'}`, 'aviso');
                return Object.assign({}, r, { ativacao: a });
            }
            renderizarLicenca();
            mostrarNotificacaoToast(`${texto1}.`, 'sucesso');
            return r;
        }

        /** Tira a licença deste navegador; com a ativação online, libera antes a vaga deste computador. */
        async function removerLicenca() {
            const chave = lerChaveLicencaArmazenada();
            let aviso = 'Licença removida deste navegador.';
            const reg = lerAtivacao();
            if (chave && ativacaoExigida() && reg && reg.token) {
                const r = await pedirServidorAtivacao('/v1/desativar', { chave, dispositivo: { id: dispositivoAtual().id } });
                if (r.ok || r.status === 404) aviso = 'Licença removida e vaga deste computador liberada.';
                else if (r.status === 0) aviso = 'Licença removida deste navegador. Sem internet, a vaga deste computador continua ocupada: libere-a pela lista de computadores em outro computador (ou ela se libera sozinha depois de 37 dias sem uso).';
                else aviso = `Licença removida deste navegador. ${r.corpo.mensagem || ''}`.trim();
            }
            try { localStorage.removeItem(CHAVE_LICENCA_ARMAZENADA); } catch (e) { /* sem localStorage */ }
            gravarAtivacao(null);
            _computadoresLicenca = null;
            await conferirLicencaArmazenada();
            renderizarLicenca();
            mostrarNotificacaoToast(aviso, 'info');
        }

        function abrirLicenca() {
            renderizarLicenca();
            const modal = document.getElementById('modalLicenca');
            if (modal) modal.classList.remove('hidden');
            const e = estadoLicenca();
            if (e.valida && e.ativacao.exigida && !_computadoresLicenca && !_ativacaoEmAndamento) carregarComputadores();
        }

        function fecharLicenca() {
            const modal = document.getElementById('modalLicenca');
            if (modal) modal.classList.add('hidden');
        }

        function renderizarLicencaSeAberta() {
            const modal = document.getElementById('modalLicenca');
            if (modal && !modal.classList.contains('hidden')) renderizarLicenca();
        }

        /** Resumo de uma linha (Sobre e menu). */
        function textoSituacaoLicenca() {
            const e = estadoLicenca();
            if (!conferirOrigem().autorizada) return `${TEXTO_COPIA_NAO_AUTORIZADA} (endereço ${location.hostname}).`;
            if (e.plano === 'sem-licenciamento') return 'Licenciamento não configurado nesta cópia.';
            if (!e.valida) return 'Versão gratuita (saídas com marca d\'água).';
            const l = e.licenca;
            if (!e.ativacao.valida) return `${l.nomePlano} — ${l.titular}: este computador não está ativado (saídas com marca d'água).`;
            const computador = e.ativacao.exigida && e.ativacao.ativacao ? ` Computador ativado (funciona sem internet até ${dataBr(e.ativacao.ativacao.expira)}).` : '';
            return `${l.nomePlano} — ${l.titular}${l.validade ? `, válida até ${l.validade.split('-').reverse().join('/')}` : ', sem vencimento'}.${computador}`;
        }

        function htmlAtivacao(e) {
            const a = e.ativacao;
            const disp = dispositivoAtual();
            const c = _computadoresLicenca;
            const botao = 'px-2.5 py-1.5 rounded-lg text-[10px] font-bold';
            const lista = c ? `
                <p class="text-slate-300">Computadores desta licença: <strong>${escHtml(String(c.usados))} de ${escHtml(String(c.limite))}</strong>
                    • trocas disponíveis em 30 dias: ${escHtml(String(c.trocasRestantes))}</p>
                ${c.mensagem ? `<p class="text-amber-300">${escHtml(c.mensagem)}</p>` : ''}
                <ul class="space-y-1">${c.dispositivos.map(d => `
                    <li class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/60 border border-slate-800 px-2.5 py-1.5">
                        <span><strong>${escHtml(d.nome)}</strong>${d.este ? ' <span class="text-emerald-300">(este computador)</span>' : ''}
                            <span class="block text-[10px] text-slate-500">ativado em ${escHtml(dataBr(d.ativadoEm))} • vale até ${escHtml(dataBr(d.expira))}</span></span>
                        ${d.este ? '' : (a.valida
                            ? `<button type="button" onclick="desativarOutroComputador(${argJsEmAtributo(d.ref)})" class="${botao} bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700">Desativar</button>`
                            : `<button type="button" onclick="usarVagaDoComputador(${argJsEmAtributo(d.ref)})" class="${botao} bg-amber-500 hover:bg-amber-400 text-slate-950">Usar a vaga deste</button>`)}
                    </li>`).join('')}</ul>`
                : `<button type="button" onclick="carregarComputadores()" class="${botao} bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"><i class="fa-solid fa-desktop"></i> Ver os computadores da licença</button>`;
            return `
                <section id="secaoAtivacaoComputador" class="rounded-xl border ${a.valida ? 'border-slate-700 bg-slate-950/40' : 'border-amber-500/40 bg-amber-500/10'} p-3 text-[11px] text-slate-200 space-y-2">
                    <label class="flex flex-col gap-1"><span class="text-[10px] text-slate-400">Nome deste computador (aparece na lista da licença)</span>
                        <input id="txtNomeComputador" type="text" maxlength="60" value="${escHtml(disp.nome)}" onchange="renomearComputador(this.value)" class="bg-slate-950 border border-slate-700 text-white rounded-lg px-2.5 py-1.5 text-[11px]"></label>
                    ${a.valida
                        ? `<p class="text-emerald-300 font-bold"><i class="fa-solid fa-desktop"></i> Este computador está ativado</p>
                           <p>Funciona sem internet até ${escHtml(dataBr(a.ativacao.expira))}; o app renova sozinho quando houver conexão.${a.motivo ? ` <span class="text-amber-300">${escHtml(a.motivo)}</span>` : ''}</p>`
                        : `<p class="text-amber-300 font-bold"><i class="fa-solid fa-triangle-exclamation"></i> Este computador não está ativado</p>
                           <p>${escHtml(a.motivo || 'A ativação precisa de internet uma vez.')} Enquanto isso, as saídas levam a marca "licença não ativada".</p>
                           <button type="button" onclick="ativarComputador()" ${_ativacaoEmAndamento ? 'disabled' : ''} class="${botao} bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"><i class="fa-solid fa-plug"></i> ${_ativacaoEmAndamento ? 'Ativando...' : 'Ativar este computador'}</button>`}
                    ${lista}
                </section>`;
        }

        function renderizarLicenca() {
            const corpo = document.getElementById('corpoLicenca');
            if (!corpo) return;
            const e = estadoLicenca();
            const compra = Produto.LINK_COMPRA;
            const l = e.licenca;
            const exigida = ativacaoExigida();
            corpo.innerHTML = `
                ${conferirRelogio().atrasado ? `<p id="avisoRelogioLicenca" class="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-200"><i class="fa-solid fa-clock"></i> ${escHtml(textoRelogioAtrasado(conferirRelogio()))}</p>` : ''}
                <section class="rounded-xl border ${e.valida ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-amber-500/40 bg-amber-500/10'} p-3 text-[11px] text-slate-200 space-y-1">
                    ${e.plano === 'sem-licenciamento'
                        ? '<p>O licenciamento ainda não foi configurado nesta cópia do app: tudo funciona sem chave.</p>'
                        : (e.valida
                            ? `<p class="text-emerald-300 font-bold"><i class="fa-solid fa-circle-check"></i> Licença ${escHtml(l.nomePlano)} ativa</p>
                               <p>Titular: <strong>${escHtml(l.titular)}</strong>${l.documento ? ` — ${escHtml(l.documento)}` : ''}</p>
                               <p>${l.validade ? `Válida até ${escHtml(l.validade.split('-').reverse().join('/'))}` : 'Sem vencimento'}${l.id ? ` • nº ${escHtml(l.id)}` : ''}${exigida ? ` • até ${escHtml(String(l.computadores))} computador${l.computadores > 1 ? 'es' : ''}` : ''}</p>`
                            : `<p class="text-amber-300 font-bold"><i class="fa-solid fa-triangle-exclamation"></i> Versão gratuita</p>
                               <p>Todas as funções estão liberadas; as pranchas, a proposta, o memorial e o DXF saem com a marca "versão gratuita".</p>
                               ${e.motivo ? `<p class="text-red-300">${escHtml(e.motivo)}</p>` : ''}`)}
                </section>
                ${e.valida && exigida ? htmlAtivacao(e) : ''}
                ${e.plano === 'sem-licenciamento' ? '' : `
                <section class="space-y-2">
                    <label class="flex flex-col gap-1"><span class="text-[10px] text-slate-400">Chave de licença (recebida por e-mail na compra)</span>
                        <textarea id="txtChaveLicenca" rows="3" placeholder="PROEL1...." class="bg-slate-950 border border-slate-700 text-white rounded-lg px-2.5 py-2 text-[11px] font-mono break-all"></textarea></label>
                    <div class="flex flex-wrap gap-2">
                        <button type="button" onclick="ativarLicenca(document.getElementById('txtChaveLicenca').value)" class="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"><i class="fa-solid fa-key"></i> Ativar licença</button>
                        ${e.valida ? `<button type="button" onclick="removerLicenca()" class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700">${exigida ? 'Desativar este computador e remover a licença' : 'Remover deste navegador'}</button>` : ''}
                        ${compra ? `<a href="${escHtml(compra)}" target="_blank" rel="noopener" class="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold"><i class="fa-solid fa-cart-shopping"></i> Comprar licença</a>` : ''}
                    </div>
                    <p class="text-[10px] text-slate-500">${exigida
                        ? 'A chave é conferida neste aparelho e fica salva só neste navegador. A ativação de cada computador precisa de internet uma vez; depois o app funciona sem internet e renova a ativação sozinho quando houver conexão. Limpar os dados do navegador apaga a ativação (use "Desativar este computador" antes, para não ocupar a vaga).'
                        : 'A chave é conferida neste aparelho, sem internet, e fica salva só neste navegador.'}</p>
                </section>`}`;
        }

        document.addEventListener('keydown', ev => {
            if (ev.key !== 'Escape') return;
            const modal = document.getElementById('modalLicenca');
            if (modal && !modal.classList.contains('hidden')) { fecharLicenca(); ev.preventDefault(); }
        });
