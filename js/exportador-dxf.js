/* =============================================================================
   PRO-ELÉTRICA CAD — EXPORTADOR DXF (AutoCAD / LibreCAD / QCAD / DraftSight)
   -----------------------------------------------------------------------------
   Gera um DXF ASCII versão R12 (AC1009, o formato que todo programa de CAD lê)
   a partir de um modelo simples em METROS, sem acessar o DOM nem o estado do
   app. A montagem do modelo a partir do projeto fica em
   js/app/22-exportacoes.js.

   Modelo:
     { titulo, camadas: [{ nome, cor (ACI 1-255), tipoLinha }],
       entidades: [
         { tipo: 'linha',     camada, pts: [[x, y], [x, y]] },
         { tipo: 'polilinha', camada, pts: [[x, y], ...], fechada },
         { tipo: 'circulo',   camada, x, y, r },
         { tipo: 'texto',     camada, x, y, altura, texto, alinhar: 'esquerda' | 'centro' }
       ] }
   O eixo Y do modelo já é o do CAD (para cima).

   Texto: página de código Windows-1252 ($DWGCODEPAGE ANSI_1252), que cobre os
   acentos do português; outros caracteres vão como \U+XXXX (lido pelo AutoCAD).

   Uso no navegador:  window.ExportadorDXF.gerarBytes(modelo) → Uint8Array
   Uso no Node.js:    require('./js/exportador-dxf.js').gerar(modelo) → texto
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.ExportadorDXF = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const TIPOS_LINHA = {
        CONTINUOUS: { descricao: 'Solid line', elementos: [] },
        DASHED: { descricao: '__ __ __ __', elementos: [0.25, -0.125] },
        DASHDOT: { descricao: '__ . __ . __', elementos: [0.25, -0.0625, 0, -0.0625] }
    };

    /** Número com até 4 casas, sem notação científica nem "-0". */
    function num(v) {
        const n = Math.round((Number(v) || 0) * 10000) / 10000;
        return String(Object.is(n, -0) ? 0 : n);
    }

    /** Nome de camada aceito pelo R12: maiúsculas, letras, números, "-" e "_". */
    function nomeCamada(nome) {
        return String(nome || '0').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 31) || '0';
    }

    /** Texto de uma linha, sem quebras, com o que não couber em Windows-1252 como \U+XXXX. */
    function textoDxf(t) {
        return String(t == null ? '' : t).replace(/[\r\n]+/g, ' ').replace(/[^\u0000-ÿ–—‘’“”•…€]/gu,
            ch => '\\U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'));
    }

    /** Pares (código, valor) → linhas do DXF. */
    function pares(lista) {
        const linhas = [];
        for (let i = 0; i < lista.length; i += 2) linhas.push(String(lista[i]).padStart(3, ' '), String(lista[i + 1]));
        return linhas;
    }

    function extensao(entidades) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const usar = (x, y) => { if (isFinite(x) && isFinite(y)) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); } };
        entidades.forEach(e => {
            if (e.pts) e.pts.forEach(p => usar(p[0], p[1]));
            else if (e.tipo === 'circulo') { usar(e.x - e.r, e.y - e.r); usar(e.x + e.r, e.y + e.r); }
            else usar(e.x, e.y);
        });
        return isFinite(minX) ? { minX, minY, maxX, maxY } : { minX: 0, minY: 0, maxX: 10, maxY: 10 };
    }

    function entidadeDxf(e) {
        const c = nomeCamada(e.camada);
        if (e.tipo === 'linha') {
            const [a, b] = e.pts;
            return pares([0, 'LINE', 8, c, 10, num(a[0]), 20, num(a[1]), 30, 0, 11, num(b[0]), 21, num(b[1]), 31, 0]);
        }
        if (e.tipo === 'polilinha') {
            const linhas = pares([0, 'POLYLINE', 8, c, 66, 1, 10, 0, 20, 0, 30, 0, 70, e.fechada ? 1 : 0]);
            e.pts.forEach(p => linhas.push(...pares([0, 'VERTEX', 8, c, 10, num(p[0]), 20, num(p[1]), 30, 0])));
            linhas.push(...pares([0, 'SEQEND', 8, c]));
            return linhas;
        }
        if (e.tipo === 'circulo') return pares([0, 'CIRCLE', 8, c, 10, num(e.x), 20, num(e.y), 30, 0, 40, num(e.r)]);
        if (e.tipo === 'texto') {
            const base = [0, 'TEXT', 8, c, 10, num(e.x), 20, num(e.y), 30, 0, 40, num(e.altura || 0.2), 1, textoDxf(e.texto)];
            // centralizado: ponto de alinhamento (11/21) com justificação horizontal 1
            if (e.alinhar === 'centro') base.push(72, 1, 11, num(e.x), 21, num(e.y), 31, 0);
            return pares(base);
        }
        return [];
    }

    /** DXF completo (texto). */
    function gerar(modelo) {
        const m = modelo || {};
        const entidades = (m.entidades || []).filter(e => e && (e.pts ? e.pts.length >= 2 : isFinite(e.x)));
        const camadas = new Map();
        (m.camadas || []).forEach(cam => camadas.set(nomeCamada(cam.nome), cam));
        entidades.forEach(e => { const n = nomeCamada(e.camada); if (!camadas.has(n)) camadas.set(n, { nome: n, cor: 7 }); });
        const ext = extensao(entidades);

        const linhas = [];
        const add = lista => linhas.push(...pares(lista));
        // HEADER: versão R12, metros, página de código e extensão do desenho
        add([0, 'SECTION', 2, 'HEADER',
            9, '$ACADVER', 1, 'AC1009',
            9, '$DWGCODEPAGE', 3, 'ANSI_1252',
            9, '$INSUNITS', 70, 6,
            9, '$EXTMIN', 10, num(ext.minX), 20, num(ext.minY), 30, 0,
            9, '$EXTMAX', 10, num(ext.maxX), 20, num(ext.maxY), 30, 0,
            0, 'ENDSEC']);
        // TABLES: tipos de linha e camadas
        add([0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, Object.keys(TIPOS_LINHA).length]);
        Object.entries(TIPOS_LINHA).forEach(([nome, t]) => {
            const total = t.elementos.reduce((s, v) => s + Math.abs(v), 0);
            add([0, 'LTYPE', 2, nome, 70, 0, 3, t.descricao, 72, 65, 73, t.elementos.length, 40, num(total)]);
            t.elementos.forEach(v => add([49, num(v)]));
        });
        add([0, 'ENDTAB', 0, 'TABLE', 2, 'LAYER', 70, camadas.size + 1]);
        add([0, 'LAYER', 2, '0', 70, 0, 62, 7, 6, 'CONTINUOUS']);
        camadas.forEach((cam, nome) => {
            const tipo = TIPOS_LINHA[cam.tipoLinha] ? cam.tipoLinha : 'CONTINUOUS';
            add([0, 'LAYER', 2, nome, 70, 0, 62, Math.max(1, Math.min(255, Math.round(cam.cor || 7))), 6, tipo]);
        });
        add([0, 'ENDTAB', 0, 'ENDSEC']);
        // ENTITIES
        add([0, 'SECTION', 2, 'ENTITIES']);
        entidades.forEach(e => linhas.push(...entidadeDxf(e)));
        add([0, 'ENDSEC', 0, 'EOF']);
        return linhas.join('\r\n') + '\r\n';
    }

    // Windows-1252: os caracteres 0x80–0x9F usados pelo texto (traços, aspas, marcador, reticências, euro)
    const CP1252 = { 0x2013: 0x96, 0x2014: 0x97, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2026: 0x85, 0x20ac: 0x80 };

    /** DXF em bytes Windows-1252 (o que o arquivo .dxf deve conter). */
    function gerarBytes(modelo) {
        const texto = gerar(modelo);
        const bytes = new Uint8Array(texto.length);
        for (let i = 0; i < texto.length; i++) {
            const c = texto.charCodeAt(i);
            bytes[i] = c < 0x100 ? c : (CP1252[c] || 0x3f);
        }
        return bytes;
    }

    return Object.freeze({ gerar, gerarBytes, nomeCamada, textoDxf, TIPOS_LINHA });
});
