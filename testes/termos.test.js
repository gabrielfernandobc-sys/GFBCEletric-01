'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/termos.js');

test('termos: versão, seções e aviso das pranchas', () => {
    assert.match(T.VERSAO_TERMOS, /^\d{4}-\d{2}-\d{2}(\.\d+)?$/);
    assert.equal(T.rotuloVersao('2026-11-29.2'), '29/11/2026, revisão 2');
    assert.equal(T.rotuloVersao('2026-11-29'), '29/11/2026');
    assert.ok(T.SECOES.some(s => /Contrato de licença de uso \(EULA\) — rascunho/.test(s.titulo)), 'EULA nos termos');
    assert.ok(T.SECOES.length >= 5);
    const texto = T.SECOES.map(s => s.titulo + ' ' + s.paragrafos.join(' ')).join(' ');
    for (const termo of ['ART', 'TRT', 'CREA', 'LGPD', 'Estudo preliminar', 'navegador']) assert.ok(texto.includes(termo), termo);
    assert.match(T.AVISO_PRANCHA, /responsabilidade técnica/);
});

test('termos: registro profissional e responsável completo', () => {
    assert.ok(T.validarRegistro('CREA-SP 5061234567'));
    assert.ok(T.validarRegistro('crea 123'));
    assert.ok(T.validarRegistro('CFT 12345678'));
    assert.ok(T.validarRegistro('CRT-03 0012'));
    assert.ok(!T.validarRegistro('Eng. Eletricista Responsável'));
    assert.ok(!T.validarRegistro('CREA'));
    assert.ok(!T.validarRegistro('123456'));
    assert.ok(T.responsavelCompleto({ nome: 'Ana Souza', registro: 'CREA-MG 123456' }));
    assert.ok(!T.responsavelCompleto({ nome: 'Ana Souza', registro: '' }));
    assert.ok(!T.responsavelCompleto({ nome: '', registro: 'CREA-MG 123456' }));
    assert.ok(!T.responsavelCompleto(null));
    assert.equal(T.textoResponsavel({ nome: ' Ana Souza ', registro: 'CREA-MG 123456' }), 'Ana Souza — CREA-MG 123456');
    assert.equal(T.textoResponsavel({ nome: 'Ana' }), 'Ana');
});

test('termos: aceite vale só para a versão atual', () => {
    assert.ok(T.aceiteValido({ versao: T.VERSAO_TERMOS, data: '2026-11-29T10:00:00Z' }));
    assert.ok(!T.aceiteValido({ versao: '2020-01-01', data: '2020-01-01T10:00:00Z' }));
    assert.ok(!T.aceiteValido(null));
    assert.ok(!T.aceiteValido({ versao: T.VERSAO_TERMOS }));
});
