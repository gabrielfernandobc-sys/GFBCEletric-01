/* =============================================================================
   PRO-ELÉTRICA CAD — ARMAZENAMENTO DOS PROJETOS NO NAVEGADOR
   -----------------------------------------------------------------------------
   Antes, projetos e pontos de restauração ficavam no localStorage (limite de
   ~5 MB por site). Com o espaço cheio, a gravação falhava em silêncio: o app
   mostrava "salvo!" e o topo "Salvo às …", mas nada era gravado.

   Agora:
   - IndexedDB (espaço muito maior, proporcional ao disco), com localStorage só
     como reserva quando o IndexedDB não existe;
   - leitura síncrona por uma cópia em memória carregada na abertura do app
     (o resto do app continua chamando getItem/setItem como antes);
   - gravações em fila: cada setItem devolve uma Promise que só resolve depois
     de gravar de fato (ou rejeita com o motivo), e o estado (pendentes, falha,
     última gravação) é avisado à interface;
   - migração automática das chaves antigas do localStorage (uma vez só).

   Uso no navegador:  <script src="js/armazenamento.js"></script> → window.Armazenamento
   Uso no Node.js:    const Armazenamento = require('./js/armazenamento.js');
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.Armazenamento = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const PREFIXO = 'proeletrica_';
    // preferências de tela continuam no localStorage (são pequenas e lidas antes do app abrir)
    const PREFERENCIAS = Object.freeze(['proeletrica_tema', 'proeletrica_painel_planta', 'proeletrica_aceite_termos', 'proeletrica_consentimento_erros', 'proeletrica_registro_erros',
        'proeletrica_tour_visto', 'proeletrica_versao_vista', 'proeletrica_licenca', 'proeletrica_dispositivo', 'proeletrica_ativacao', 'proeletrica_maior_data']);
    const CHAVE_MIGRADO = 'proeletrica__migrado_localstorage';

    const ehChaveDoApp = k => typeof k === 'string' && k.startsWith(PREFIXO) && !PREFERENCIAS.includes(k) && k !== CHAVE_MIGRADO;

    /** Mensagem amigável para o erro de gravação. */
    function descreverErro(e) {
        const nome = (e && (e.name || (e.error && e.error.name))) || '';
        if (/Quota/i.test(nome) || /quota/i.test(String(e && e.message))) return 'Armazenamento do navegador cheio';
        if (/InvalidState|NotAllowed|Security/i.test(nome)) return 'O navegador bloqueou o armazenamento (modo privado ou permissão negada)';
        return (e && e.message) ? String(e.message) : 'Falha ao gravar no navegador';
    }

    // -------------------------------------------------------------------------
    // Backends: todos com a mesma interface assíncrona
    //   carregarTudo() → Map(chave → texto) | gravar(chave, texto) | remover(chave)
    // -------------------------------------------------------------------------

    /** Em memória (testes e último recurso). */
    function backendMemoria() {
        const mapa = new Map();
        return {
            nome: 'memoria',
            mapa,
            carregarTudo: async () => new Map(mapa),
            gravar: async (k, v) => { mapa.set(k, v); },
            remover: async k => { mapa.delete(k); }
        };
    }

    /** IndexedDB: banco "proeletrica", loja "chaves" (chave → texto JSON). */
    function backendIndexedDB(idb, nomeBanco, nomeLoja) {
        const banco = nomeBanco || 'proeletrica';
        const loja = nomeLoja || 'chaves';
        let conexao = null;
        const abrir = () => conexao || (conexao = new Promise((resolver, rejeitar) => {
            let req;
            try { req = idb.open(banco, 1); } catch (e) { rejeitar(e); return; }
            req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(loja)) req.result.createObjectStore(loja); };
            req.onsuccess = () => resolver(req.result);
            req.onerror = () => rejeitar(req.error);
            req.onblocked = () => rejeitar(new Error('IndexedDB bloqueado por outra aba'));
        }));
        const transacao = (modo, fazer) => abrir().then(db => new Promise((resolver, rejeitar) => {
            let tx;
            try { tx = db.transaction(loja, modo); fazer(tx.objectStore(loja)); } catch (e) { rejeitar(e); return; }
            tx.oncomplete = () => resolver();
            tx.onerror = () => rejeitar(tx.error);
            tx.onabort = () => rejeitar(tx.error || new Error('Gravação cancelada pelo navegador'));
        }));
        return {
            nome: 'indexeddb',
            carregarTudo: () => abrir().then(db => new Promise((resolver, rejeitar) => {
                const mapa = new Map();
                const tx = db.transaction(loja, 'readonly');
                const req = tx.objectStore(loja).openCursor();
                req.onsuccess = () => { const c = req.result; if (c) { mapa.set(String(c.key), c.value); c.continue(); } };
                tx.oncomplete = () => resolver(mapa);
                tx.onerror = () => rejeitar(tx.error);
            })),
            gravar: (k, v) => transacao('readwrite', st => st.put(v, k)),
            remover: k => transacao('readwrite', st => st.delete(k))
        };
    }

    /** localStorage (reserva quando não há IndexedDB). */
    function backendLocalStorage(ls) {
        return {
            nome: 'localStorage',
            carregarTudo: async () => {
                const mapa = new Map();
                for (let i = 0; i < ls.length; i++) {
                    const k = ls.key(i);
                    if (ehChaveDoApp(k)) mapa.set(k, ls.getItem(k));
                }
                return mapa;
            },
            gravar: async (k, v) => { ls.setItem(k, v); },
            remover: async k => { ls.removeItem(k); }
        };
    }

    // -------------------------------------------------------------------------
    // Armazenamento com cópia em memória e fila de gravação
    // -------------------------------------------------------------------------

    /**
     * @param {Object} op
     * @param {Object} op.backend     backend principal (IndexedDB no navegador)
     * @param {Storage} [op.legado]   localStorage: origem da migração e reserva se o principal falhar ao abrir
     */
    function criarArmazenamento(op) {
        const opcoes = op || {};
        let backend = opcoes.backend || backendMemoria();
        const legado = opcoes.legado || null;
        const cache = new Map();
        const versoes = new Map();
        const ultimas = new Map();
        const falhas = new Map();                         // chave → falha da última gravação dela
        const ouvintes = new Set();
        let cadeia = Promise.resolve();
        const estado = { pronto: false, backend: backend.nome, pendentes: 0, falha: null, ultimaGravacao: null, migradas: 0, aviso: null };
        let resolverPronto;
        const pronto = new Promise(r => { resolverPronto = r; });

        const notificar = () => {
            const copia = Object.assign({}, estado);
            ouvintes.forEach(fn => { try { fn(copia); } catch (e) { /* um ouvinte com erro não para os outros */ } });
        };

        async function migrarLegado() {
            if (!legado || backend.nome === 'localStorage' || cache.has(CHAVE_MIGRADO)) return 0;
            const chaves = [];
            for (let i = 0; i < legado.length; i++) { const k = legado.key(i); if (ehChaveDoApp(k)) chaves.push(k); }
            let n = 0;
            for (const k of chaves) {
                const v = legado.getItem(k);
                if (v === null) continue;
                await backend.gravar(k, v);       // se falhar, nada é apagado do localStorage
                cache.set(k, v);
                n++;
            }
            await backend.gravar(CHAVE_MIGRADO, String(Date.now()));
            cache.set(CHAVE_MIGRADO, String(Date.now()));
            // só depois de tudo gravado, libera o espaço do localStorage
            chaves.forEach(k => { try { legado.removeItem(k); } catch (e) { /* segue */ } });
            return n;
        }

        async function iniciar() {
            if (estado.pronto) return estado;
            try {
                const tudo = await backend.carregarTudo();
                tudo.forEach((v, k) => cache.set(k, v));
            } catch (e) {
                // IndexedDB indisponível (modo privado antigo, permissão): usa o localStorage
                if (legado) {
                    backend = backendLocalStorage(legado);
                    estado.backend = backend.nome;
                    estado.aviso = `IndexedDB indisponível (${descreverErro(e)}): usando o armazenamento limitado do navegador.`;
                    const tudo = await backend.carregarTudo();
                    tudo.forEach((v, k) => cache.set(k, v));
                } else {
                    estado.aviso = `Armazenamento indisponível (${descreverErro(e)}): os dados ficam só nesta sessão.`;
                    backend = backendMemoria();
                    estado.backend = backend.nome;
                }
            }
            try { estado.migradas = await migrarLegado(); } catch (e) { estado.aviso = `Não foi possível migrar os projetos antigos: ${descreverErro(e)}`; }
            estado.pronto = true;
            notificar();
            resolverPronto(estado);
            return estado;
        }

        function agendar(chave, operacao) {
            const versao = (versoes.get(chave) || 0) + 1;
            versoes.set(chave, versao);
            estado.pendentes++;
            notificar();
            const interna = cadeia.then(async () => {
                // uma gravação mais nova da mesma chave já está na fila: esta pode ser pulada
                if (versoes.get(chave) !== versao) return 'substituida';
                if (operacao.remover) await backend.remover(chave);
                else await backend.gravar(chave, operacao.valor);
                return 'gravada';
            });
            cadeia = interna.catch(() => {});           // a fila segue depois de uma falha
            const externa = interna
                .then(r => (r === 'substituida' ? ultimas.get(chave) : r))
                .then(r => {
                    estado.pendentes = Math.max(0, estado.pendentes - 1);
                    falhas.delete(chave);
                    estado.falha = falhas.size ? [...falhas.values()].pop() : null;
                    estado.ultimaGravacao = Date.now();
                    notificar();
                    return r === 'substituida' ? 'gravada' : r;
                }, e => {
                    estado.pendentes = Math.max(0, estado.pendentes - 1);
                    falhas.set(chave, { chave, mensagem: descreverErro(e), quando: Date.now() });
                    estado.falha = falhas.get(chave);
                    notificar();
                    throw e;
                });
            ultimas.set(chave, externa);
            externa.catch(() => {});                      // quem não tratar o erro não gera "unhandled rejection"
            return externa;
        }

        return {
            pronto,
            iniciar,
            /** Valor gravado (texto) ou null — leitura síncrona da cópia em memória. */
            getItem: chave => (cache.has(chave) ? cache.get(chave) : null),
            /** Grava (texto). A cópia em memória muda na hora; a Promise resolve quando a gravação termina. */
            setItem: (chave, valor) => { const v = String(valor); cache.set(chave, v); return agendar(chave, { valor: v }); },
            removeItem: chave => { cache.delete(chave); return agendar(chave, { remover: true }); },
            /**
             * Depois de uma gravação que falhou: volta a cópia em memória ao valor que continua gravado
             * (null = chave inexistente), sem gravar de novo, e esquece a falha dessa chave.
             */
            reverter: (chave, valorGravado) => {
                if (valorGravado === null || valorGravado === undefined) cache.delete(chave); else cache.set(chave, String(valorGravado));
                if (falhas.delete(chave)) { estado.falha = falhas.size ? [...falhas.values()].pop() : null; notificar(); }
            },
            chaves: prefixo => [...cache.keys()].filter(k => !prefixo || k.startsWith(prefixo)),
            /** Bytes aproximados ocupados pelas chaves do app (texto UTF-16). */
            tamanhoAproximado: () => [...cache.entries()].reduce((s, [k, v]) => s + (String(k).length + String(v).length) * 2, 0),
            estado: () => Object.assign({}, estado),
            aoMudarEstado: fn => { ouvintes.add(fn); return () => ouvintes.delete(fn); },
            /** Espera todas as gravações pendentes. */
            aguardarGravacoes: () => cadeia.then(() => Promise.all([...ultimas.values()].map(p => p.catch(() => null)))),
            // para os testes de ponta a ponta simularem falhas de gravação
            _trocarBackend: novo => { const antigo = backend; backend = novo; estado.backend = novo.nome; return antigo; },
            _backend: () => backend
        };
    }

    /** Armazenamento padrão do navegador: IndexedDB, com o localStorage como origem da migração e reserva. */
    function criarPadraoNavegador(janela) {
        const w = janela || (typeof self !== 'undefined' ? self : {});
        let legado = null;
        try { legado = w.localStorage || null; } catch (e) { legado = null; }
        let backend;
        try { backend = w.indexedDB ? backendIndexedDB(w.indexedDB) : (legado ? backendLocalStorage(legado) : backendMemoria()); }
        catch (e) { backend = legado ? backendLocalStorage(legado) : backendMemoria(); }
        return criarArmazenamento({ backend, legado });
    }

    /** Pede ao navegador para não apagar os dados do site sob pressão de espaço (Storage API). */
    async function pedirPersistencia(janela) {
        const nav = janela && janela.navigator;
        if (!nav || !nav.storage || !nav.storage.persist) return null;
        try {
            if (nav.storage.persisted && await nav.storage.persisted()) return true;
            return await nav.storage.persist();
        } catch (e) { return null; }
    }

    /** Uso e cota do armazenamento do site (Storage API), em bytes, ou null. */
    async function estimarUso(janela) {
        const nav = janela && janela.navigator;
        if (!nav || !nav.storage || !nav.storage.estimate) return null;
        try { const e = await nav.storage.estimate(); return { uso: e.usage || 0, cota: e.quota || 0 }; } catch (e) { return null; }
    }

    return Object.freeze({
        PREFIXO, PREFERENCIAS, CHAVE_MIGRADO,
        descreverErro, backendMemoria, backendIndexedDB, backendLocalStorage,
        criarArmazenamento, criarPadraoNavegador, pedirPersistencia, estimarUso
    });
});
