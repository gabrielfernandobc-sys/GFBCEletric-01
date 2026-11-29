'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { procurarSegredos, arquivosVersionados } = require('../scripts/verificar-segredos.js');

const arq = (caminho, conteudo) => ({ caminho, ler: () => conteudo });
const cabecalho = ['-----', 'BEGIN ', 'PRIVATE', ' KEY-----'].join('');

test('segredos: acusa chave privada no conteúdo e arquivos de chave versionados', () => {
    assert.deepEqual(procurarSegredos([arq('js/app.js', 'const a = 1;'), arq('LEIA.txt', 'texto')]), []);
    assert.deepEqual(procurarSegredos([arq('config/chave.txt', `${cabecalho}\nMIGH...`)]), ['config/chave.txt: contém uma chave privada']);
    assert.deepEqual(procurarSegredos([arq('x.txt', ['-----', 'BEGIN EC ', 'PRIVATE KEY-----'].join(''))]), ['x.txt: contém uma chave privada']);
    assert.deepEqual(procurarSegredos([arq('licenca-chave-privada.pem', ''), arq('a/b.key', '')]),
        ['licenca-chave-privada.pem: arquivo de chave versionado', 'a/b.key: arquivo de chave versionado']);
    // chave pública não é segredo
    assert.deepEqual(procurarSegredos([arq('pub.txt', ['-----', 'BEGIN ', 'PUBLIC KEY-----'].join(''))]), []);
});

test('segredos: o repositório atual não tem chave privada versionada', () => {
    const fs = require('fs');
    const path = require('path');
    const raiz = path.join(__dirname, '..');
    const lista = arquivosVersionados(raiz).map(c => ({ caminho: c, ler: () => fs.readFileSync(path.join(raiz, c), 'latin1') }));
    assert.ok(lista.length > 50);
    assert.deepEqual(procurarSegredos(lista), []);
});
