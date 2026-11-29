/* =============================================================================
   Ambiente dos testes de ponta a ponta (npm run test:e2e)
   -----------------------------------------------------------------------------
   Abre o index.html no Chromium (Playwright) servindo os arquivos do repositório
   (ou do pacote, com E2E_RAIZ=dist) por page.route — sem servidor externo. O endpoint /api/projetos (servidor
   local opcional) é simulado com uma pasta vazia e qualquer host externo (CDNs)
   é bloqueado, para o teste não depender de rede.

   Playwright: usa o pacote instalado no projeto ou, se não houver, o global
   (npm root -g). O navegador é o Chromium que acompanha essa instalação
   (no CI: npx playwright install --with-deps chromium).
   ============================================================================= */
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const RAIZ = path.resolve(__dirname, '..', '..');
// pasta servida ao navegador: o repositório ou, com E2E_RAIZ=dist, o pacote de distribuição (npm run build:dist)
const RAIZ_APP = path.resolve(RAIZ, process.env.E2E_RAIZ || '.');
const ORIGEM = 'http://pro-eletrica.teste';
const TIPOS = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json'
};

function carregarPlaywright() {
    try { return require('playwright'); } catch (e) { /* tenta a instalação global */ }
    const global = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return require(path.join(global, 'playwright'));
}

/**
 * Abre o app e devolve { navegador, pagina, erros }. `extra`: opções do contexto (ex.: deviceScaleFactor);
 * `preparo.localStorageInicial`: chaves gravadas no localStorage antes do primeiro carregamento;
 * `preparo.transformarJs(texto)`: altera o texto dos scripts servidos (ex.: chave pública de licença de teste);
 * `preparo.rotas`: [[padrão, tratador]] de outros hosts simulados (ex.: o servidor de ativação), com prioridade
 * sobre o bloqueio dos hosts externos.
 * `erros` acumula exceções da página, console.error e requisições locais que falharam
 * (as externas, bloqueadas de propósito, não contam).
 */
async function abrirApp(extra, preparo) {
    const { chromium } = carregarPlaywright();
    const opcoes = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
    const navegador = await chromium.launch(opcoes);
    const contexto = await navegador.newContext(Object.assign({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' }, extra || {}));
    // rastro do Playwright (E2E_RASTRO=1, ligado no CI): gravado em trechos, salvo só quando um teste falha
    const rastro = process.env.E2E_RASTRO === '1';
    if (rastro) await contexto.tracing.start({ screenshots: true, snapshots: true });
    // termos já aceitos na versão atual (o modal de aceite cobriria a tela), salvo se o teste pedir o contrário
    if (!(preparo && preparo.semAceiteTermos)) {
        const { VERSAO_TERMOS, CHAVE_ACEITE } = require(path.join(RAIZ, 'js', 'termos.js'));
        await contexto.addInitScript(([chave, versao]) => {
            try { if (!localStorage.getItem(chave)) localStorage.setItem(chave, JSON.stringify({ versao, data: '2026-01-01T00:00:00Z' })); } catch (e) { /* sem localStorage */ }
        }, [CHAVE_ACEITE, VERSAO_TERMOS]);
    }
    // tour de primeiros passos já visto e novidades desta versão já lidas (cobririam a tela), salvo se o teste pedir
    if (!(preparo && preparo.comTour)) {
        const { VERSAO_APP } = require(path.join(RAIZ, 'js', 'produto.js'));
        await contexto.addInitScript(versao => {
            try {
                if (!localStorage.getItem('proeletrica_tour_visto')) localStorage.setItem('proeletrica_tour_visto', '1');
                if (!localStorage.getItem('proeletrica_versao_vista')) localStorage.setItem('proeletrica_versao_vista', versao);
            } catch (e) { /* sem localStorage */ }
        }, VERSAO_APP);
    }
    // dados no localStorage antes do app abrir (ex.: projetos no formato antigo, para testar a migração)
    if (preparo && preparo.localStorageInicial) {
        await contexto.addInitScript(dados => {
            if (sessionStorage.getItem('__lsInicial')) return;
            sessionStorage.setItem('__lsInicial', '1');
            Object.entries(dados).forEach(([k, v]) => localStorage.setItem(k, v));
        }, preparo.localStorageInicial);
    }
    // relógio controlado pelo teste (Playwright clock): instalado antes do app abrir
    if (preparo && preparo.relogio) await contexto.clock.install(preparo.relogio);
    const pagina = await contexto.newPage();
    const erros = [];
    const externo = url => !String(url || '').startsWith(ORIGEM);

    pagina.on('pageerror', e => erros.push(`exceção: ${e.message} ${(e.stack || '').split('\n').slice(1, 3).join(' ').trim()}`));
    pagina.on('console', m => {
        if (m.type() !== 'error') return;
        const loc = m.location() || {};
        if (/Failed to load resource/.test(m.text()) && externo(loc.url)) return;   // CDN bloqueada
        erros.push(`console: ${m.text()}${loc.url ? ` (${loc.url}:${loc.lineNumber})` : ''}`);
    });
    pagina.on('requestfailed', r => { if (!externo(r.url())) erros.push(`requisição: ${r.url()} ${r.failure() ? r.failure().errorText : ''}`); });

    await pagina.route('**/*', rota => {
        const url = new URL(rota.request().url());
        if (url.origin !== ORIGEM) return rota.abort('blockedbyclient');
        if (url.pathname.startsWith('/api/projetos')) {
            return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sucesso: true, projetos: [], pasta: 'projetos' }) });
        }
        if (url.pathname.startsWith('/api/')) {
            return rota.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ sucesso: false }) });
        }
        const arquivo = path.join(RAIZ_APP, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
        if (!arquivo.startsWith(RAIZ_APP + path.sep) || !fs.existsSync(arquivo) || fs.statSync(arquivo).isDirectory()) {
            return rota.fulfill({ status: 404, body: '' });
        }
        let corpo = fs.readFileSync(arquivo);
        // preparo.transformarJs(texto): altera os scripts servidos (ex.: chave pública de licença de teste)
        if (preparo && preparo.transformarJs && arquivo.endsWith('.js')) corpo = preparo.transformarJs(corpo.toString('utf8'));
        return rota.fulfill({ status: 200, contentType: TIPOS[path.extname(arquivo).toLowerCase()] || 'application/octet-stream', body: corpo });
    });
    // registradas depois, valem antes da rota geral (que bloqueia os hosts externos)
    for (const [padrao, tratador] of (preparo && preparo.rotas) || []) await pagina.route(padrao, tratador);

    await pagina.goto(`${ORIGEM}/index.html`, { waitUntil: 'load' });
    // `state` é declarado com let no escopo global dos scripts (não vira propriedade de window)
    // o app abre o armazenamento (IndexedDB) e restaura a sessão de forma assíncrona: espera o sinal
    await pagina.waitForFunction("typeof confirmarIniciarNovoProjeto === 'function' && typeof state === 'object' && window.appPronto === true", null, { timeout: 15000 });
    return { navegador, contexto, pagina, erros, rastro };
}

