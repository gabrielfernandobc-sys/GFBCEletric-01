/* PRO-ELÉTRICA CAD — servidor de ativação: regras (sem rede; testável direto).
   - ativar: confere a chave de licença (mesma assinatura que o app confere) e ocupa uma vaga de
     computador da licença; devolve o comprovante assinado (PROAT1), que o app confere sem internet
     por VALIDADE_TOKEN_DIAS (30) dias. O mesmo pedido, de um computador já ativado, só renova.
   - limite de computadores: o da chave (npm run licenca -- emitir --computadores N), ou o padrão do
     plano (Profissional 2, Escritório 5), ou o definido pelo suporte (admin limite).
   - trocas: desativar um computador (para ativar outro) vale até TROCAS_POR_30_DIAS vezes (3) em
     30 dias por licença, para a vaga não virar rodízio entre muitos computadores. Um computador sem
     renovar há mais de validade + tolerância (37 dias) já não tem comprovante válido: a vaga se
     libera sozinha, sem contar troca (e ele volta sozinho, se houver vaga, quando reaparecer).
   - renovação (pedido automático do app): não devolve a vaga a um computador que o usuário ou o
     suporte desativou; esse só volta pela ativação pedida na janela Licença.
   - privacidade: guarda o número da licença, o titular e o plano (da chave), e de cada computador um
     identificador aleatório criado pelo app, o nome que o usuário vê e as datas. Não guarda IP nem
     a chave de licença. A lista pública mostra só uma referência (resumo) de cada computador. */
'use strict';
const crypto = require('crypto');
const Licenca = require('../js/licenca.js');
const { registrarEvento } = require('./armazenamento.js');

const DIA_MS = 86400000;
const ID_DISPOSITIVO = /^[A-Za-z0-9_-]{8,64}$/;
const ID_LICENCA = /^[A-Za-z0-9._-]{1,40}$/;
// nomes que, como chave de objeto, chegam ao protótipo (dados.licencas['__proto__'] é Object.prototype)
const IDS_RESERVADOS = new Set(['__proto__', 'constructor', 'prototype', 'hasOwnProperty', 'toString', 'valueOf']);
const idLicencaValido = id => typeof id === 'string' && ID_LICENCA.test(id) && !IDS_RESERVADOS.has(id);
// renovações de um mesmo computador em 30 dias acima disto: indício de comprovante copiado para outras máquinas
const RENOVACOES_SUSPEITAS = 8;
const MAXIMO_REMOVIDOS = 200;

/** Referência pública de um computador (não revela o identificador, que é o que o comprovante amarra). */
function referencia(licencaId, dispositivoId) {
    return crypto.createHash('sha256').update(`${licencaId}:${dispositivoId}`).digest('hex').slice(0, 16);
}

function limparNome(nome) {
    // controles C0/C1 (sequências de terminal no admin.js), marcas de direção do texto (nome invertido na
    // lista) e os caracteres que abririam HTML
    return String(nome || '').replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069<>"]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Computador sem nome';
}

function inteiro(valor, padrao, minimo, maximo) {
    const n = Number(valor);
    return Number.isInteger(n) && n >= minimo && n <= maximo ? n : padrao;
}

/**
 * config: { armazenamento, chavePrivadaAtivacao (PEM), chavePublicaLicenca (JWK; padrão: a de js/licenca.js),
 *           validadeDias (30), trocasPor30Dias (3), agora: () => Date }
 */
