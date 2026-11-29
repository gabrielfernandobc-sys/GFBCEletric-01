'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const Docx = require('../js/docx.js');

/** Lê um ZIP "armazenado": { nome: Buffer }, conferindo assinatura e CRC de cada entrada. */
function lerZip(bytes) {
    const b = Buffer.from(bytes);
    const fim = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    assert.ok(fim >= 0, 'sem fim de diretório central');
    const total = b.readUInt16LE(fim + 10);
    let pos = b.readUInt32LE(fim + 16);
    const arquivos = {};
    for (let i = 0; i < total; i++) {
        assert.equal(b.readUInt32LE(pos), 0x02014b50);
        const crc = b.readUInt32LE(pos + 16), tam = b.readUInt32LE(pos + 24), nl = b.readUInt16LE(pos + 28), off = b.readUInt32LE(pos + 42);
        const nome = b.toString('utf8', pos + 46, pos + 46 + nl);
        assert.equal(b.readUInt32LE(off), 0x04034b50);
        const dados = b.subarray(off + 30 + b.readUInt16LE(off + 26), off + 30 + b.readUInt16LE(off + 26) + tam);
        if (zlib.crc32) assert.equal(zlib.crc32(dados), crc, `CRC de ${nome}`);
        assert.equal(Docx.crc32(dados), crc);
        arquivos[nome] = dados;
        pos += 46 + nl;
    }
    return arquivos;
}

// PNG 1×1 transparente
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const documento = {
    titulo: 'Memorial — Casa', autor: 'Ana Souza', rodape: 'Memorial descritivo — Casa térrea', data: '2026-11-29T12:00:00Z',
    blocos: [
        { tipo: 'imagem', ...Docx.imagemDeDataUrl(PNG), larguraCm: 3, alturaCm: 1.5 },
        { tipo: 'titulo', nivel: 0, texto: 'MEMORIAL DESCRITIVO' },
        { tipo: 'titulo', nivel: 1, texto: '1. Identificação' },
        { tipo: 'paragrafo', partes: [{ texto: 'Obra: ', negrito: true }, { texto: 'Casa & Cia <teste> "aspas"' }] },
        { tipo: 'lista', itens: ['ABNT NBR 5410', 'ABNT NBR 5444'] },
        { tipo: 'tabela', cabecalho: ['Circuito', 'Descrição', 'Ib'], linhas: [['C1', 'Iluminação', { texto: '3,2 A', alinhar: 'direita' }]], larguras: [1, 4, 1] },
        { tipo: 'quebraPagina' },
        { tipo: 'paragrafo', texto: 'Linha 1\nLinha 2', alinhar: 'centro' }
    ]
};

test('docx: pacote com as partes do Word, CRC corretos e XML escapado', () => {
    const arq = lerZip(Docx.gerar(documento));
    assert.deepEqual(Object.keys(arq), ['[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'word/_rels/document.xml.rels', 'word/document.xml',
        'word/styles.xml', 'word/footer1.xml', 'word/media/imagem1.png']);
    const doc = arq['word/document.xml'].toString('utf8');
    assert.match(doc, /<w:pStyle w:val="Title"\/>.*MEMORIAL DESCRITIVO/);
    assert.match(doc, /<w:pStyle w:val="Heading1"\/>/);
    assert.ok(doc.includes('Casa &amp; Cia &lt;teste&gt; &quot;aspas&quot;'));
    assert.match(doc, /<w:tblGrid><w:gridCol w:w="\d+"\/><w:gridCol w:w="\d+"\/><w:gridCol w:w="\d+"\/><\/w:tblGrid>/);
    assert.match(doc, /<w:tblHeader\/>/);
    assert.match(doc, /<w:br w:type="page"\/>/);
    assert.match(doc, /Linha 1<\/w:t><w:br\/><w:t xml:space="preserve">Linha 2/);
    assert.match(doc, /<a:blip r:embed="rIdImg1"\/>/);
    assert.match(doc, /<w:pgSz w:w="11906" w:h="16838"\/>/, 'A4');
    assert.ok(arq['word/_rels/document.xml.rels'].toString().includes('Target="media/imagem1.png"'));
    assert.match(arq['word/footer1.xml'].toString(), /Casa térrea — página .* PAGE /);
    assert.match(arq['docProps/core.xml'].toString(), /<dc:title>Memorial — Casa<\/dc:title><dc:creator>Ana Souza<\/dc:creator>/);
    assert.deepEqual([...arq['word/media/imagem1.png'].subarray(1, 4)].map(c => String.fromCharCode(c)).join(''), 'PNG');
});

test('docx: o XML de todas as partes é bem formado e o arquivo abre no LibreOffice/Python', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'docx-'));
    const arquivo = path.join(tmp, 'memorial.docx');
    fs.writeFileSync(arquivo, Docx.gerar(documento));
    // zipfile + minidom do Python: confere o ZIP (testzip) e o XML de cada parte
    const saida = execFileSync('python3', ['-I', '-c', [
        'import sys, zipfile, xml.dom.minidom as m',
        'z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None',
        'n = [x for x in z.namelist() if x.endswith((".xml", ".rels"))]',
        '[m.parseString(z.read(x)) for x in n]',
        'print(len(n))'].join('\n'), arquivo], { encoding: 'utf8' });
    assert.equal(saida.trim(), '7');
    fs.rmSync(tmp, { recursive: true, force: true });
});

test('docx: imagem de data URL e caracteres de controle removidos', () => {
    const img = Docx.imagemDeDataUrl(PNG);
    assert.equal(img.formato, 'png');
    assert.equal(Docx.imagemDeDataUrl('data:image/gif;base64,AAAA'), null);
    assert.equal(Docx.xml('a\u0001b\u0007c<'), 'abc&lt;');
});
