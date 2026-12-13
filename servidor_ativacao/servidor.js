/* =============================================================================
   PRO-ELÉTRICA CAD — servidor de ativação online (limite de computadores por licença)
   -----------------------------------------------------------------------------
   Node 18+ sem dependências: node servidor_ativacao/servidor.js (ou npm run servidor:ativacao).
   Rode atrás de HTTPS (proxy reverso ou plataforma de hospedagem): veja servidor_ativacao/LEIA-ME.md.

   Rotas (JSON; CORS liberado para qualquer origem, sem cookies — o app roda em qualquer endereço):
     GET  /v1/saude                       situação do servidor
     POST /v1/ativar     { chave, dispositivo: { id, nome }, renovacao?, substituir? }
     POST /v1/desativar  { chave, dispositivo: { id } } ou { chave, ref }
     POST /v1/situacao   { chave, dispositivo? }
     /v1/admin/...       só com ADMIN_TOKEN (Authorization: Bearer ...): licencas, suspeitos, backup (veja admin.js)

   Variáveis de ambiente:
     PORTA (ou PORT)                 8787
     HOST                            127.0.0.1 (use 0.0.0.0 em contêiner/plataforma)
     ARQUIVO_DADOS                   servidor_ativacao/dados/ativacoes.json
     CHAVE_PRIVADA_ATIVACAO_ARQUIVO  caminho do ativacao-chave-privada.pem
     CHAVE_PRIVADA_ATIVACAO          ou o conteúdo do PEM (\n aceito no lugar das quebras de linha)
     CHAVE_PUBLICA_LICENCA           JWK das licenças, se js/licenca.js não estiver junto
     VALIDADE_TOKEN_DIAS             30   (dias que o computador funciona sem internet)
     TROCAS_POR_30_DIAS              3    (desativações por licença em 30 dias)
     LIMITE_POR_MINUTO               30   (pedidos por IP por minuto)
     ADMIN_TOKEN                     liga as rotas de suporte (24+ caracteres aleatórios)
     TRUST_PROXY                     1 para usar o IP de X-Forwarded-For (atrás de proxy; vale o último
                                     valor, o que o proxy acrescentou — o primeiro o cliente pode forjar)
   ============================================================================= */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Licenca = require('../js/licenca.js');
const { VERSAO_APP } = require('../js/produto.js');
const { criarServico } = require('./regras.js');
const { armazenamentoEmArquivo } = require('./armazenamento.js');

const LIMITE_CORPO = 8 * 1024;
const CABECALHOS = Object.freeze({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400'
});
const ROTA_ADMIN = /^\/v1\/admin\/licencas(?:\/([A-Za-z0-9._-]{1,40})(?:\/(liberar|limite|revogar|reativar|anotacao))?)?$/;

function saida(status, corpo, extra) {
    return { status, cabecalhos: Object.assign({}, CABECALHOS, extra || {}), corpo: corpo === null ? '' : JSON.stringify(corpo) };
}

function lerJson(texto) {
    if (!texto) return { valor: {} };
    try {
        const valor = JSON.parse(texto);
        if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return { erro: true };
        return { valor };
    } catch (e) { return { erro: true }; }
}

/**
 * Aplicação sem rede: responder({ metodo, caminho, cabecalhos, corpo, ip }) → { status, cabecalhos, corpo }.
 * opcoes: { servico, adminToken, limitePorMinuto, agoraMs }
 */
