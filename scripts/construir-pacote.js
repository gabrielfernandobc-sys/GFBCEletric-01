/* =============================================================================
   PACOTE DE DISTRIBUIÇÃO — npm run build:dist  [-- --saida <pasta>]
   -----------------------------------------------------------------------------
   Monta em dist/ (ou na pasta indicada) só o que o app precisa para rodar,
   sem testes, scripts de desenvolvimento, package.json, configurações, a suíte
   Python nem node_modules:
     - js/nucleo.min.js: os módulos do <head> (cálculo NBR 5410, armazenamento,
       termos, produto...) juntos e minificados, na mesma ordem do index.html;
     - js/app.min.js:    js/app/01..20 juntos e minificados, na mesma ordem;
     - js/pwa.min.js, css/app.css minificado, index.html sem indentação e sem
       comentários;
     - libs/ (three.js, OrbitControls, SheetJS, Font Awesome) e licenças de terceiros;
     - sw.js com a lista de arquivos do pacote (uso sem internet);
     - servidor local (iniciar_servidor.bat + servidor_local.py) e LEIA-ME.txt.
   Os scripts continuam "clássicos" (escopo global compartilhado): o esbuild só
   minifica, sem renomear funções e variáveis globais que o HTML chama em
   onclick="...". No fim confere que todo arquivo citado existe no pacote.
   ============================================================================= */
'use strict';
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const RAIZ = path.join(__dirname, '..');
const Produto = require(path.join(RAIZ, 'js', 'produto.js'));
const { fontesLocais } = require(path.join(RAIZ, 'js', 'bibliotecas.js'));

/** Arquivos e pastas do repositório que nunca entram no pacote (conferido no fim). */
const PROIBIDOS = ['package.json', 'package-lock.json', 'tailwind.config.js', 'css/tailwind.src.css', 'relatorio_testes.html',
    'suite_testes_pro_eletrica.py', 'executar_testes.bat', 'testes', 'scripts', 'node_modules', '.github', '.git', 'projetos', 'js/app'];

/** Copiados como estão (além das fontes locais de js/bibliotecas.js e das fontes do Font Awesome). */
const COPIADOS = ['manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'css/tailwind.css',
    'libs/LICENSE-three.txt', 'libs/LICENSE-sheetjs.txt', 'libs/LICENCAS-TERCEIROS.txt', 'libs/fontawesome/css/all.min.css', 'libs/fontawesome/LICENSE.txt',
    'servidor_local.py', 'iniciar_servidor.bat', 'iniciar_servidor_rede.bat'];

/** Fora do cache do service worker (não são usados pelo navegador). */
const FORA_DO_CACHE = /\.(py|bat)$|^LEIA-ME\.txt$/;

function lerTexto(rel) { return fs.readFileSync(path.join(RAIZ, rel), 'utf8'); }

function gravar(saida, rel, conteudo) {
    const destino = path.join(saida, rel);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, conteudo);
}

function copiar(saida, rel) {
    const destino = path.join(saida, rel);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.copyFileSync(path.join(RAIZ, rel), destino);
}

function listarArquivos(pasta, base = pasta) {
    return fs.readdirSync(pasta, { withFileTypes: true }).flatMap(d => {
        const p = path.join(pasta, d.name);
        return d.isDirectory() ? listarArquivos(p, base) : [path.relative(base, p).split(path.sep).join('/')];
    }).sort();
}

/** Junta os scripts (cada um termina com ";\n", como se fossem tags separadas) e minifica. */
function juntarEMinificar(arquivos, rotulo) {
    const fonte = arquivos.map(rel => `/* ${rel} */\n${lerTexto(rel)}\n;\n`).join('');
    const r = esbuild.transformSync(fonte, { minify: true, charset: 'utf8', legalComments: 'none', target: 'es2020', sourcefile: rotulo });
    return `/* ${Produto.NOME} ${Produto.VERSAO_APP} — ${rotulo}: ${arquivos.length} arquivo(s) de ${arquivos.join(', ')} */\n${r.code}`;
}

