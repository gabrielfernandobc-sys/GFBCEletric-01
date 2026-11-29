/* =============================================================================
   PRO-ELÉTRICA CAD — LICENÇA COM CHAVE ASSINADA (conferida sem internet)
   -----------------------------------------------------------------------------
   Chave de licença: PROEL1.<dados em base64url>.<assinatura em base64url>
     dados = { v: 1, id, t: titular, d: CPF/CNPJ (opcional), p: plano, e: emissão, x: validade|null }
     assinatura = ECDSA P-256 / SHA-256 (formato P1363, 64 bytes) sobre "PROEL1.<dados>"
   Só quem tem a chave privada (fora do repositório, criada por
   `npm run licenca -- criar-chaves`) emite licenças; o app guarda apenas a chave
   pública e confere a assinatura com a Web Crypto do navegador.

   Enquanto a chave pública não for configurada, o licenciamento fica desligado
   (o app funciona completo, como antes).

   Uso no navegador:  await Licenca.verificar(textoDaChave)
   Uso no Node.js:    const Licenca = require('./js/licenca.js');
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.Licenca = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Chave pública do fornecedor (JWK). `npm run licenca -- criar-chaves` grava aqui; não edite à mão.
    const CHAVE_PUBLICA_JSON = 'PROELETRICA_CHAVE_PUBLICA_NAO_CONFIGURADA';
    const PREFIXO = 'PROEL1';

    // Ativação online (servidor_ativacao/): chave pública que confere os comprovantes de ativação de cada
    // computador. `npm run licenca -- criar-chaves-ativacao` grava aqui; não edite à mão.
    const CHAVE_PUBLICA_ATIVACAO_JSON = 'PROELETRICA_CHAVE_ATIVACAO_NAO_CONFIGURADA';
    const PREFIXO_ATIVACAO = 'PROAT1';
    // Comprovante de ativação: vale 30 dias sem internet (o servidor pode mudar); passada a metade do prazo,
    // o app renova sozinho quando houver conexão
    const VALIDADE_ATIVACAO_DIAS = 30;
    // Computadores por licença quando a chave não traz o limite
    const COMPUTADORES_PADRAO = Object.freeze({ profissional: 2, escritorio: 5 });

    // Licenças revogadas (número da licença): atualize a cada versão com `npm run licenca -- revogar --id N`.
    // Uma chave vazada ou estornada deixa de valer nas cópias atualizadas do app.
    const LICENCAS_REVOGADAS = Object.freeze([]);

    // Dias de tolerância depois da validade (relógio do computador errado).
    const TOLERANCIA_DIAS = 7;

    const PLANOS = Object.freeze({
        gratuito: Object.freeze({ nome: 'Gratuito', marcaDagua: true }),
        profissional: Object.freeze({ nome: 'Profissional', marcaDagua: false }),
        escritorio: Object.freeze({ nome: 'Escritório', marcaDagua: false })
    });

    function chavePublicaPadrao() {
        return CHAVE_PUBLICA_JSON.charAt(0) === '{' ? JSON.parse(CHAVE_PUBLICA_JSON) : null;
    }

    function chaveAtivacaoPadrao() {
        return CHAVE_PUBLICA_ATIVACAO_JSON.charAt(0) === '{' ? JSON.parse(CHAVE_PUBLICA_ATIVACAO_JSON) : null;
    }

    function bytesParaB64url(bytes) {
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
        return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function b64urlParaBytes(s) {
        const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4);
        const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    }

    const utf8 = s => new TextEncoder().encode(String(s));
    const deUtf8 = b => new TextDecoder().decode(b);

    // ---------------------------------------------------------------------
    // Conferência sem Web Crypto (páginas sem HTTPS, como o celular pelo modo rede do
    // servidor local): SHA-256 e ECDSA P-256 em JavaScript puro, com BigInt.
    // ---------------------------------------------------------------------
    const K256 = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
        0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d,
        0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
        0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);

    function sha256(bytes) {
        const l = bytes.length, total = ((l + 9 + 63) >> 6) << 6;
        const m = new Uint8Array(total);
        m.set(bytes); m[l] = 0x80;
        const bits = l * 8;
        m[total - 4] = (bits >>> 24) & 255; m[total - 3] = (bits >>> 16) & 255; m[total - 2] = (bits >>> 8) & 255; m[total - 1] = bits & 255;
        m[total - 5] = Math.floor(bits / 2 ** 32) & 255;
        const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
        const w = new Uint32Array(64);
        const rotr = (x, n) => (x >>> n) | (x << (32 - n));
        for (let off = 0; off < total; off += 64) {
            for (let i = 0; i < 16; i++) w[i] = (m[off + 4 * i] << 24) | (m[off + 4 * i + 1] << 16) | (m[off + 4 * i + 2] << 8) | m[off + 4 * i + 3];
            for (let i = 16; i < 64; i++) {
                const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
                const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
                w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
            }
            let [a, b, c, d, e, f, g, hh] = h;
            for (let i = 0; i < 64; i++) {
                const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) >>> 0;
                const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
                hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
            }
            h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
            h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
        }
        const out = new Uint8Array(32);
        h.forEach((v, i) => { out[4 * i] = v >>> 24; out[4 * i + 1] = (v >>> 16) & 255; out[4 * i + 2] = (v >>> 8) & 255; out[4 * i + 3] = v & 255; });
        return out;
    }

    // Curva P-256 (NIST FIPS 186-4)
    const P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
    const N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
    const A = P - 3n;
    const B = BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b');
    const G = [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];
    const mod = (a, m) => { const r = a % m; return r < 0n ? r + m : r; };
    function inverso(a, m) {
        let [r0, r1] = [mod(a, m), m], [s0, s1] = [1n, 0n];
        while (r1 !== 0n) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
        return mod(s0, m);
    }
    function somar(p1, p2) {
        if (!p1) return p2;
        if (!p2) return p1;
        if (p1[0] === p2[0]) {
            if (mod(p1[1] + p2[1], P) === 0n) return null;
            const l = mod((3n * p1[0] * p1[0] + A) * inverso(2n * p1[1], P), P);
            const x = mod(l * l - 2n * p1[0], P);
            return [x, mod(l * (p1[0] - x) - p1[1], P)];
        }
        const l = mod((p2[1] - p1[1]) * inverso(p2[0] - p1[0], P), P);
        const x = mod(l * l - p1[0] - p2[0], P);
        return [x, mod(l * (p1[0] - x) - p1[1], P)];
    }
    function multiplicar(k, ponto) {
        let r = null, q = ponto;
        while (k > 0n) { if (k & 1n) r = somar(r, q); q = somar(q, q); k >>= 1n; }
        return r;
    }
    const paraBigInt = bytes => BigInt('0x' + (Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('') || '0'));

    /** ECDSA P-256/SHA-256 (assinatura P1363 de 64 bytes) sem Web Crypto. */
    function verificarSemWebCrypto(jwk, mensagem, assinatura) {
        if (!jwk || jwk.crv !== 'P-256' || assinatura.length !== 64) return false;
        const q = [paraBigInt(b64urlParaBytes(jwk.x)), paraBigInt(b64urlParaBytes(jwk.y))];
        if (mod(q[1] * q[1] - (q[0] * q[0] * q[0] + A * q[0] + B), P) !== 0n) return false;     // ponto fora da curva
        const r = paraBigInt(assinatura.subarray(0, 32)), s = paraBigInt(assinatura.subarray(32));
        if (r <= 0n || r >= N || s <= 0n || s >= N) return false;
        const e = paraBigInt(sha256(mensagem));
        const w = inverso(s, N);
        const x = somar(multiplicar(mod(e * w, N), G), multiplicar(mod(r * w, N), q));
        return !!x && mod(x[0], N) === r;
    }

    /** Separa a chave (ou o comprovante de ativação) em partes e lê os dados, sem conferir a assinatura. */
    function decodificar(texto, prefixo) {
        const pre = prefixo || PREFIXO;
        const limpo = String(texto || '').replace(/\s+/g, '');
        const partes = limpo.split('.');
        if (partes.length !== 3 || partes[0] !== pre || !/^[A-Za-z0-9_-]+$/.test(partes[1]) || !/^[A-Za-z0-9_-]+$/.test(partes[2])) {
            return { erro: pre === PREFIXO ? 'Formato de chave inválido: copie a chave inteira, começando por PROEL1.' : 'Comprovante de ativação inválido.' };
        }
        let dados;
        try { dados = JSON.parse(deUtf8(b64urlParaBytes(partes[1]))); } catch (e) { return { erro: 'Chave corrompida.' }; }
        return { assinado: `${partes[0]}.${partes[1]}`, assinatura: b64urlParaBytes(partes[2]), dados };
    }

    /**
     * Confere a chave. opcoes: { chavePublica (JWK), hoje ('AAAA-MM-DD'), subtle }.
     * Devolve { valida, motivo, licenca: { id, titular, documento, plano, nomePlano, emissao, validade } }.
     */
    const somarDias = (iso, dias) => { const d = new Date(String(iso) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); };

    /** Regras depois da assinatura: versão, plano, revogação e validade (com tolerância). */
    function avaliarDados(dados, op) {
        const d = dados || {};
        const plano = PLANOS[d.p] && d.p !== 'gratuito' ? d.p : null;
        if (d.v !== 1 || !plano) return { valida: false, motivo: 'Chave de uma versão ou plano que este app não reconhece.' };
        const computadores = Number.isInteger(d.m) && d.m > 0 ? d.m : COMPUTADORES_PADRAO[plano];
        const licenca = { id: String(d.id || ''), titular: String(d.t || ''), documento: String(d.d || ''), plano, nomePlano: PLANOS[plano].nome, emissao: d.e || null, validade: d.x || null, computadores };
        const revogadas = op.revogadas || LICENCAS_REVOGADAS;
        if (!licenca.id || revogadas.includes(licenca.id)) {
            return { valida: false, motivo: licenca.id ? `A licença nº ${licenca.id} foi revogada. Fale com o suporte.` : 'Chave sem número de licença.', licenca };
        }
        const hoje = op.hoje || new Date().toISOString().slice(0, 10);
        if (licenca.validade && somarDias(licenca.validade, TOLERANCIA_DIAS) < hoje) {
            return { valida: false, motivo: `Licença vencida em ${licenca.validade.split('-').reverse().join('/')}.`, licenca };
        }
        const emTolerancia = !!(licenca.validade && licenca.validade < hoje);
        return { valida: true, motivo: emTolerancia ? `Licença vencida em ${licenca.validade.split('-').reverse().join('/')}: renove em até ${TOLERANCIA_DIAS} dias.` : null, licenca, emTolerancia };
    }

    /**
     * Conferência síncrona (JavaScript puro, sem Web Crypto): usada a cada saída (pranchas, proposta,
     * memorial, DXF), sem depender do resultado guardado na abertura.
     */
    function verificarSincrono(texto, opcoes) {
        const op = opcoes || {};
        const jwk = op.chavePublica || chavePublicaPadrao();
        if (!jwk) return { valida: false, motivo: 'O licenciamento ainda não foi configurado nesta cópia do app.' };
        const dec = decodificar(texto);
        if (dec.erro) return { valida: false, motivo: dec.erro };
        let ok = false;
        try { ok = verificarSemWebCrypto(jwk, utf8(dec.assinado), dec.assinatura); } catch (e) { ok = false; }
        if (!ok) return { valida: false, motivo: 'Assinatura inválida: a chave não foi emitida para este app ou foi alterada.' };
        return avaliarDados(dec.dados, op);
    }

    async function verificar(texto, opcoes) {
        const op = opcoes || {};
        const jwk = op.chavePublica || chavePublicaPadrao();
        if (!jwk) return { valida: false, motivo: 'O licenciamento ainda não foi configurado nesta cópia do app.' };
        const dec = decodificar(texto);
        if (dec.erro) return { valida: false, motivo: dec.erro };
        // Web Crypto só existe em HTTPS e em localhost; fora disso (celular pela rede local), a conferência em JavaScript
        const subtle = op.subtle === null ? null : (op.subtle || (typeof crypto !== 'undefined' && crypto.subtle) || null);
        let ok = false;
        try {
            if (subtle) {
                const chave = await subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
                ok = dec.assinatura.length === 64 && await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, chave, dec.assinatura, utf8(dec.assinado));
            } else {
                ok = verificarSemWebCrypto(jwk, utf8(dec.assinado), dec.assinatura);
            }
        } catch (e) { ok = false; }
        if (!ok) return { valida: false, motivo: 'Assinatura inválida: a chave não foi emitida para este app ou foi alterada.' };
        return avaliarDados(dec.dados, op);
    }

    // ---------------------------------------------------------------------
    // Origem autorizada (versão publicada em site)
    // ---------------------------------------------------------------------
    /** IP de rede local (IPv4 privado, link-local ou IPv6 local). */
    function ipLocal(host) {
        const h = String(host || '').replace(/^\[|\]$/g, '').toLowerCase();
        const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
        if (m) {
            const [a, b] = [Number(m[1]), Number(m[2])];
            return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
        }
        return h === '::1' || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h);
    }

    /**
     * O app está rodando num endereço autorizado? `local`: { hostname, protocolo, instalado (PWA) }.
     * Lista vazia = verificação desligada. Sempre aceitos: arquivo local, app instalado, localhost,
     * 127.0.0.1, IPs da rede local (servidor com PIN) e nomes .local; e os domínios da lista com
     * seus subdomínios.
     */
    function origemAutorizada(local, autorizados) {
        const lista = (autorizados || []).map(d => String(d).trim().toLowerCase().replace(/^\*?\./, '')).filter(Boolean);
        if (!lista.length) return { autorizada: true, motivo: 'verificação desligada' };
        const l = local || {};
        const host = String(l.hostname || '').toLowerCase();
        if (l.protocolo === 'file:') return { autorizada: true, motivo: 'arquivo local' };
        if (l.instalado) return { autorizada: true, motivo: 'app instalado' };
        if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || ipLocal(host)) return { autorizada: true, motivo: 'rede local' };
        if (lista.some(d => host === d || host.endsWith('.' + d))) return { autorizada: true, motivo: 'domínio autorizado' };
        return { autorizada: false, motivo: `Endereço não autorizado: ${host || 'desconhecido'}` };
    }

    /** Dados que vão dentro da chave (usado pelo emissor, scripts/licenca.js). */
    function montarDados(p) {
        const op = p || {};
        if (!op.titular || !String(op.titular).trim()) throw new Error('Informe o titular da licença.');
        if (!PLANOS[op.plano] || op.plano === 'gratuito') throw new Error('Plano inválido: use profissional ou escritorio.');
        if (op.validade && !/^\d{4}-\d{2}-\d{2}$/.test(op.validade)) throw new Error('Validade no formato AAAA-MM-DD.');
        // número da licença: obrigatório (rastreia vazamentos e permite revogar)
        const id = String(op.id || '').trim() || `${(op.emissao || new Date().toISOString().slice(0, 10)).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
        if (!/^[A-Za-z0-9._-]{1,40}$/.test(id)) throw new Error('Número da licença: use só letras, números, ponto, hífen ou sublinhado (até 40).');
        const dados = { v: 1, id, t: String(op.titular).trim().slice(0, 120), p: op.plano, e: op.emissao || new Date().toISOString().slice(0, 10), x: op.validade || null };
        if (op.documento) dados.d = String(op.documento).trim().slice(0, 30);
        if (op.computadores !== undefined && op.computadores !== null && op.computadores !== '') {
            const m = Number(op.computadores);
            if (!Number.isInteger(m) || m < 1 || m > 100) throw new Error('Computadores: um número inteiro de 1 a 100.');
            dados.m = m;
        }
        return dados;
    }

    // ---------------------------------------------------------------------
    // Comprovante de ativação de um computador (emitido pelo servidor_ativacao)
    // ---------------------------------------------------------------------
    /** Dados do comprovante: licença, computador, emissão e validade (dias). */
    function montarDadosAtivacao(p) {
        const op = p || {};
        if (!/^[A-Za-z0-9._-]{1,40}$/.test(String(op.licencaId || ''))) throw new Error('Número da licença inválido.');
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(op.dispositivoId || ''))) throw new Error('Identificador do computador inválido.');
        const emissao = op.emissao || new Date().toISOString().slice(0, 10);
        return { v: 1, l: String(op.licencaId), d: String(op.dispositivoId), e: emissao, x: somarDias(emissao, op.validadeDias || VALIDADE_ATIVACAO_DIAS) };
    }

    function textoAtivacaoParaAssinar(dados) {
        return `${PREFIXO_ATIVACAO}.${bytesParaB64url(utf8(JSON.stringify(dados)))}`;
    }

    /**
     * Confere o comprovante deste computador (síncrono, JavaScript puro): assinatura do servidor de
     * ativação, licença e computador certos e validade (com a mesma tolerância da licença).
     * opcoes: { chavePublicaAtivacao, licencaId, dispositivoId, hoje }.
     */
    function verificarAtivacaoSincrona(token, opcoes) {
        const op = opcoes || {};
        const jwk = op.chavePublicaAtivacao || chaveAtivacaoPadrao();
        if (!jwk) return { valida: false, motivo: 'A ativação online não foi configurada nesta cópia do app.' };
        if (!token) return { valida: false, motivo: 'Este computador ainda não foi ativado.' };
        const dec = decodificar(token, PREFIXO_ATIVACAO);
        if (dec.erro) return { valida: false, motivo: dec.erro };
        let ok = false;
        try { ok = verificarSemWebCrypto(jwk, utf8(dec.assinado), dec.assinatura); } catch (e) { ok = false; }
        if (!ok) return { valida: false, motivo: 'Comprovante de ativação com assinatura inválida.' };
        const d = dec.dados || {};
        if (d.v !== 1 || d.l !== op.licencaId) return { valida: false, motivo: 'O comprovante de ativação é de outra licença.' };
        if (d.d !== op.dispositivoId) return { valida: false, motivo: 'O comprovante de ativação é de outro computador.' };
        const hoje = op.hoje || new Date().toISOString().slice(0, 10);
        const prazo = Math.max(1, Math.round((Date.parse(d.x + 'T00:00:00Z') - Date.parse(d.e + 'T00:00:00Z')) / 86400000)) || VALIDADE_ATIVACAO_DIAS;
        const ativacao = { licenca: d.l, dispositivo: d.d, emissao: d.e, expira: d.x, renovarEm: somarDias(d.e, Math.ceil(prazo / 2)) };
        if (somarDias(d.x, TOLERANCIA_DIAS) < hoje) return { valida: false, motivo: `A ativação deste computador venceu em ${String(d.x).split('-').reverse().join('/')}: conecte-se à internet para renovar.`, ativacao };
        return { valida: true, motivo: d.x < hoje ? 'Ativação vencida: conecte-se à internet para renovar.' : null, ativacao, renovar: hoje >= ativacao.renovarEm };
    }

    /** "PROEL1.<dados>" — o texto que é assinado. */
    function textoParaAssinar(dados) {
        return `${PREFIXO}.${bytesParaB64url(utf8(JSON.stringify(dados)))}`;
    }

    /** Chave completa a partir do texto assinado e da assinatura (64 bytes P1363). */
    function montarChave(assinado, assinaturaBytes) {
        return `${assinado}.${bytesParaB64url(assinaturaBytes)}`;
    }

    return Object.freeze({ PREFIXO, PREFIXO_ATIVACAO, PLANOS, LICENCAS_REVOGADAS, TOLERANCIA_DIAS, VALIDADE_ATIVACAO_DIAS, COMPUTADORES_PADRAO,
        chavePublicaPadrao, chavePublicaConfigurada: () => !!chavePublicaPadrao(), chaveAtivacaoPadrao, ativacaoConfigurada: () => !!chaveAtivacaoPadrao(),
        decodificar, verificar, verificarSincrono, montarDadosAtivacao, textoAtivacaoParaAssinar, verificarAtivacaoSincrona, somarDias,
        origemAutorizada, ipLocal, sha256, verificarSemWebCrypto,
        montarDados, textoParaAssinar, montarChave, bytesParaB64url, b64urlParaBytes });
});