function criarAplicacao(opcoes) {
    const op = opcoes || {};
    const servico = op.servico;
    const adminToken = op.adminToken || null;
    const limitePorMinuto = Number(op.limitePorMinuto) > 0 ? Number(op.limitePorMinuto) : 30;
    const agoraMs = op.agoraMs || (() => Date.now());
    const janelas = new Map();
    const resumoToken = adminToken ? crypto.createHash('sha256').update(adminToken).digest() : null;

    /** Segundos até liberar, ou 0 se o pedido pode seguir (janela deslizante de 1 minuto por IP). */
    function esperaLimite(ip) {
        const t = agoraMs();
        const inicio = t - 60000;
        const lista = (janelas.get(ip) || []).filter(x => x > inicio);
        if (lista.length >= limitePorMinuto) { janelas.set(ip, lista); return Math.max(1, Math.ceil((lista[0] + 60000 - t) / 1000)); }
        lista.push(t);
        janelas.set(ip, lista);
        if (janelas.size > 20000) for (const [k, v] of janelas) if (!v.length || v[v.length - 1] <= inicio) janelas.delete(k);
        return 0;
    }

    function adminAutorizado(cabecalhos) {
        const m = /^Bearer\s+(\S+)\s*$/i.exec(String((cabecalhos || {}).authorization || ''));
        if (!resumoToken || !m) return false;
        return crypto.timingSafeEqual(crypto.createHash('sha256').update(m[1]).digest(), resumoToken);
    }

    async function responder(pedido) {
        const metodo = String(pedido.metodo || 'GET').toUpperCase();
        let rota;
        try { rota = new URL(pedido.caminho || '/', 'http://servidor').pathname.replace(/\/+$/, '') || '/'; } catch (e) { return saida(400, { erro: 'pedido_invalido' }); }
        if (metodo === 'OPTIONS') return saida(204, null);
        const espera = esperaLimite(String(pedido.ip || 'desconhecido'));
        if (espera) return saida(429, { erro: 'muitos_pedidos', mensagem: 'Muitos pedidos seguidos: tente de novo em instantes.' }, { 'Retry-After': String(espera) });
        try {
            if (rota === '/v1/saude' || rota === '/') {
                return metodo === 'GET' ? saida(200, { ok: true, servico: 'Ativação do PRO-ELÉTRICA CAD', versao: VERSAO_APP, validadeDias: servico.validadeDias }) : saida(405, { erro: 'metodo' });
            }
            const publicas = { '/v1/ativar': servico.ativar, '/v1/desativar': servico.desativar, '/v1/situacao': servico.situacao };
            if (publicas[rota]) {
                if (metodo !== 'POST') return saida(405, { erro: 'metodo', mensagem: 'Use POST.' }, { Allow: 'POST, OPTIONS' });
                const json = lerJson(pedido.corpo);
                if (json.erro) return saida(400, { erro: 'pedido_invalido', mensagem: 'O corpo do pedido precisa ser um objeto JSON.' });
                const r = await publicas[rota](json.valor);
                return saida(r.status, r.corpo);
            }
            if (rota.startsWith('/v1/admin/')) {
                if (!adminToken) return saida(404, { erro: 'nao_encontrado' });
                if (!adminAutorizado(pedido.cabecalhos)) return saida(401, { erro: 'nao_autorizado', mensagem: 'Token de administração ausente ou errado.' }, { 'WWW-Authenticate': 'Bearer' });
                if (rota === '/v1/admin/suspeitos' && metodo === 'GET') { const r = await servico.admin.suspeitos(); return saida(r.status, r.corpo); }
                if (rota === '/v1/admin/backup' && metodo === 'GET') {
                    const r = await servico.admin.backup();
                    return saida(r.status, r.corpo, { 'Content-Disposition': `attachment; filename="ativacoes-backup-${new Date().toISOString().slice(0, 10)}.json"` });
                }
                const m = ROTA_ADMIN.exec(rota);
                if (!m) return saida(404, { erro: 'nao_encontrado' });
                const [, id, acao] = m;
                let r = null;
                if (!id && metodo === 'GET') r = await servico.admin.listar();
                else if (id && !acao && metodo === 'GET') r = await servico.admin.ver(id);
                else if (id && acao && metodo === 'POST') {
                    const json = lerJson(pedido.corpo);
                    if (json.erro) return saida(400, { erro: 'pedido_invalido', mensagem: 'O corpo do pedido precisa ser um objeto JSON.' });
                    r = await servico.admin[acao](id, json.valor);
                }
                return r ? saida(r.status, r.corpo) : saida(405, { erro: 'metodo' });
            }
            return saida(404, { erro: 'nao_encontrado' });
        } catch (e) {
            console.error('[ativacao] erro interno:', e && e.stack || e);
            return saida(500, { erro: 'interno', mensagem: 'Erro interno do servidor de ativação.' });
        }
    }

    return { responder };
}

/** Servidor HTTP (node:http) em volta da aplicação. opcoes: { trustProxy } */
function criarServidorHttp(aplicacao, opcoes) {
    const trustProxy = !!(opcoes && opcoes.trustProxy);
    const enviar = (res, r, fechar) => {
        const cab = Object.assign({}, r.cabecalhos, fechar ? { Connection: 'close' } : {});
        res.writeHead(r.status, cab);
        res.end(r.corpo);
    };
    const servidor = http.createServer((req, res) => {
        const grande = saida(413, { erro: 'pedido_grande', mensagem: 'Pedido grande demais.' });
        if (Number(req.headers['content-length'] || 0) > LIMITE_CORPO) { enviar(res, grande, true); req.resume(); return; }
        const partes = [];
        let tamanho = 0;
        let recusado = false;
        req.on('data', b => {
            if (recusado) return;
            tamanho += b.length;
            if (tamanho > LIMITE_CORPO) { recusado = true; enviar(res, grande, true); return; }
            partes.push(b);
        });
        req.on('error', () => { recusado = true; });
        req.on('end', async () => {
            if (recusado) return;
            const encaminhado = trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() : '';
            const r = await aplicacao.responder({
                metodo: req.method, caminho: req.url, cabecalhos: req.headers,
                corpo: Buffer.concat(partes).toString('utf8'), ip: encaminhado || req.socket.remoteAddress
            });
            enviar(res, r);
        });
    });
    servidor.requestTimeout = 15000;
    servidor.headersTimeout = 10000;
    servidor.keepAliveTimeout = 5000;
    return servidor;
}