/** Remove comentários HTML, indentação e linhas vazias (o espaço entre as tags continua: o navegador o reduz a um). */
function minificarHtml(html) {
    return html
        .replace(/<!--(?!\[if)[\s\S]*?-->/g, '')
        .replace(/^[ \t]+/gm, '')
        .replace(/[ \t]+$/gm, '')
        .replace(/\n{2,}/g, '\n');
}

/**
 * Troca as tags <script src> de cada grupo por uma só, a do pacote. `grupo(src)` devolve o nome do
 * pacote do script (ou null para manter a tag como está).
 */
function trocarScripts(html, grupo) {
    const vistos = new Set();
    const usados = {};
    const novo = html.replace(/[ \t]*<script src="([^"]+)"><\/script>\n?/g, (tag, src) => {
        const pacote = grupo(src);
        if (!pacote) return tag;
        (usados[pacote] = usados[pacote] || []).push(src);
        if (vistos.has(pacote)) return '';
        vistos.add(pacote);
        return `<script src="${pacote}"></script>\n`;
    });
    return { html: novo, usados };
}

function construir(saida) {
    fs.rmSync(saida, { recursive: true, force: true });
    fs.mkdirSync(saida, { recursive: true });

    // 1) index.html: scripts agrupados em pacotes
    const original = lerTexto('index.html');
    const fimHead = original.indexOf('</head>');
    const grupo = (src, posicao) => {
        if (/^https?:/.test(src)) return null;
        if (src.startsWith('js/app/')) return 'js/app.min.js';
        if (src === 'js/pwa.js') return 'js/pwa.min.js';
        return posicao < fimHead ? 'js/nucleo.min.js' : null;
    };
    // a posição da tag decide se o script é do <head> (vai para o núcleo)
    const posicoes = new Map();
    original.replace(/<script src="([^"]+)"><\/script>/g, (tag, src, pos) => { posicoes.set(src, pos); return tag; });
    const { html, usados } = trocarScripts(original, src => grupo(src, posicoes.get(src)));
    const semReferencia = [...posicoes.keys()].filter(src => !/^https?:/.test(src) && !Object.values(usados).some(l => l.includes(src)));
    if (semReferencia.length) throw new Error(`scripts sem pacote: ${semReferencia.join(', ')}`);
    gravar(saida, 'index.html', minificarHtml(html));

    // 2) pacotes de scripts e CSS
    Object.entries(usados).forEach(([pacote, arquivos]) => gravar(saida, pacote, juntarEMinificar(arquivos, pacote)));
    gravar(saida, 'css/app.css', esbuild.transformSync(lerTexto('css/app.css'), { loader: 'css', minify: true, charset: 'utf8' }).code);

    // 3) arquivos copiados como estão
    const fontesFA = fs.readdirSync(path.join(RAIZ, 'libs', 'fontawesome', 'webfonts')).filter(f => f.endsWith('.woff2')).map(f => `libs/fontawesome/webfonts/${f}`);
    [...new Set([...COPIADOS, ...fontesLocais(), ...fontesFA])].forEach(rel => copiar(saida, rel));
    gravar(saida, 'LEIA-ME.txt', textoLeiaMe());

    // 4) service worker com os arquivos do pacote
    const arquivos = listarArquivos(saida);
    const cache = ['./', ...arquivos.filter(f => !FORA_DO_CACHE.test(f)).map(f => `./${f}`)];
    const sw = lerTexto('sw.js');
    const listaSw = /const STATIC_ASSETS = \[[\s\S]*?\n\];/;
    if (!listaSw.test(sw)) throw new Error('sw.js: lista STATIC_ASSETS não encontrada');
    gravar(saida, 'sw.js', sw.replace(listaSw, `const STATIC_ASSETS = [\n${cache.map(f => `  '${f}'`).join(',\n')}\n];`));

    const verificacao = verificar(saida);
    return Object.assign({ saida, pacotes: usados }, verificacao);
}

