'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { construir, verificar, minificarHtml, PROIBIDOS } = require('../scripts/construir-pacote.js');

const raiz = path.join(__dirname, '..');
const saida = fs.mkdtempSync(path.join(os.tmpdir(), 'proeletrica-pacote-'));
let r;
test.before(() => { r = construir(saida); });
test.after(() => fs.rmSync(saida, { recursive: true, force: true }));

const ler = rel => fs.readFileSync(path.join(saida, rel), 'utf8');
const escapar = s => s.replace(/[$]/g, '\\$');

test('pacote: só arquivos do app, scripts em 3 pacotes e nenhum arquivo de desenvolvimento', () => {
    assert.ok(r.arquivos.includes('index.html') && r.arquivos.includes('sw.js') && r.arquivos.includes('LEIA-ME.txt'));
    assert.deepEqual(Object.keys(r.pacotes).sort(), ['js/app.min.js', 'js/nucleo.min.js', 'js/pwa.min.js']);
    assert.equal(r.pacotes['js/app.min.js'].length, fs.readdirSync(path.join(raiz, 'js', 'app')).filter(f => f.endsWith('.js')).length);
    assert.ok(r.arquivos.every(f => !f.startsWith('js/app/')), 'arquivos soltos de js/app/ no pacote');
    PROIBIDOS.forEach(p => assert.ok(!r.arquivos.some(f => f === p || f.startsWith(p + '/')), p));
    const html = ler('index.html');
    assert.equal((html.match(/<script src=/g) || []).length, 3);
    assert.doesNotMatch(html, /<!--/);
    assert.ok(html.length < fs.statSync(path.join(raiz, 'index.html')).size * 0.8, 'index.html não diminuiu');
    // o .bat continua com quebras de linha do Windows
    assert.match(ler('iniciar_servidor.bat'), /\r\n/);
});

test('pacote: pacotes de scripts válidos e com todas as funções que o HTML chama em onclick', () => {
    const codigo = ['js/nucleo.min.js', 'js/app.min.js', 'js/pwa.min.js'].map(f => { const c = ler(f); new vm.Script(c, { filename: f }); return c; }).join('\n');
    new vm.Script(ler('sw.js'), { filename: 'sw.js' });
    // funções globais (de topo) dos scripts clássicos: js/app/*.js e js/pwa.js (os módulos de js/*.js só exportam objetos)
    const fontes = [...fs.readdirSync(path.join(raiz, 'js', 'app')).filter(f => f.endsWith('.js')).map(f => path.join(raiz, 'js', 'app', f)), path.join(raiz, 'js', 'pwa.js')]
        .map(f => fs.readFileSync(f, 'utf8')).join('\n');
    const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
    const nomes = new Set();
    for (const m of html.matchAll(/\son[a-z]+="([^"]*)"/g)) for (const c of m[1].matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) nomes.add(c[2]);
    const declarado = (texto, n) => new RegExp(`function\\s+${escapar(n)}\\s*\\(|(?:const|let|var)\\s+${escapar(n)}\\s*=|[\\s,;{(]${escapar(n)}=|window\\.${escapar(n)}\\s*=`).test(texto);
    const deTopo = n => new RegExp(`^ {0,8}(?:async\\s+)?function\\s+${escapar(n)}\\s*\\(|^ {0,8}(?:const|let|var)\\s+${escapar(n)}\\s*=|window\\.${escapar(n)}\\s*=`, 'm').test(fontes);
    const doApp = [...nomes].filter(deTopo);
    assert.ok(doApp.length > 150, `só ${doApp.length} funções encontradas nos onclick`);
    assert.deepEqual(doApp.filter(n => !declarado(codigo, n)), [], 'funções renomeadas ou perdidas na minificação');
});

test('pacote: o service worker guarda os arquivos do pacote (e não os de desenvolvimento)', () => {
    const lista = [...ler('sw.js').match(/const STATIC_ASSETS = \[([\s\S]*?)\n\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
    for (const f of ['./', './index.html', './js/nucleo.min.js', './js/app.min.js', './js/pwa.min.js', './libs/three.min.js', './libs/OrbitControls.js', './css/app.css']) assert.ok(lista.includes(f), f);
    assert.ok(!lista.some(f => /\.(py|bat)$|js\/app\/|LEIA-ME/.test(f)), lista.join(' '));
});

test('pacote: a verificação recusa arquivo de desenvolvimento e referência quebrada', () => {
    fs.copyFileSync(path.join(raiz, 'package.json'), path.join(saida, 'package.json'));
    assert.throws(() => verificar(saida), /arquivo de desenvolvimento no pacote: package\.json/);
    fs.rmSync(path.join(saida, 'package.json'));
    fs.renameSync(path.join(saida, 'libs', 'three.min.js'), path.join(saida, 'three.tmp'));
    assert.throws(() => verificar(saida), /biblioteca sob demanda ausente: libs\/three\.min\.js/);
    fs.renameSync(path.join(saida, 'three.tmp'), path.join(saida, 'libs', 'three.min.js'));
    assert.doesNotThrow(() => verificar(saida));
});

test('pacote: minificação do HTML tira comentários e indentação, sem juntar palavras', () => {
    assert.equal(minificarHtml('<div>\n    <!-- nota -->\n    <b>a</b>\n    <i>b</i>   \n\n\n</div>'), '<div>\n<b>a</b>\n<i>b</i>\n</div>');
});