function criarServico(config) {
    const c = config || {};
    if (!c.armazenamento) throw new Error('Armazenamento não informado.');
    if (!c.chavePrivadaAtivacao) throw new Error('Chave privada de ativação não configurada (CHAVE_PRIVADA_ATIVACAO_ARQUIVO ou CHAVE_PRIVADA_ATIVACAO).');
    const chavePrivada = crypto.createPrivateKey(c.chavePrivadaAtivacao);
    if (chavePrivada.asymmetricKeyType !== 'ec' || (chavePrivada.asymmetricKeyDetails || {}).namedCurve !== 'prime256v1') {
        throw new Error('A chave privada de ativação precisa ser EC P-256 (crie com npm run licenca -- criar-chaves-ativacao).');
    }
    const chavePublicaLicenca = c.chavePublicaLicenca || Licenca.chavePublicaPadrao();
    if (!chavePublicaLicenca) throw new Error('Chave pública das licenças não configurada (js/licenca.js ou CHAVE_PUBLICA_LICENCA).');
    const validadeDias = inteiro(c.validadeDias, Licenca.VALIDADE_ATIVACAO_DIAS, 1, 365);
    const trocasPor30Dias = inteiro(c.trocasPor30Dias, 3, 0, 1000);
    const agora = c.agora || (() => new Date());
    const dados = c.armazenamento.dados;
    const subtle = crypto.webcrypto.subtle;

    const agoraIso = () => agora().toISOString();
    const hoje = () => agoraIso().slice(0, 10);
    const ha30Dias = () => new Date(agora().getTime() - 30 * DIA_MS).toISOString();
    const salvar = () => c.armazenamento.salvar();
    const resposta = (status, corpo) => ({ status, corpo });
    const erro = (status, codigo, mensagem, extra) => ({ status, corpo: Object.assign({ erro: codigo, mensagem }, extra || {}) });

    function evento(tipo, licencaId, ref, extra) {
        registrarEvento(dados, Object.assign({ em: agoraIso(), tipo, licenca: licencaId }, ref ? { ref } : {}, extra || {}));
    }

    /** Registro da licença só se for do próprio objeto (nunca do protótipo). */
    const registroExistente = id => (idLicencaValido(id) && Object.prototype.hasOwnProperty.call(dados.licencas, id) ? dados.licencas[id] : undefined);

    function registro(licencaId, licenca) {
        if (!idLicencaValido(licencaId)) throw new Error('Número de licença inválido.');
        let r = registroExistente(licencaId);
        if (!r) {
            r = dados.licencas[licencaId] = { titular: '', plano: '', computadores: null, validade: null, limiteAdmin: null, revogada: false, dispositivos: [], desativacoes: [], removidos: [], criadoEm: agoraIso() };
        }
        if (!Array.isArray(r.removidos)) r.removidos = [];
        if (licenca) Object.assign(r, { titular: licenca.titular, plano: licenca.plano, computadores: licenca.computadores, validade: licenca.validade || null });
        return r;
    }

    const limiteDe = r => r.limiteAdmin || r.computadores || Licenca.COMPUTADORES_PADRAO[r.plano] || 1;

    /** Tira o computador da licença por decisão do usuário ou do suporte (a renovação automática não o devolve). */
    function remover(r, alvo) {
        r.dispositivos = r.dispositivos.filter(d => d !== alvo);
        r.removidos = r.removidos.filter(x => x !== alvo.ref).concat(alvo.ref).slice(-MAXIMO_REMOVIDOS);
    }

    /** Solta as vagas de computadores cujo comprovante já venceu (validade + tolerância) e esquece trocas antigas. */
    function liberarVencidos(licencaId, r) {
        const h = hoje();
        r.dispositivos = r.dispositivos.filter(d => {
            const ativo = !d.expira || Licenca.somarDias(d.expira, Licenca.TOLERANCIA_DIAS) >= h;
            if (!ativo) evento('vaga-liberada-sem-uso', licencaId, d.ref);
            return ativo;
        });
        const limite = ha30Dias();
        r.desativacoes = r.desativacoes.filter(t => t >= limite);
    }

    function resumo(licencaId, r, dispositivoId) {
        return {
            licenca: licencaId, limite: limiteDe(r), usados: r.dispositivos.length,
            trocasRestantes: Math.max(0, trocasPor30Dias - r.desativacoes.length),
            dispositivos: r.dispositivos.map(d => ({ ref: d.ref, nome: d.nome, ativadoEm: d.ativadoEm, renovadoEm: d.renovadoEm, expira: d.expira, este: !!dispositivoId && d.id === dispositivoId }))
        };
    }

    const erroTrocas = (licencaId, r, dispositivoId) => erro(409, 'trocas',
        `Limite de ${trocasPor30Dias} trocas de computador em 30 dias atingido nesta licença. Fale com o suporte — ou aguarde: um computador sem uso há mais de ${validadeDias + Licenca.TOLERANCIA_DIAS} dias libera a vaga sozinho.`,
        resumo(licencaId, r, dispositivoId));

    async function conferirChave(chave) {
        if (typeof chave !== 'string' || !chave || chave.length > 2000) return { erro: erro(400, 'pedido_invalido', 'Chave de licença ausente ou inválida.') };
        const revogadasServidor = Object.keys(dados.licencas).filter(id => registroExistente(id) && dados.licencas[id].revogada);
        const r = await Licenca.verificar(chave, { chavePublica: chavePublicaLicenca, hoje: hoje(), subtle, revogadas: Licenca.LICENCAS_REVOGADAS.concat(revogadasServidor) });
        if (!r.valida) return { erro: erro(403, /revogada/.test(r.motivo || '') ? 'revogada' : 'licenca_invalida', r.motivo || 'Chave de licença inválida.') };
        if (!idLicencaValido(r.licenca.id)) return { erro: erro(403, 'licenca_invalida', 'Chave sem número de licença válido: peça uma nova chave ao suporte.') };
        return { licenca: r.licenca };
    }

    function emitirComprovante(licencaId, dispositivoId) {
        const d = Licenca.montarDadosAtivacao({ licencaId, dispositivoId, emissao: hoje(), validadeDias });
        const assinado = Licenca.textoAtivacaoParaAssinar(d);
        const assinatura = crypto.sign('sha256', Buffer.from(assinado, 'utf8'), { key: chavePrivada, dsaEncoding: 'ieee-p1363' });
        return { token: Licenca.montarChave(assinado, new Uint8Array(assinatura)), expira: d.x };
    }

    /**
     * pedido: { chave, dispositivo: { id, nome }, renovacao?: true (não ocupa vaga nova),
     *           substituir?: ref de um computador da licença que dá a vaga para este }
     */
    async function ativar(pedido) {
        const p = pedido || {};
        const disp = p.dispositivo || {};
        if (!ID_DISPOSITIVO.test(String(disp.id || ''))) return erro(400, 'pedido_invalido', 'Identificador do computador inválido.');
        const conf = await conferirChave(p.chave);
        if (conf.erro) return conf.erro;
        const l = conf.licenca;
        const r = registro(l.id, l);
        liberarVencidos(l.id, r);
        const id = String(disp.id);
        const ref = referencia(l.id, id);
        let atual = r.dispositivos.find(d => d.id === id);
        if (!atual) {
            if (p.renovacao && r.removidos.includes(ref)) {
                await salvar();
                return erro(404, 'nao_ativado', 'Este computador foi desativado da licença (pela lista de computadores ou pelo suporte). Para usá-lo de novo, ative-o na janela Licença.', resumo(l.id, r, id));
            }
            if (p.substituir) {
                const alvo = r.dispositivos.find(d => d.ref === String(p.substituir));
                if (!alvo) return erro(404, 'computador_nao_encontrado', 'O computador escolhido para dar a vaga já não está nesta licença.', resumo(l.id, r, id));
                if (r.desativacoes.length >= trocasPor30Dias) return erroTrocas(l.id, r, id);
                remover(r, alvo);
                r.desativacoes.push(agoraIso());
                evento('desativacao', l.id, alvo.ref, { por: ref });
            }
            const limite = limiteDe(r);
            if (r.dispositivos.length >= limite) {
                evento('limite-atingido', l.id, ref);
                await salvar();
                return erro(409, 'limite', `A licença nº ${l.id} já está ativada em ${r.dispositivos.length} de ${limite} computador${limite > 1 ? 'es' : ''}. Desative um deles para ativar este.`, resumo(l.id, r, id));
            }
            atual = { id, ref, nome: limparNome(disp.nome), ativadoEm: agoraIso(), renovadoEm: null, expira: null, renovacoes: [] };
            r.dispositivos.push(atual);
            r.removidos = r.removidos.filter(x => x !== ref);
            evento('ativacao', l.id, ref);
        } else {
            if (disp.nome) atual.nome = limparNome(disp.nome);
            evento('renovacao', l.id, ref);
        }
        const comprovante = emitirComprovante(l.id, id);
        const desde = ha30Dias();
        atual.renovadoEm = agoraIso();
        atual.expira = comprovante.expira;
        atual.renovacoes = (atual.renovacoes || []).filter(t => t >= desde).concat(atual.renovadoEm).slice(-50);
        await salvar();
        return resposta(200, Object.assign({ token: comprovante.token, expira: comprovante.expira }, resumo(l.id, r, id)));
    }

    /** pedido: { chave, dispositivo: { id } } (este computador) ou { chave, ref } (outro da lista). */
    async function desativar(pedido) {
        const p = pedido || {};
        const conf = await conferirChave(p.chave);
        if (conf.erro) return conf.erro;
        const l = conf.licenca;
        const r = registro(l.id, l);
        liberarVencidos(l.id, r);
        const meuId = p.dispositivo && ID_DISPOSITIVO.test(String(p.dispositivo.id || '')) ? String(p.dispositivo.id) : null;
        const ref = p.ref ? String(p.ref) : (meuId ? referencia(l.id, meuId) : null);
        if (!ref) return erro(400, 'pedido_invalido', 'Informe o computador a desativar.');
        const alvo = r.dispositivos.find(d => d.ref === ref);
        if (!alvo) {
            await salvar();
            return erro(404, 'computador_nao_encontrado', 'Este computador não está ativado nesta licença.', resumo(l.id, r, meuId));
        }
        if (r.desativacoes.length >= trocasPor30Dias) return erroTrocas(l.id, r, meuId);
        remover(r, alvo);
        r.desativacoes.push(agoraIso());
        evento('desativacao', l.id, alvo.ref, meuId && alvo.id !== meuId ? { por: referencia(l.id, meuId) } : {});
        await salvar();
        return resposta(200, resumo(l.id, r, meuId));
    }

    /** pedido: { chave, dispositivo?: { id } } — computadores ativados da licença. */
    async function situacao(pedido) {
        const p = pedido || {};
        const conf = await conferirChave(p.chave);
        if (conf.erro) return conf.erro;
        const l = conf.licenca;
        const r = registro(l.id, l);
        const antes = r.dispositivos.length;
        liberarVencidos(l.id, r);
        if (r.dispositivos.length !== antes) await salvar();
        const meuId = p.dispositivo && ID_DISPOSITIVO.test(String(p.dispositivo.id || '')) ? String(p.dispositivo.id) : null;
        return resposta(200, resumo(l.id, r, meuId));
    }

    // ------------------------------------------------------------------ suporte (admin.js)
    function detalhe(id, r) {
        const desde = ha30Dias();
        return {
            id, titular: r.titular, plano: r.plano, validade: r.validade, limite: limiteDe(r), limiteDaChave: r.computadores, limiteAdmin: r.limiteAdmin,
            anotacao: r.anotacao || '',
            revogada: r.revogada, usados: r.dispositivos.length, trocasNos30Dias: r.desativacoes.length, trocasPor30Dias,
            dispositivos: r.dispositivos.map(d => {
                const renovacoes30 = (d.renovacoes || []).filter(t => t >= desde).length;
                return { ref: d.ref, nome: d.nome, ativadoEm: d.ativadoEm, renovadoEm: d.renovadoEm, expira: d.expira, renovacoes30, suspeito: renovacoes30 > RENOVACOES_SUSPEITAS };
            })
        };
    }

    const idInvalido = id => (idLicencaValido(id) ? null : erro(400, 'pedido_invalido', 'Número de licença inválido.'));

    const admin = {
        listar() {
            const licencas = Object.keys(dados.licencas).sort().map(id => {
                const r = dados.licencas[id];
                const ultimoUso = r.dispositivos.map(d => d.renovadoEm || d.ativadoEm).sort().pop() || null;
                return { id, titular: r.titular, plano: r.plano, limite: limiteDe(r), usados: r.dispositivos.length, revogada: r.revogada, ultimoUso };
            });
            return Promise.resolve(resposta(200, { licencas }));
        },
        ver(id) {
            const r = registroExistente(id);
            if (!r) return Promise.resolve(erro(404, 'nao_encontrada', `Nenhuma ativação registrada para a licença nº ${id}.`));
            const eventos = dados.eventos.filter(e => e.licenca === id).slice(-100);
            return Promise.resolve(resposta(200, Object.assign(detalhe(id, r), { eventos })));
        },
        /** Computadores com renovações demais em 30 dias, em todas as licenças (comprovante copiado?). */
        suspeitos() {
            const lista = [];
            Object.keys(dados.licencas).sort().forEach(id => {
                detalhe(id, dados.licencas[id]).dispositivos.filter(d => d.suspeito)
                    .forEach(d => lista.push({ licenca: id, titular: dados.licencas[id].titular, ref: d.ref, nome: d.nome, renovacoes30: d.renovacoes30, renovadoEm: d.renovadoEm }));
            });
            lista.sort((a, b) => b.renovacoes30 - a.renovacoes30);
            return Promise.resolve(resposta(200, { limite: RENOVACOES_SUSPEITAS, suspeitos: lista }));
        },
        /** corpo: { texto } — anotação do suporte na licença (vazio apaga), mostrada no "ver". */
        async anotacao(id, corpo) {
            const texto = String((corpo && corpo.texto) || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 500);
            if (idInvalido(id)) return idInvalido(id);
            const r = registro(id);
            r.anotacao = texto;
            evento('suporte-anotacao', id);
            await salvar();
            return resposta(200, detalhe(id, r));
        },
        /** Cópia completa do arquivo de dados (backup), no mesmo formato que o servidor grava. */
        backup() {
            return Promise.resolve(resposta(200, JSON.parse(JSON.stringify(dados))));
        },
        /** corpo: { ref? } — sem ref, solta todos os computadores e zera as trocas (recomeço). Não conta troca. */
        async liberar(id, corpo) {
            const r = registroExistente(id);
            if (!r) return erro(404, 'nao_encontrada', `Nenhuma ativação registrada para a licença nº ${id}.`);
            const ref = corpo && corpo.ref ? String(corpo.ref) : null;
            if (ref) {
                const alvo = r.dispositivos.find(d => d.ref === ref);
                if (!alvo) return erro(404, 'computador_nao_encontrado', 'Computador não encontrado nesta licença.');
                remover(r, alvo);
            } else {
                r.dispositivos.slice().forEach(d => remover(r, d));
                r.desativacoes = [];
            }
            evento('suporte-liberou', id, ref);
            await salvar();
            return resposta(200, detalhe(id, r));
        },
        /** corpo: { computadores: N } ou { computadores: null } (volta ao da chave). */
        async limite(id, corpo) {
            const valor = corpo ? corpo.computadores : undefined;
            if (valor !== null && !(Number.isInteger(valor) && valor >= 1 && valor <= 1000)) return erro(400, 'pedido_invalido', 'computadores: inteiro de 1 a 1000, ou null para voltar ao limite da chave.');
            if (idInvalido(id)) return idInvalido(id);
            const r = registro(id);
            r.limiteAdmin = valor;
            evento('suporte-limite', id, null, { computadores: valor });
            await salvar();
            return resposta(200, detalhe(id, r));
        },
        /** Bloqueia a licença: nenhum computador ativa nem renova (os já ativados param quando o comprovante vencer). */
        async revogar(id) {
            if (idInvalido(id)) return idInvalido(id);
            const r = registro(id);
            r.revogada = true;
            evento('suporte-revogou', id);
            await salvar();
            return resposta(200, detalhe(id, r));
        },
        async reativar(id) {
            if (idInvalido(id)) return idInvalido(id);
            const r = registro(id);
            r.revogada = false;
            evento('suporte-reativou', id);
            await salvar();
            return resposta(200, detalhe(id, r));
        }
    };

    /** Chave pública (JWK) que corresponde à chave privada do servidor: a que vai em js/licenca.js. */
    function chavePublicaAtivacao() {
        const jwk = crypto.createPublicKey(chavePrivada).export({ format: 'jwk' });
        return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
    }

    return { ativar, desativar, situacao, admin, chavePublicaAtivacao, validadeDias, trocasPor30Dias };
}

module.exports = { criarServico, referencia, limparNome, RENOVACOES_SUSPEITAS };