/** Confere o pacote: arquivos citados existem, nada de desenvolvimento entrou. Lança erro na falha. */
function verificar(saida) {
    const arquivos = listarArquivos(saida);
    const existe = rel => arquivos.includes(rel.replace(/^\.\//, '').replace(/[?#].*$/, ''));
    const problemas = [];
    const html = fs.readFileSync(path.join(saida, 'index.html'), 'utf8');
    for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
        const ref = m[1];
        if (/^(https?:|data:|#|mailto:|javascript:)/.test(ref) || ref.includes('${')) continue;
        if (!existe(ref)) problemas.push(`index.html cita ${ref}, que não está no pacote`);
    }
    const sw = fs.readFileSync(path.join(saida, 'sw.js'), 'utf8');
    const lista = (sw.match(/const STATIC_ASSETS = \[([\s\S]*?)\n\];/) || [])[1] || '';
    for (const m of lista.matchAll(/'([^']+)'/g)) if (m[1] !== './' && !existe(m[1])) problemas.push(`sw.js guarda ${m[1]}, que não está no pacote`);
    fontesLocais().forEach(f => { if (!existe(f)) problemas.push(`biblioteca sob demanda ausente: ${f}`); });
    Produto.LICENCAS.forEach(l => { if (!existe(l.arquivo)) problemas.push(`licença ausente: ${l.arquivo}`); });
    PROIBIDOS.forEach(p => { if (arquivos.some(f => f === p || f.startsWith(p + '/'))) problemas.push(`arquivo de desenvolvimento no pacote: ${p}`); });
    if (problemas.length) throw new Error(`pacote inválido:\n- ${problemas.join('\n- ')}`);
    const tamanho = arquivos.reduce((s, f) => s + fs.statSync(path.join(saida, f)).size, 0);
    return { arquivos, tamanho };
}

function textoLeiaMe() {
    const linhas = [
        `${Produto.NOME} — versão ${Produto.VERSAO_APP} (${Produto.DATA_VERSAO.split('-').reverse().join('/')})`,
        '',
        'COMO ABRIR',
        '  Windows: dê dois cliques em iniciar_servidor.bat (precisa do Python 3 instalado) e',
        '  abra no navegador o endereço mostrado na janela (normalmente http://localhost:8080).',
        '  Com o servidor, os projetos também podem ser salvos na pasta "projetos", ao lado',
        '  destes arquivos.',
        '  Celular ou tablet na mesma rede: use iniciar_servidor_rede.bat e digite no aparelho',
        '  o endereço e o PIN mostrados na janela do servidor.',
        '  Sem o servidor, o app também pode ser publicado em qualquer hospedagem de site',
        '  estático (HTTPS) e instalado como aplicativo pelo navegador.',
        '',
        'ONDE FICAM OS PROJETOS',
        '  No banco de dados do navegador (IndexedDB) deste computador. Limpar os dados do',
        '  navegador apaga os projetos: guarde cópias (.proeletrica) com o botão "Baixar Arquivo',
        '  do Projeto" da aba Arquivos.',
        '',
        'RESPONSABILIDADE TÉCNICA',
        '  O app é uma ferramenta de apoio. O projeto precisa de um profissional habilitado',
        '  (CREA, CFT ou CRT) e da ART/TRT. Leia os termos de uso no próprio app.',
        '',
        'SUPORTE',
        '  Menu Arquivo > Sobre, licenças e suporte: versão, licenças e o relatório de problema.',
        ...(Produto.CONTATO_SUPORTE.email ? [`  E-mail: ${Produto.CONTATO_SUPORTE.email}`] : []),
        ...(Produto.CONTATO_SUPORTE.site ? [`  Site: ${Produto.CONTATO_SUPORTE.site}`] : []),
        '',
        'LICENÇAS DE TERCEIROS',
        '  libs/LICENCAS-TERCEIROS.txt, libs/LICENSE-three.txt, libs/LICENSE-sheetjs.txt e',
        '  libs/fontawesome/LICENSE.txt.',
        ''
    ];
    return linhas.join('\r\n');
}

if (require.main === module) {
    const i = process.argv.indexOf('--saida');
    const saida = path.resolve(RAIZ, i > 0 ? process.argv[i + 1] : 'dist');
    const r = construir(saida);
    const kb = b => `${(b / 1024).toFixed(0)} KB`;
    const tam = rel => kb(fs.statSync(path.join(saida, rel)).size);
    console.log(`Pacote ${Produto.VERSAO_APP} em ${path.relative(RAIZ, saida) || '.'}: ${r.arquivos.length} arquivos, ${kb(r.tamanho)}`);
    Object.entries(r.pacotes).forEach(([p, l]) => console.log(`  ${p}: ${l.length} scripts → ${tam(p)}`));
    console.log(`  index.html: ${tam('index.html')} (original ${kb(fs.statSync(path.join(RAIZ, 'index.html')).size)})`);
}

module.exports = { construir, verificar, minificarHtml, PROIBIDOS };
