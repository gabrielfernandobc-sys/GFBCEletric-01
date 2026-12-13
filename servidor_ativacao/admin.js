/* =============================================================================
   PRO-ELÉTRICA CAD — suporte da ativação online (linha de comando)
   -----------------------------------------------------------------------------
   Variáveis: SERVIDOR_ATIVACAO (ex.: https://ativacao.seudominio.com.br) e ADMIN_TOKEN
   (o mesmo configurado no servidor). Uso:
     npm run ativacao:admin -- listar
     npm run ativacao:admin -- ver 20261129-ABCDE
     npm run ativacao:admin -- suspeitos                         computadores com renovações demais (todas as licenças)
     npm run ativacao:admin -- liberar 20261129-ABCDE [ref]     solta um computador (ou todos e zera as trocas)
     npm run ativacao:admin -- limite 20261129-ABCDE 4|padrao   muda o limite de computadores desta licença
     npm run ativacao:admin -- anotar 20261129-ABCDE "texto"    anotação do suporte (vazio apaga), aparece no "ver"
     npm run ativacao:admin -- revogar 20261129-ABCDE           bloqueia ativações e renovações
     npm run ativacao:admin -- reativar 20261129-ABCDE
     npm run ativacao:admin -- backup [arquivo.json]            baixa uma cópia do arquivo de dados do servidor
   O token fica só na variável de ambiente (não aparece no histórico do terminal como argumento).
   ============================================================================= */
'use strict';
const fs = require('fs');
const path = require('path');

/** Comandos aceitos (o teste do GUIA-DO-ADMINISTRADOR.md confere que todo comando citado existe). */
const COMANDOS = Object.freeze(['listar', 'ver', 'suspeitos', 'liberar', 'limite', 'anotar', 'revogar', 'reativar', 'backup']);

/** O token de administração só vai por HTTPS (ou para este computador, em testes). */
function conferirEndereco(servidor) {
    let u;
    try { u = new URL(servidor); } catch (e) { throw new Error(`SERVIDOR_ATIVACAO inválido: ${servidor}`); }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) {
        throw new Error('SERVIDOR_ATIVACAO precisa ser https:// — o ADMIN_TOKEN não pode passar pela internet sem criptografia.');
    }
    return u;
}

async function chamar(servidor, token, metodo, caminho, corpo) {
    conferirEndereco(servidor);
    const r = await fetch(new URL(caminho, servidor), {
        method: metodo,
        headers: Object.assign({ Authorization: `Bearer ${token}` }, corpo ? { 'Content-Type': 'application/json' } : {}),
        body: corpo ? JSON.stringify(corpo) : undefined
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${r.status} ${json.mensagem || json.erro || r.statusText}`);
    return json;
}

const data = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');

function imprimirLicenca(l, escrever) {
    const out = escrever || console.log;
    out(`Licença nº ${l.id} — ${l.titular || '(titular desconhecido)'} — ${l.plano || '?'}${l.revogada ? ' — REVOGADA' : ''}`);
    out(`  Computadores: ${l.usados} de ${l.limite}${l.limiteAdmin ? ' (limite do suporte)' : ''}; trocas nos últimos 30 dias: ${l.trocasNos30Dias} de ${l.trocasPor30Dias}`);
    if (l.anotacao) out(`  Anotação: ${l.anotacao}`);
    (l.dispositivos || []).forEach(d => out(`  - ${d.ref}  ${d.nome}  ativado ${data(d.ativadoEm)}, renovado ${data(d.renovadoEm)}, vale até ${data(d.expira)}${d.suspeito ? `  ⚠ ${d.renovacoes30} renovações em 30 dias (comprovante copiado?)` : ''}`));
}

async function principal(argv, env, opcoes) {
    const out = (opcoes && opcoes.escrever) || console.log;
    const [comando, id, extra] = argv;
    const servidor = env.SERVIDOR_ATIVACAO;
    const token = env.ADMIN_TOKEN;
    if (!comando || !servidor || !token) {
        out(`Uso: SERVIDOR_ATIVACAO=https://... ADMIN_TOKEN=... node servidor_ativacao/admin.js ${COMANDOS.join(' | ')}`);
        if (comando) process.exitCode = 1;
        return;
    }
    if (!COMANDOS.includes(comando)) throw new Error(`Comando desconhecido: ${comando}. Use: ${COMANDOS.join(', ')}.`);
    if (comando === 'listar') {
        const r = await chamar(servidor, token, 'GET', '/v1/admin/licencas');
        if (!r.licencas.length) out('Nenhuma licença ativada ainda.');
        r.licencas.forEach(l => out(`${l.id}\t${l.usados}/${l.limite}\t${l.plano}\t${l.revogada ? 'REVOGADA' : 'ativa'}\túltimo uso ${data(l.ultimoUso)}\t${l.titular}`));
        return;
    }
    if (comando === 'suspeitos') {
        const r = await chamar(servidor, token, 'GET', '/v1/admin/suspeitos');
        if (!r.suspeitos.length) out(`Nenhum computador com mais de ${r.limite} renovações em 30 dias.`);
        r.suspeitos.forEach(s => out(`${s.licenca}\t${s.ref}\t${s.renovacoes30} renovações em 30 dias\t${s.nome}\t${s.titular}`));
        return;
    }
    if (comando === 'backup') {
        const dados = await chamar(servidor, token, 'GET', '/v1/admin/backup');
        const arquivo = path.resolve(id || `ativacoes-backup-${new Date().toISOString().slice(0, 10)}.json`);
        fs.writeFileSync(arquivo, JSON.stringify(dados, null, 2), { mode: 0o600 });
        out(`Cópia salva em ${arquivo} (${Object.keys(dados.licencas || {}).length} licenças). Guarde-a fora do servidor.`);
        return;
    }
    if (!id) throw new Error('Informe o número da licença.');
    const caminho = `/v1/admin/licencas/${encodeURIComponent(id)}`;
    if (comando === 'ver') {
        const r = await chamar(servidor, token, 'GET', caminho);
        imprimirLicenca(r, out);
        out('  Últimos eventos:');
        r.eventos.slice(-15).forEach(e => out(`    ${e.em.replace('T', ' ').slice(0, 16)}  ${e.tipo}${e.ref ? ` ${e.ref}` : ''}`));
        return;
    }
    const corpos = {
        liberar: () => (extra ? { ref: extra } : {}),
        limite: () => {
            if (extra === 'padrao') return { computadores: null };
            const n = Number(extra);
            if (!Number.isInteger(n) || n < 1) throw new Error('Informe o novo limite (número) ou "padrao".');
            return { computadores: n };
        },
        anotar: () => ({ texto: argv.slice(2).join(' ') }),
        revogar: () => ({}),
        reativar: () => ({})
    };
    const rota = comando === 'anotar' ? 'anotacao' : comando;
    imprimirLicenca(await chamar(servidor, token, 'POST', `${caminho}/${rota}`, corpos[comando]()), out);
}

if (require.main === module) principal(process.argv.slice(2), process.env).catch(e => { console.error('Erro:', e.message); process.exitCode = 1; });

module.exports = { principal, chamar, conferirEndereco, COMANDOS };
