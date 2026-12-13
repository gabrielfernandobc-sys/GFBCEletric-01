/* =============================================================================
   PRO-ELÉTRICA CAD — BIBLIOTECAS CARREGADAS SOB DEMANDA
   -----------------------------------------------------------------------------
   As bibliotecas pesadas só são baixadas e interpretadas quando usadas:
     - three.js r128 + OrbitControls (≈ 615 KB): ao abrir a maquete 3D ou
       imprimir as pranchas (a prancha 03 leva a imagem da maquete);
     - SheetJS (≈ 900 KB): ao exportar a planilha do Excel.
   Antes elas eram carregadas no <head> em toda abertura do app, atrasando a
   primeira tela até para quem nunca abre a maquete nem exporta planilhas.

   Cada arquivo tem fontes em ordem de preferência: a cópia em libs/ (distribuída
   com o app) e, só se ela faltar, a CDN oficial. O service worker (sw.js) guarda
   as cópias locais, então tudo funciona sem internet depois da primeira visita.

   Uso no navegador:  Bibliotecas.carregar('three').then(() => ...)
   Uso no Node.js:    const { criarCarregador, BIBLIOTECAS } = require('./js/bibliotecas.js');
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.Bibliotecas = modulo.criarCarregador(raiz);
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /**
     * Bibliotecas e seus arquivos, na ordem em que precisam ser executados.
     * `integridade`: hash SRI (sha384) de cada CDN — o navegador recusa o arquivo se a CDN entregar
     * outra coisa (CDN invadida ou trocada). É o hash da cópia em libs/, idêntica à publicada no npm
     * (three@0.128.0 e xlsx 0.20.2); um teste confere que os hashes batem com as cópias locais.
     * `pronto(g)`: a biblioteca já está disponível no escopo global `g`.
     * `opcional`: sem ele a biblioteca ainda funciona (OrbitControls só gira a câmera com o mouse).
     */
    const BIBLIOTECAS = Object.freeze({
        three: Object.freeze({
            descricao: 'Motor da maquete 3D (three.js r128)',
            arquivos: Object.freeze([
                Object.freeze({
                    fontes: Object.freeze(['libs/three.min.js', 'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js']),
                    integridade: Object.freeze({ 'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js': 'sha384-CI3ELBVUz9XQO+97x6nwMDPosPR5XvsxW2ua7N1Xeygeh1IxtgqtCkGfQY9WWdHu' }),
                    pronto: g => typeof g.THREE !== 'undefined'
                }),
                Object.freeze({
                    fontes: Object.freeze(['libs/OrbitControls.js', 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js']),
                    integridade: Object.freeze({ 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js': 'sha384-wagZhIFgY4hD+7awjQjR4e2E294y6J2HSnd8eTNc15ZubTeQeVRZwhQJ+W6hnBsf' }),
                    pronto: g => !!(g.THREE && g.THREE.OrbitControls),
                    opcional: true
                })
            ])
        }),
        xlsx: Object.freeze({
            descricao: 'Exportação para o Excel (SheetJS 0.20.2)',
            arquivos: Object.freeze([
                Object.freeze({
                    fontes: Object.freeze(['libs/xlsx.full.min.js', 'https://cdn.sheetjs.com/xlsx-0.20.2/package/dist/xlsx.full.min.js']),
                    integridade: Object.freeze({ 'https://cdn.sheetjs.com/xlsx-0.20.2/package/dist/xlsx.full.min.js': 'sha384-gx12pQMMYnabkTgbCHqqrT65RwDnXI/f/dU2H9JUmT0KUeiMF5bf+yroQBmX0Nuk' }),
                    pronto: g => typeof g.XLSX !== 'undefined'
                })
            ])
        })
    });

    /** Arquivos locais (do próprio app) de todas as bibliotecas — o service worker deve guardá-los. */
    function fontesLocais() {
        const locais = [];
        Object.values(BIBLIOTECAS).forEach(lib => lib.arquivos.forEach(a => a.fontes.forEach(f => { if (!/^https?:/i.test(f)) locais.push(f); })));
        return locais;
    }

    /**
     * Carregador ligado a um escopo global (`window` no navegador; um objeto falso nos testes).
     * opcoes: { documento, tempoLimiteMs (por fonte, padrão 30 s), bibliotecas (para testes) }.
     */
    function criarCarregador(g, opcoes) {
        const op = opcoes || {};
        const doc = op.documento || g.document;
        const tempoLimite = op.tempoLimiteMs || 30000;
        const libs = op.bibliotecas || BIBLIOTECAS;
        const promessas = {};

        function injetar(src, integridade) {
            return new Promise((resolve, reject) => {
                const s = doc.createElement('script');
                // CDN: só executa se o arquivo for exatamente o esperado (SRI); sem hash, CDN não é usada
                if (/^https?:/i.test(src)) {
                    if (!integridade) { reject(new Error(`Sem hash de integridade para ${src}`)); return; }
                    s.integrity = integridade;
                    s.crossOrigin = 'anonymous';
                }
                let relogio = null;
                const terminar = (erro) => {
                    if (relogio) clearTimeout(relogio);
                    s.onload = s.onerror = null;
                    if (!erro) { resolve(); return; }
                    if (s.parentNode) s.parentNode.removeChild(s);
                    reject(erro);
                };
                s.onload = () => terminar(null);
                s.onerror = () => terminar(new Error(`Não foi possível carregar ${src}`));
                relogio = setTimeout(() => terminar(new Error(`Tempo esgotado ao carregar ${src}`)), tempoLimite);
                s.async = false;
                s.src = src;
                (doc.head || doc.documentElement).appendChild(s);
            });
        }

        async function carregarArquivo(arq) {
            if (arq.pronto(g)) return;
            let ultimoErro = null;
            for (const src of arq.fontes) {
                try {
                    await injetar(src, arq.integridade && arq.integridade[src]);
                    if (arq.pronto(g)) return;
                    ultimoErro = new Error(`${src} carregou, mas a biblioteca não ficou disponível`);
                } catch (e) { ultimoErro = e; }
            }
            if (!arq.opcional) throw ultimoErro || new Error('Biblioteca sem fontes');
        }

        /** Disponível agora (todos os arquivos obrigatórios executados). */
        function disponivel(nome) {
            const lib = libs[nome];
            return !!lib && lib.arquivos.every(a => a.opcional || a.pronto(g));
        }

        /**
         * Carrega a biblioteca uma única vez (chamadas simultâneas recebem a mesma promessa).
         * Se falhar (sem internet para a CDN, por exemplo), a próxima chamada tenta de novo.
         */
        function carregar(nome) {
            const lib = libs[nome];
            if (!lib) return Promise.reject(new Error(`Biblioteca desconhecida: ${nome}`));
            if (promessas[nome]) return promessas[nome];
            if (disponivel(nome) && lib.arquivos.every(a => a.pronto(g))) return Promise.resolve(true);
            promessas[nome] = (async () => {
                for (const arq of lib.arquivos) await carregarArquivo(arq);
                return true;
            })().then(ok => { delete promessas[nome]; return ok; }, erro => { delete promessas[nome]; throw erro; });
            return promessas[nome];
        }

        /** { three: 'carregada' | 'carregando' | 'não carregada', ... } — para o "Sobre" e os testes. */
        function estado() {
            const r = {};
            Object.keys(libs).forEach(n => { r[n] = promessas[n] ? 'carregando' : (disponivel(n) ? 'carregada' : 'não carregada'); });
            return r;
        }

        return Object.freeze({ carregar, disponivel, estado, BIBLIOTECAS: libs });
    }

    return Object.freeze({ BIBLIOTECAS, criarCarregador, fontesLocais });
});
