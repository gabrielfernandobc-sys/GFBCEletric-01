'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { construir, verificar, minificarHtml, nomesGlobaisChamadosNoHtml, cabecalhoCopyright, PROIBIDOS } = require('../scripts/construir-pacote.js');
const Produto = require('../js/produto.js');

const raiz = path.join(__dirname, '..');
const saida = fs.mkdtempSync(path.join(os.tmpdir(), 'proeletrica-pacote-'));
const saidaOfuscada = fs.mkdtempSync(path.join(os.tmpdir(), 'proeletrica-ofuscado-'));
let r;
test.before(() => { r = construir(saida); });
test.after(() => { fs.rmSync(saida, { recursive: true, force: true }); fs.rmSync(saidaOfuscada, { recursive: true, force: true }); });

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

/** Confere os pacotes de scripts de uma pasta: sintaxe, copyright no topo e as funções dos onclick. */
function conferirPacotesDeScripts(pasta) {
    const lerDe = rel => fs.readFileSync(path.join(pasta, rel), 'utf8');
    const codigo = ['js/nucleo.min.js', 'js/app.min.js', 'js/pwa.min.js'].map(f => {
        const c = lerDe(f);
        new vm.Script(c, { filename: f });
        assert.ok(c.startsWith(cabecalhoCopyright()), `${f}: sem a linha de copyright no topo`);
        assert.ok(c.includes(Produto.COPYRIGHT));
        return c;
    }).join('\n');
    new vm.Script(lerDe('sw.js'), { filename: 'sw.js' });
    // a mesma lista usada pelo build para preservar os nomes na ofuscação
    const nomes = nomesGlobaisChamadosNoHtml();
    assert.ok(nomes.length > 150, `só ${nomes.length} funções encontradas nos onclick`);
    const declarado = n => new RegExp(`function\\s+${escapar(n)}\\s*\\(|(?:const|let|var)\\s+${escapar(n)}\\s*=|[\\s,;{(]${escapar(n)}=|window\\.${escapar(n)}\\s*=`).test(codigo);
    assert.deepEqual(nomes.filter(n => !declarado(n)), [], 'funções renomeadas ou perdidas no pacote');
    return codigo;
}

test('pacote: pacotes de scripts válidos, com copyright e com todas as funções que o HTML chama em onclick', () => {
    conferirPacotesDeScripts(saida);
});

test('pacote ofuscado: app e núcleo ofuscados, nomes globais preservados, sem source map e sem chave privada', () => {
    const ro = construir(saidaOfuscada, { ofuscar: true });
    assert.equal(ro.ofuscado, true);
    const codigo = conferirPacotesDeScripts(saidaOfuscada);
    const app = fs.readFileSync(path.join(saidaOfuscada, 'js', 'app.min.js'), 'utf8');
    assert.match(app, /_a\$[A-Za-z0-9]+/, 'auxiliares do ofuscador com o prefixo do app');
    assert.doesNotMatch(app, /function gerarPranchasImpressao\(\)\{const [a-z]+=document\.getElementById\("modalImpressaoPDF"\)/, 'textos do app deveriam ir para a tabela de strings');
    assert.doesNotMatch(codigo, /sourceMappingURL/);
    assert.equal(fs.existsSync(path.join(saidaOfuscada, 'js', 'app.min.js.map')), false);
    assert.doesNotMatch(codigo, /BEGIN (EC )?PRIVATE KEY/);
    assert.ok(fs.readFileSync(path.join(saidaOfuscada, 'LICENCA.txt'), 'utf8').includes(Produto.COPYRIGHT));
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

test('pacote: sem o servidor de ativação e com aviso quando a ativação online está configurada pela metade', () => {
    const { avisoAtivacao } = require('../scripts/construir-pacote.js');
    assert.ok(PROIBIDOS.includes('servidor_ativacao') && PROIBIDOS.includes('normas'));
    assert.ok(!r.arquivos.some(f => f.startsWith('normas/')));
    assert.ok(!r.arquivos.some(f => f.startsWith('servidor_ativacao/')));
    const L = (ativacao, licenca) => ({ ativacaoConfigurada: () => ativacao, chavePublicaConfigurada: () => licenca });
    const P = url => ({ servidorAtivacao: () => url });
    assert.equal(avisoAtivacao(L(false, true), P(null)), null, 'sem ativação online: nada a avisar');
    assert.equal(avisoAtivacao(L(true, true), P('https://ativacao.exemplo.com.br')), null);
    assert.match(avisoAtivacao(L(true, true), P(null)), /falta SERVIDOR_ATIVACAO/);
    assert.match(avisoAtivacao(L(false, true), P('https://ativacao.exemplo.com.br')), /criar-chaves-ativacao/);
    assert.match(avisoAtivacao(L(true, true), P('http://ativacao.exemplo.com.br')), /HTTPS/);
    assert.equal(avisoAtivacao(L(true, true), P('http://localhost:8787')), null);
    assert.match(avisoAtivacao(L(true, false), P('https://ativacao.exemplo.com.br')), /chave pública das licenças/);
});