/** Configuração a partir das variáveis de ambiente. */
function lerConfiguracao(env) {
    const e = env || {};
    let chavePrivada = '';
    if (e.CHAVE_PRIVADA_ATIVACAO_ARQUIVO) chavePrivada = fs.readFileSync(e.CHAVE_PRIVADA_ATIVACAO_ARQUIVO, 'utf8');
    else if (e.CHAVE_PRIVADA_ATIVACAO) chavePrivada = String(e.CHAVE_PRIVADA_ATIVACAO).replace(/\\n/g, '\n');
    let chavePublicaLicenca = null;
    if (e.CHAVE_PUBLICA_LICENCA) {
        try { chavePublicaLicenca = JSON.parse(e.CHAVE_PUBLICA_LICENCA); } catch (err) { throw new Error('CHAVE_PUBLICA_LICENCA não é um JWK (JSON) válido.'); }
    }
    if (e.ADMIN_TOKEN && String(e.ADMIN_TOKEN).length < 24) throw new Error('ADMIN_TOKEN curto demais: use 24 ou mais caracteres aleatórios (ex.: openssl rand -hex 24).');
    return {
        porta: Number(e.PORTA || e.PORT || 8787),
        host: e.HOST || '127.0.0.1',
        arquivoDados: path.resolve(e.ARQUIVO_DADOS || path.join(__dirname, 'dados', 'ativacoes.json')),
        chavePrivadaAtivacao: chavePrivada,
        chavePublicaLicenca,
        validadeDias: e.VALIDADE_TOKEN_DIAS ? Number(e.VALIDADE_TOKEN_DIAS) : undefined,
        trocasPor30Dias: e.TROCAS_POR_30_DIAS !== undefined && e.TROCAS_POR_30_DIAS !== '' ? Number(e.TROCAS_POR_30_DIAS) : undefined,
        limitePorMinuto: e.LIMITE_POR_MINUTO ? Number(e.LIMITE_POR_MINUTO) : undefined,
        adminToken: e.ADMIN_TOKEN || null,
        trustProxy: e.TRUST_PROXY === '1' || e.TRUST_PROXY === 'true'
    };
}

/** A chave privada do servidor corresponde à pública gravada no app (js/licenca.js)? */
function conferirParDeChaves(servico, chaveDoApp) {
    if (!chaveDoApp) return { ok: true, aviso: 'js/licenca.js ainda não tem a chave pública da ativação (npm run licenca -- criar-chaves-ativacao): o app não vai exigir ativação.' };
    const p = servico.chavePublicaAtivacao();
    if (p.x !== chaveDoApp.x || p.y !== chaveDoApp.y) return { ok: false, erro: 'A chave privada do servidor não corresponde à chave pública da ativação em js/licenca.js: os comprovantes seriam recusados pelo app.' };
    return { ok: true };
}

async function iniciar(env) {
    const cfg = lerConfiguracao(env);
    const armazenamento = armazenamentoEmArquivo(cfg.arquivoDados);
    const servico = criarServico(Object.assign({ armazenamento }, cfg));
    const par = conferirParDeChaves(servico, Licenca.chaveAtivacaoPadrao());
    if (!par.ok) throw new Error(par.erro);
    if (par.aviso) console.warn(`[ativacao] aviso: ${par.aviso}`);
    const aplicacao = criarAplicacao({ servico, adminToken: cfg.adminToken, limitePorMinuto: cfg.limitePorMinuto });
    const servidor = criarServidorHttp(aplicacao, { trustProxy: cfg.trustProxy });
    await new Promise((ok, falha) => { servidor.once('error', falha); servidor.listen(cfg.porta, cfg.host, ok); });
    console.log(`[ativacao] ouvindo em http://${cfg.host}:${servidor.address().port} — dados em ${cfg.arquivoDados}`);
    console.log(`[ativacao] comprovante: ${servico.validadeDias} dias; trocas: ${servico.trocasPor30Dias} por 30 dias; suporte (admin): ${cfg.adminToken ? 'ligado' : 'desligado'}`);
    const encerrar = () => {
        servidor.close(() => armazenamento.salvar().finally(() => process.exit(0)));
        setTimeout(() => process.exit(0), 5000).unref();
    };
    process.once('SIGTERM', encerrar);
    process.once('SIGINT', encerrar);
    return servidor;
}

if (require.main === module) iniciar(process.env).catch(e => { console.error('[ativacao] Erro:', e.message); process.exit(1); });

module.exports = { criarAplicacao, criarServidorHttp, lerConfiguracao, conferirParDeChaves, iniciar, LIMITE_CORPO };
