/* =============================================================================
   PRO-ELÉTRICA CAD — suporte da ativação online (linha de comando)
   -----------------------------------------------------------------------------
   Variáveis: SERVIDOR_ATIVACAO (ex.: https://ativacao.seudominio.com.br) e ADMIN_TOKEN
   (o mesmo configurado no servidor). Uso:
     npm run ativacao:admin -- listar
     npm run ativacao:admin -- ver 20261129-ABCDE
     npm run ativacao:admin -- liberar 20261129-ABCDE [ref]     solta um computador (ou todos e zera as trocas)
     npm run ativacao:admin -- limite 20261129-ABCDE 4|padrao   muda o limite de computadores desta licença
     npm run ativacao:admin -- revogar 20261129-ABCDE           bloqueia ativações e renovações
     npm run ativacao:admin -- reativar 20261129-ABCDE
   O token fica só na variável de ambiente (não aparece no histórico do terminal como argumento).
   ============================================================================= */
'use strict';

async function chamar(servidor, token, metodo, caminho, corpo) {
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

function imprimirLicenca(l) {
    console.log(`Licença nº ${l.id} — ${l.titular || '(titular desconhecido)'} — ${l.plano || '?'}${l.revogada ? ' — REVOGADA' : ''}`);
    console.log(`  Computadores: ${l.usados} de ${l.limite}${l.limiteAdmin ? ' (limite do suporte)' : ''}; trocas nos últimos 30 dias: ${l.trocasNos30Dias} de ${l.trocasPor30Dias}`);
    (l.dispositivos || []).forEach(d => console.log(`  - ${d.ref}  ${d.nome}  ativado ${data(d.ativadoEm)}, renovado ${data(d.renovadoEm)}, vale até ${data(d.expira)}${d.suspeito ? `  ⚠ ${d.renovacoes30} renovações em 30 dias (comprovante copiado?)` : ''}`));
}

async function principal(argv, env) {
    const [comando, id, extra] = argv;
    const servidor = env.SERVIDOR_ATIVACAO;
    const token = env.ADMIN_TOKEN;
    if (!comando || !servidor || !token) {
        console.log('Uso: SERVIDOR_ATIVACAO=https://... ADMIN_TOKEN=... node servidor_ativacao/admin.js listar | ver <licença> | liberar <licença> [ref] | limite <licença> <N|padrao> | revogar <licença> | reativar <licença>');
        if (comando) process.exitCode = 1;
        return;
    }
    const caminho = id ? `/v1/admin/licencas/${encodeURIComponent(id)}` : '/v1/admin/licencas';
    if (comando === 'listar') {
        const r = await chamar(servidor, token, 'GET', '/v1/admin/licencas');
        if (!r.licencas.length) console.log('Nenhuma licença ativada ainda.');
        r.licencas.forEach(l => console.log(`${l.id}\t${l.usados}/${l.limite}\t${l.plano}\t${l.revogada ? 'REVOGADA' : 'ativa'}\túltimo uso ${data(l.ultimoUso)}\t${l.titular}`));
        return;
    }
    if (!id) throw new Error('Informe o número da licença.');
    if (comando === 'ver') {
        const r = await chamar(servidor, token, 'GET', caminho);
        imprimirLicenca(r);
        console.log('  Últimos eventos:');
        r.eventos.slice(-15).forEach(e => console.log(`    ${e.em.replace('T', ' ').slice(0, 16)}  ${e.tipo}${e.ref ? ` ${e.ref}` : ''}`));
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
        revogar: () => ({}),
        reativar: () => ({})
    };
    if (!corpos[comando]) throw new Error(`Comando desconhecido: ${comando}`);
    imprimirLicenca(await chamar(servidor, token, 'POST', `${caminho}/${comando}`, corpos[comando]()));
}

if (require.main === module) principal(process.argv.slice(2), process.env).catch(e => { console.error('Erro:', e.message); process.exitCode = 1; });

module.exports = { principal, chamar };
