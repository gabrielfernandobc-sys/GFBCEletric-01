/* =============================================================================
   PRO-ELÉTRICA CAD — GERADOR DE DOCUMENTO WORD (.docx)
   -----------------------------------------------------------------------------
   Monta um .docx (Office Open XML) editável no Word, no LibreOffice e no Google
   Docs, sem biblioteca externa: o arquivo é um ZIP (sem compressão) com o XML
   do documento, os estilos, o rodapé com o número da página e, se houver, a
   imagem do logotipo. Sem acesso ao DOM nem ao estado do app (o memorial é
   montado em js/app/22-exportacoes.js).

   Documento:
     { titulo, autor, rodape, descricao (metadados), data (ISO, opcional), blocos: [
         { tipo: 'titulo', nivel: 0 (título do documento) | 1 | 2 | 3, texto },
         { tipo: 'paragrafo', texto | partes: [{ texto, negrito, italico }], alinhar: 'centro' | 'direita' | 'justificado', pequeno },
         { tipo: 'lista', itens: [texto | partes] },
         { tipo: 'tabela', cabecalho: [texto], linhas: [[texto | { texto, negrito, alinhar }]], larguras: [pesos] },
         { tipo: 'imagem', bytes: Uint8Array, formato: 'png' | 'jpeg', larguraCm, alturaCm, alinhar },
         { tipo: 'quebraPagina' }
     ] }

   Uso no navegador:  window.Docx.gerar(documento) → Uint8Array (conteúdo do .docx)
   Uso no Node.js:    require('./js/docx.js').gerar(documento)
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.Docx = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const NS_WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
    const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
    const NS_PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
    // A4 com margens de 2 cm (medidas em vigésimos de ponto)
    const PAGINA = { largura: 11906, altura: 16838, margem: 1134 };
    const LARGURA_UTIL = PAGINA.largura - 2 * PAGINA.margem;

    const utf8 = s => new TextEncoder().encode(String(s));

    // ---------------------------------------------------------------------
    // ZIP (método "armazenado", sem compressão)
    // ---------------------------------------------------------------------
    let tabelaCrc = null;
    function crc32(bytes) {
        if (!tabelaCrc) {
            tabelaCrc = new Uint32Array(256);
            for (let n = 0; n < 256; n++) {
                let c = n;
                for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
                tabelaCrc[n] = c >>> 0;
            }
        }
        let crc = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i++) crc = tabelaCrc[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
        return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    function dataDos(d) {
        const data = d instanceof Date && !isNaN(d) ? d : new Date();
        const hora = (data.getHours() << 11) | (data.getMinutes() << 5) | Math.floor(data.getSeconds() / 2);
        const dia = (Math.max(0, data.getFullYear() - 1980) << 9) | ((data.getMonth() + 1) << 5) | data.getDate();
        return { hora, dia };
    }

    /** ZIP com os arquivos dados ({ nome, dados: Uint8Array | texto }), na ordem dada. */
    function criarZip(arquivos, quando) {
        const { hora, dia } = dataDos(quando);
        const partes = [];
        const central = [];
        let deslocamento = 0;
        arquivos.forEach(arq => {
            const nome = utf8(arq.nome);
            const dados = typeof arq.dados === 'string' ? utf8(arq.dados) : arq.dados;
            const crc = crc32(dados);
            const local = new DataView(new ArrayBuffer(30));
            local.setUint32(0, 0x04034b50, true);
            local.setUint16(4, 20, true);
            local.setUint16(6, 0x0800, true);          // nomes em UTF-8
            local.setUint16(8, 0, true);               // armazenado
            local.setUint16(10, hora, true);
            local.setUint16(12, dia, true);
            local.setUint32(14, crc, true);
            local.setUint32(18, dados.length, true);
            local.setUint32(22, dados.length, true);
            local.setUint16(26, nome.length, true);
            local.setUint16(28, 0, true);
            partes.push(new Uint8Array(local.buffer), nome, dados);

            const cd = new DataView(new ArrayBuffer(46));
            cd.setUint32(0, 0x02014b50, true);
            cd.setUint16(4, 20, true);
            cd.setUint16(6, 20, true);
            cd.setUint16(8, 0x0800, true);
            cd.setUint16(10, 0, true);
            cd.setUint16(12, hora, true);
            cd.setUint16(14, dia, true);
            cd.setUint32(16, crc, true);
            cd.setUint32(20, dados.length, true);
            cd.setUint32(24, dados.length, true);
            cd.setUint16(28, nome.length, true);
            cd.setUint32(42, deslocamento, true);
            central.push(new Uint8Array(cd.buffer), nome);
            deslocamento += 30 + nome.length + dados.length;
        });
        const tamanhoCentral = central.reduce((s, p) => s + p.length, 0);
        const fim = new DataView(new ArrayBuffer(22));
        fim.setUint32(0, 0x06054b50, true);
        fim.setUint16(8, arquivos.length, true);
        fim.setUint16(10, arquivos.length, true);
        fim.setUint32(12, tamanhoCentral, true);
        fim.setUint32(16, deslocamento, true);
        const todas = [...partes, ...central, new Uint8Array(fim.buffer)];
        const saida = new Uint8Array(todas.reduce((s, p) => s + p.length, 0));
        let pos = 0;
        todas.forEach(p => { saida.set(p, pos); pos += p.length; });
        return saida;
    }

    // ---------------------------------------------------------------------
    // XML do documento
    // ---------------------------------------------------------------------
    /** Escapa o texto para XML e remove caracteres de controle que o Word recusa. */
    function xml(t) {
        return String(t == null ? '' : t)
            .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function run(parte, base) {
        const p = typeof parte === 'string' ? { texto: parte } : (parte || {});
        const props = [(p.negrito || (base && base.negrito)) ? '<w:b/>' : '', p.italico ? '<w:i/>' : '', base && base.pequeno ? '<w:sz w:val="16"/>' : ''].join('');
        // quebras de linha dentro do texto viram <w:br/>
        const pedacos = String(p.texto == null ? '' : p.texto).split('\n');
        const conteudo = pedacos.map((s, i) => (i ? '<w:br/>' : '') + `<w:t xml:space="preserve">${xml(s)}</w:t>`).join('');
        return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${conteudo}</w:r>`;
    }

    const JUSTIFICAR = { centro: 'center', direita: 'right', justificado: 'both', esquerda: 'left' };

    function paragrafo(partes, opcoes) {
        const op = opcoes || {};
        // a ordem dos elementos segue o esquema do Word (pStyle, keepNext, spacing, ind, jc)
        const pPr = [op.estilo ? `<w:pStyle w:val="${op.estilo}"/>` : '', op.manterComProximo ? '<w:keepNext/>' : '',
            op.espacoDepois != null ? `<w:spacing w:after="${op.espacoDepois}"/>` : '', op.recuo ? `<w:ind w:left="${op.recuo}" w:hanging="240"/>` : '',
            JUSTIFICAR[op.alinhar] ? `<w:jc w:val="${JUSTIFICAR[op.alinhar]}"/>` : ''].join('');
        const lista = Array.isArray(partes) ? partes : [partes];
        return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${lista.map(p => run(p, op)).join('')}</w:p>`;
    }

    function tabela(b) {
        const cab = b.cabecalho || [];
        const linhas = b.linhas || [];
        const ncol = Math.max(cab.length, ...linhas.map(l => l.length), 1);
        const pesos = Array.from({ length: ncol }, (_, i) => Math.max(0.1, Number((b.larguras || [])[i]) || 1));
        const soma = pesos.reduce((s, v) => s + v, 0);
        const larguras = pesos.map(p => Math.floor(LARGURA_UTIL * p / soma));
        const celula = (valor, i, cabecalho) => {
            const v = (valor && typeof valor === 'object') ? valor : { texto: valor };
            const sombra = cabecalho ? '<w:shd w:val="clear" w:color="auto" w:fill="E2E8F0"/>' : '';
            return `<w:tc><w:tcPr><w:tcW w:w="${larguras[i]}" w:type="dxa"/>${sombra}</w:tcPr>` +
                paragrafo([{ texto: v.texto == null ? '' : v.texto, negrito: cabecalho || v.negrito }], { alinhar: v.alinhar, espacoDepois: 0, pequeno: true }) + '</w:tc>';
        };
        const linhaXml = (valores, cabecalho) => `<w:tr>${cabecalho ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}` +
            Array.from({ length: ncol }, (_, i) => celula(valores[i], i, cabecalho)).join('') + '</w:tr>';
        return `<w:tbl><w:tblPr><w:tblStyle w:val="TabelaGrade"/><w:tblW w:w="${LARGURA_UTIL}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr>` +
            `<w:tblGrid>${larguras.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
            (cab.length ? linhaXml(cab, true) : '') + linhas.map(l => linhaXml(l, false)).join('') + '</w:tbl>' +
            paragrafo('', { espacoDepois: 0 });          // o Word exige um parágrafo depois da tabela
    }

    function imagem(b, idRel, idDesenho) {
        const cx = Math.round((Number(b.larguraCm) || 4) * 360000);
        const cy = Math.round((Number(b.alturaCm) || 2) * 360000);
        const desenho = `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>` +
            `<wp:docPr id="${idDesenho}" name="Imagem ${idDesenho}"/><a:graphic xmlns:a="${NS_A}"><a:graphicData uri="${NS_PIC}">` +
            `<pic:pic xmlns:pic="${NS_PIC}"><pic:nvPicPr><pic:cNvPr id="${idDesenho}" name="imagem${idDesenho}.${b.formato === 'jpeg' ? 'jpeg' : 'png'}"/><pic:cNvPicPr/></pic:nvPicPr>` +
            `<pic:blipFill><a:blip r:embed="${idRel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
            `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
            '</a:graphicData></a:graphic></wp:inline></w:drawing>';
        const jc = JUSTIFICAR[b.alinhar] ? `<w:pPr><w:jc w:val="${JUSTIFICAR[b.alinhar]}"/></w:pPr>` : '';
        return `<w:p>${jc}<w:r>${desenho}</w:r></w:p>`;
    }

    /** XML do corpo e a lista de imagens (cada uma com seu id de relação). */
    function corpoDocumento(blocos) {
        const imagens = [];
        const partes = (blocos || []).map(b => {
            if (!b) return '';
            switch (b.tipo) {
                case 'titulo': {
                    const nivel = Math.max(0, Math.min(3, Number(b.nivel) || 0));
                    return paragrafo(b.texto, { estilo: nivel === 0 ? 'Title' : `Heading${nivel}`, manterComProximo: true, alinhar: b.alinhar });
                }
                case 'paragrafo': return paragrafo(b.partes || [{ texto: b.texto }], { alinhar: b.alinhar, pequeno: b.pequeno });
                case 'lista': return (b.itens || []).map(item => paragrafo([{ texto: '• ' }, ...(Array.isArray(item) ? item : [{ texto: item }])], { recuo: 360 })).join('');
                case 'tabela': return tabela(b);
                case 'imagem': {
                    if (!b.bytes || !b.bytes.length) return '';
                    const id = `rIdImg${imagens.length + 1}`;
                    imagens.push({ id, bytes: b.bytes, formato: b.formato === 'jpeg' ? 'jpeg' : 'png' });
                    return imagem(b, id, imagens.length);
                }
                case 'quebraPagina': return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
                default: return '';
            }
        });
        return { xml: partes.join(''), imagens };
    }

    function documentoXml(doc, corpo) {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            `<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="${NS_WP}"><w:body>${corpo}` +
            `<w:sectPr><w:footerReference w:type="default" r:id="rIdRodape"/><w:pgSz w:w="${PAGINA.largura}" w:h="${PAGINA.altura}"/>` +
            `<w:pgMar w:top="${PAGINA.margem}" w:right="${PAGINA.margem}" w:bottom="${PAGINA.margem}" w:left="${PAGINA.margem}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>` +
            '</w:body></w:document>';
    }

    function rodapeXml(texto) {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            `<w:ftr xmlns:w="${NS_W}" xmlns:r="${NS_R}"><w:p><w:pPr><w:jc w:val="center"/></w:pPr>` +
            `<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">${xml(texto ? texto + ' — ' : '')}página </w:t></w:r>` +
            '<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>' +
            '<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r>' +
            '<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>';
    }

    const ESTILOS_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        `<w:styles xmlns:w="${NS_W}">` +
        '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault>' +
        '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:i/><w:sz w:val="20"/></w:rPr></w:style>' +
        '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
        '<w:style w:type="table" w:styleId="TabelaGrade"><w:name w:val="Tabela em grade"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>' +
        ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(l => `<w:${l} w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/>`).join('') +
        '</w:tblBorders><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
        '</w:styles>';

    /** .docx completo (bytes). */
    function gerar(doc) {
        const d = doc || {};
        const { xml: corpo, imagens } = corpoDocumento(d.blocos);
        const quando = d.data ? new Date(d.data) : new Date();
        const iso = (isNaN(quando) ? new Date() : quando).toISOString().replace(/\.\d+Z$/, 'Z');
        const tipos = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
            '<Default Extension="xml" ContentType="application/xml"/>' +
            '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>' +
            '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
            '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
            '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
            '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
            '</Types>';
        const relsRaiz = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
            '</Relationships>';
        const relsDoc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            '<Relationship Id="rIdEstilos" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
            '<Relationship Id="rIdRodape" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
            imagens.map((img, i) => `<Relationship Id="${img.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/imagem${i + 1}.${img.formato}"/>`).join('') +
            '</Relationships>';
        const core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
            'xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
            `<dc:title>${xml(d.titulo || '')}</dc:title><dc:creator>${xml(d.autor || '')}</dc:creator>${d.descricao ? `<dc:description>${xml(d.descricao)}</dc:description>` : ''}<dc:language>pt-BR</dc:language>` +
            `<dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified>` +
            '</cp:coreProperties>';
        return criarZip([
            { nome: '[Content_Types].xml', dados: tipos },
            { nome: '_rels/.rels', dados: relsRaiz },
            { nome: 'docProps/core.xml', dados: core },
            { nome: 'word/_rels/document.xml.rels', dados: relsDoc },
            { nome: 'word/document.xml', dados: documentoXml(d, corpo) },
            { nome: 'word/styles.xml', dados: ESTILOS_XML },
            { nome: 'word/footer1.xml', dados: rodapeXml(d.rodape) },
            ...imagens.map((img, i) => ({ nome: `word/media/imagem${i + 1}.${img.formato}`, dados: img.bytes }))
        ], quando);
    }

    /** Bytes de uma imagem em data URL (data:image/png;base64,...) → { bytes, formato } ou null. */
    function imagemDeDataUrl(dataUrl) {
        const m = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl || ''));
        if (!m) return null;
        const bin = typeof atob === 'function' ? atob(m[2].replace(/\s+/g, '')) : Buffer.from(m[2], 'base64').toString('binary');
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return { bytes, formato: m[1] === 'png' ? 'png' : 'jpeg' };
    }

    return Object.freeze({ MIME_DOCX, gerar, criarZip, crc32, xml, corpoDocumento, imagemDeDataUrl, LARGURA_UTIL });
});