// Quando um teste falha: captura de tela (e rastro, com E2E_RASTRO=1) em testes/e2e/falhas/,
// pasta que o CI publica como artefato do job.
const PASTA_FALHAS = path.join(RAIZ, 'testes', 'e2e', 'falhas');
const nomeArquivo = nome => String(nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 90) || 'teste';

async function salvarCaptura(app, nome) {
    try {
        fs.mkdirSync(PASTA_FALHAS, { recursive: true });
        await app.pagina.screenshot({ path: path.join(PASTA_FALHAS, nomeArquivo(nome) + '.png') });
    } catch (e) { /* a captura não pode esconder a falha original */ }
}

/**
 * Teste de nível superior com captura na falha. `fn(t)` recebe o contexto do node:test;
 * subtestes devem usar `subteste` (a falha de um subteste não chega ao teste pai como exceção).
 */
function criarTeste(test, obterApp) {
    let falhou = false;
    const teste = (nome, fn) => test(nome, async (t) => {
        const app = obterApp();
        falhou = false;
        if (app.rastro) await app.contexto.tracing.startChunk({ title: nome });
        let erro = null;
        try { await fn(t); } catch (e) { erro = e; falhou = true; await salvarCaptura(app, nome); }
        if (app.rastro) {
            try {
                if (falhou) { fs.mkdirSync(PASTA_FALHAS, { recursive: true }); await app.contexto.tracing.stopChunk({ path: path.join(PASTA_FALHAS, nomeArquivo(nome) + '.zip') }); }
                else await app.contexto.tracing.stopChunk();
            } catch (e) { /* idem */ }
        }
        if (erro) throw erro;
    });
    const subteste = (t, nome, fn) => t.test(nome, async (st) => {
        try { await fn(st); } catch (e) { falhou = true; await salvarCaptura(obterApp(), `${t.name} - ${nome}`); throw e; }
    });
    return { teste, subteste };
}

module.exports = { abrirApp, criarTeste, RAIZ, RAIZ_APP, PASTA_FALHAS };
