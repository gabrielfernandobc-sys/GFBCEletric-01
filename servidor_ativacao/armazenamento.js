/* PRO-ELÉTRICA CAD — servidor de ativação: armazenamento das ativações.
   Um arquivo JSON (pequeno: algumas centenas de bytes por licença), lido na abertura e regravado a
   cada alteração por escrita atômica (arquivo temporário + rename): uma queda no meio da escrita não
   corrompe os dados. As gravações são enfileiradas (uma de cada vez, sempre com o estado mais recente).
   Faça cópia de segurança desse arquivo: sem ele, os computadores ativados deixam de ser contados. */
'use strict';
const fs = require('fs');
const path = require('path');

const VERSAO_DADOS = 1;
const MAXIMO_EVENTOS = 5000;

function dadosVazios() {
    return { versao: VERSAO_DADOS, licencas: {}, eventos: [] };
}

function normalizar(d) {
    const dados = d && typeof d === 'object' ? d : {};
    return {
        versao: VERSAO_DADOS,
        licencas: dados.licencas && typeof dados.licencas === 'object' ? dados.licencas : {},
        eventos: Array.isArray(dados.eventos) ? dados.eventos.slice(-MAXIMO_EVENTOS) : []
    };
}

/** Acrescenta um evento ao registro (o mais antigo sai quando passa do limite). */
function registrarEvento(dados, evento) {
    dados.eventos.push(evento);
    if (dados.eventos.length > MAXIMO_EVENTOS) dados.eventos.splice(0, dados.eventos.length - MAXIMO_EVENTOS);
}

/** Só na memória (testes). */
function armazenamentoNaMemoria(inicial) {
    const dados = normalizar(inicial ? JSON.parse(JSON.stringify(inicial)) : dadosVazios());
    return { dados, gravacoes: 0, salvar() { this.gravacoes++; return Promise.resolve(); } };
}

/** Arquivo JSON em disco (criado na primeira gravação, com a pasta). */
function armazenamentoEmArquivo(arquivo) {
    let dados;
    if (fs.existsSync(arquivo)) {
        const texto = fs.readFileSync(arquivo, 'utf8');
        try { dados = normalizar(JSON.parse(texto)); } catch (e) {
            throw new Error(`${arquivo} não é um JSON válido (${e.message}). Restaure a cópia de segurança antes de iniciar o servidor.`);
        }
    } else {
        dados = dadosVazios();
    }
    let fila = Promise.resolve();
    let pendente = null;
    const temporario = `${arquivo}.${process.pid}.tmp`;

    function gravarAgora() {
        fs.mkdirSync(path.dirname(arquivo), { recursive: true });
        const texto = JSON.stringify(dados);
        return fs.promises.writeFile(temporario, texto, { mode: 0o600 })
            .then(() => fs.promises.rename(temporario, arquivo));
    }

    return {
        arquivo,
        dados,
        /** Grava o estado atual; chamadas seguidas durante uma gravação viram uma só (a seguinte). */
        salvar() {
            if (pendente) return pendente;
            const gravacao = fila.then(() => { pendente = null; return gravarAgora(); });
            pendente = gravacao;
            fila = gravacao.catch(() => { /* a falha volta para quem pediu; a próxima gravação tenta de novo */ });
            return gravacao;
        }
    };
}

module.exports = { armazenamentoNaMemoria, armazenamentoEmArquivo, registrarEvento, dadosVazios, MAXIMO_EVENTOS };
