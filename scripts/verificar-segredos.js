/* =============================================================================
   VERIFICAÇÃO DE SEGREDOS — npm run verificar:segredos (também no CI)
   -----------------------------------------------------------------------------
   Falha (código 1) se algum arquivo versionado pelo git:
     - for uma chave (.pem, .key, .p12, .pfx, .jks), ou
     - contiver o cabeçalho de uma chave privada PEM (PKCS#8, EC, RSA, OpenSSH...).
   Protege a chave privada de licenças (npm run licenca -- criar-chaves), que
   nunca pode entrar no repositório.
   ============================================================================= */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const RAIZ = path.join(__dirname, '..');
const EXTENSOES_PROIBIDAS = /\.(pem|key|p12|pfx|jks)$/i;
// montado em partes para este arquivo não acusar a si mesmo
const CABECALHO_CHAVE = new RegExp(['-----', 'BEGIN ', '(?:EC |RSA |DSA |OPENSSH |ENCRYPTED )?', 'PRIVATE', ' KEY', '-----'].join(''));

/** Problemas encontrados numa lista de arquivos ({ caminho, ler() }). */
function procurarSegredos(arquivos) {
    const problemas = [];
    arquivos.forEach(({ caminho, ler }) => {
        if (EXTENSOES_PROIBIDAS.test(caminho)) { problemas.push(`${caminho}: arquivo de chave versionado`); return; }
        let conteudo;
        try { conteudo = ler(); } catch (e) { return; }
        if (conteudo && CABECALHO_CHAVE.test(conteudo)) problemas.push(`${caminho}: contém uma chave privada`);
    });
    return problemas;
}

function arquivosVersionados(raiz) {
    return execFileSync('git', ['-C', raiz, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
}

if (require.main === module) {
    const lista = arquivosVersionados(RAIZ).map(caminho => ({ caminho, ler: () => {
        const completo = path.join(RAIZ, caminho);
        return fs.statSync(completo).size > 20 * 1024 * 1024 ? '' : fs.readFileSync(completo, 'latin1');
    } }));
    const problemas = procurarSegredos(lista);
    if (problemas.length) {
        console.error('Segredos versionados no repositório (remova do git e troque a chave):');
        problemas.forEach(p => console.error(`  - ${p}`));
        process.exitCode = 1;
    } else {
        console.log(`Nenhum segredo nos ${lista.length} arquivos versionados.`);
    }
}

module.exports = { procurarSegredos, arquivosVersionados, CABECALHO_CHAVE, EXTENSOES_PROIBIDAS };
