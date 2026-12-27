/* PRO-ELÉTRICA CAD — 22-exportacoes.js
   Exportações para outros programas:
     - Planta em DXF (AutoCAD, LibreCAD, QCAD...), em metros, com uma camada por elemento
       (paredes, nomes dos ambientes, pontos por tipo, quadro, eletrodutos, alimentador) e os
       pavimentos lado a lado. Gerador puro: js/exportador-dxf.js.
     - Memorial descritivo e de cálculo em Word (.docx) editável, com o logotipo e os dados do
       escritório. Gerador puro: js/docx.js.
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */

        /** Nome de arquivo a partir do nome da obra (sem acentos e símbolos). */
        function nomeArquivoObra(prefixo, extensao) {
            const obra = String((state.projetoAtual && state.projetoAtual.nome) || 'projeto').normalize('NFD').replace(/[̀-ͯ]/g, '')
                .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'projeto';
            return `${prefixo ? prefixo + '_' : ''}${obra}.${extensao}`;
        }

        function baixarBytes(bytes, nome, tipo) {
            const blob = new Blob([bytes], { type: tipo });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = nome;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }

        // ---------------------------------------------------------------------
        // DXF
        // ---------------------------------------------------------------------
        const CAMADAS_DXF = [
            { nome: 'LOTE', cor: 3, tipoLinha: 'DASHDOT' },
            { nome: 'PAREDES', cor: 7 },
            { nome: 'TEXTO-AMBIENTES', cor: 7 },
            { nome: 'PONTOS-ILUMINACAO', cor: 2 },
            { nome: 'PONTOS-INTERRUPTORES', cor: 6 },
            { nome: 'PONTOS-TUG', cor: 3 },
            { nome: 'PONTOS-TUE', cor: 5 },
            { nome: 'TEXTO-PONTOS', cor: 8 },
            { nome: 'QUADRO', cor: 1 },
            // ABNT NBR 5444: eletroduto no teto/parede em linha contínua; no piso, tracejada
            { nome: 'ELETRODUTOS-TETO', cor: 4 },
            { nome: 'ELETRODUTOS-PISO', cor: 4, tipoLinha: 'DASHED' },
            { nome: 'ALIMENTADOR', cor: 30 },
            { nome: 'CARIMBO', cor: 7 }
        ];

        /** Modelo do desenho (metros, eixo Y para cima) com todos os pavimentos lado a lado. */
        function modeloDxfProjeto() {
            const esc = Number(state.escala) || 40;
            const entidades = [];
            const fmt = (v, d = 1) => Number(v).toFixed(d).replace('.', ',');
            const pavimentos = (state.pavimentos || []).filter(p => (state.comodos || []).some(c => c.pavimentoId === p.id));
            let deslocamento = 0;
            let primeiro = null;

            pavimentos.forEach((pav, ip) => {
                const comodos = state.comodos.filter(c => c.pavimentoId === pav.id);
                const pontos = (state.pontosEletricos || []).filter(p => (p.pavimentoId || 'terreo') === pav.id);
                const ehTerreo = ip === 0;
                // extensão do pavimento em px (cômodos, pontos e, no primeiro, lote, quadro e entrada)
                const caixas = comodos.map(c => [c.x, c.y, c.x + c.largura * esc, c.y + c.comprimento * esc]);
                pontos.forEach(p => caixas.push([p.x, p.y, p.x, p.y]));
                const t = state.terreno;
                if (ehTerreo && t && t.ativo) caixas.push([t.x, t.y, t.x + t.largura * esc, t.y + t.comprimento * esc]);
                if (ehTerreo && state.alimentacaoExterna) { const a = state.alimentacaoExterna; caixas.push([a.x, a.y, a.x + a.w, a.y + a.h]); }
                const minX = Math.min(...caixas.map(c => c[0])), minY = Math.min(...caixas.map(c => c[1]));
                const maxX = Math.max(...caixas.map(c => c[2])), maxY = Math.max(...caixas.map(c => c[3]));
                // px → metros, com o pavimento começando em x = deslocamento e y = 0 (topo), Y para cima
                const X = px => deslocamento + (px - minX) / esc;
                const Y = py => -(py - minY) / esc;
                const pt = (px, py) => [X(px), Y(py)];
                const ret = (px, py, w, h) => [pt(px, py), pt(px + w, py), pt(px + w, py + h), pt(px, py + h)];

                if (ehTerreo && t && t.ativo) entidades.push({ tipo: 'polilinha', camada: 'LOTE', pts: ret(t.x, t.y, t.largura * esc, t.comprimento * esc), fechada: true });
                comodos.forEach(c => {
                    const w = c.largura * esc, h = c.comprimento * esc;
                    entidades.push({ tipo: 'polilinha', camada: 'PAREDES', pts: ret(c.x, c.y, w, h), fechada: true });
                    entidades.push({ tipo: 'texto', camada: 'TEXTO-AMBIENTES', x: X(c.x + w / 2), y: Y(c.y + h / 2) + 0.05, altura: 0.22, texto: String(c.nome || '').toUpperCase(), alinhar: 'centro' });
                    entidades.push({ tipo: 'texto', camada: 'TEXTO-AMBIENTES', x: X(c.x + w / 2), y: Y(c.y + h / 2) - 0.25, altura: 0.15, texto: `${fmt(c.area || c.largura * c.comprimento, 2)} m²`, alinhar: 'centro' });
                });

                // eletrodutos (o mesmo traçado da aba Instalações)
                const passagemPiso = pav.tipoPassagemCabos === 'chao';
                obterCabosVirtuaisInstalacoes(Object.assign({}, state, { pavimentoAtivoId: pav.id })).forEach(cabo => {
                    if (!cabo.pts || cabo.pts.length < 2) return;
                    const camada = cabo.tipo === 'alimentador' ? 'ALIMENTADOR' : (passagemPiso ? 'ELETRODUTOS-PISO' : 'ELETRODUTOS-TETO');
                    entidades.push({ tipo: 'polilinha', camada, pts: cabo.pts.map(p => pt(p.x, p.y)), fechada: false });
                });

                // pontos: símbolos simples e a potência
                pontos.forEach(p => {
                    const [x, y] = pt(p.x, p.y);
                    if (p.tipo === 'ILUM') {
                        entidades.push({ tipo: 'circulo', camada: 'PONTOS-ILUMINACAO', x, y, r: 0.18 });
                        entidades.push({ tipo: 'linha', camada: 'PONTOS-ILUMINACAO', pts: [[x - 0.13, y - 0.13], [x + 0.13, y + 0.13]] });
                        entidades.push({ tipo: 'linha', camada: 'PONTOS-ILUMINACAO', pts: [[x - 0.13, y + 0.13], [x + 0.13, y - 0.13]] });
                        if (p.pot) entidades.push({ tipo: 'texto', camada: 'TEXTO-PONTOS', x: x + 0.22, y: y + 0.1, altura: 0.1, texto: `${p.pot} W` });
                    } else if (p.tipo === 'INTERRUPTOR') {
                        entidades.push({ tipo: 'circulo', camada: 'PONTOS-INTERRUPTORES', x, y, r: 0.08 });
                        entidades.push({ tipo: 'texto', camada: 'TEXTO-PONTOS', x: x + 0.1, y: y + 0.08, altura: 0.1, texto: `S${p.comando ? ' ' + p.comando : ''}` });
                    } else if (p.tipo === 'TUE') {
                        entidades.push({ tipo: 'polilinha', camada: 'PONTOS-TUE', pts: [[x - 0.12, y - 0.12], [x + 0.12, y - 0.12], [x + 0.12, y + 0.12], [x - 0.12, y + 0.12]], fechada: true });
                        entidades.push({ tipo: 'texto', camada: 'TEXTO-PONTOS', x: x + 0.16, y: y + 0.05, altura: 0.1, texto: `TUE ${p.pot || ''}W ${p.tensao || ''}V`.replace(/\s+/g, ' ').trim() });
                    } else {
                        entidades.push({ tipo: 'polilinha', camada: 'PONTOS-TUG', pts: [[x - 0.13, y - 0.1], [x + 0.13, y - 0.1], [x, y + 0.13]], fechada: true });
                        entidades.push({ tipo: 'texto', camada: 'TEXTO-PONTOS', x: x + 0.16, y: y + 0.05, altura: 0.1, texto: `TUG ${p.pot || 100}VA${p.tensao && Number(p.tensao) !== redeAtivaProjeto().fn ? ' ' + p.tensao + 'V' : ''}` });
                    }
                });

                if (ehTerreo) {
                    const q = state.qdtPos;
                    if (q) {
                        entidades.push({ tipo: 'polilinha', camada: 'QUADRO', pts: ret(q.x, q.y, q.w, q.h), fechada: true });
                        entidades.push({ tipo: 'texto', camada: 'QUADRO', x: X(q.x + q.w / 2), y: Y(q.y + q.h / 2) - 0.08, altura: 0.18, texto: 'QDT', alinhar: 'centro' });
                    }
                    const a = state.alimentacaoExterna;
                    if (a) {
                        entidades.push({ tipo: 'polilinha', camada: 'ALIMENTADOR', pts: ret(a.x, a.y, a.w, a.h), fechada: true });
                        entidades.push({ tipo: 'texto', camada: 'ALIMENTADOR', x: X(a.x + a.w / 2), y: Y(a.y + a.h / 2) - 0.08, altura: 0.15, texto: 'ENTRADA DE ENERGIA', alinhar: 'centro' });
                    }
                }
                // nome do pavimento abaixo do desenho
                const base = Y(maxY) - 1;
                entidades.push({ tipo: 'texto', camada: 'CARIMBO', x: deslocamento, y: base, altura: 0.35, texto: String(pav.nome || pav.id).toUpperCase() });
                if (!primeiro) primeiro = { x: deslocamento, y: base };
                deslocamento += (maxX - minX) / esc + 6;
            });

            // carimbo de texto: obra, responsável, empresa, data, unidade e licença (conferida de novo nesta saída)
            if (primeiro) {
                const licencaDxf = (typeof conferirLicencaParaSaida === 'function') ? conferirLicencaParaSaida() : { rodape: '', marcas: [] };
                const resp = obterResponsavelProjeto();
                const perfil = obterPerfilEscritorio();
                const linhas = [
                    `OBRA: ${(state.projetoAtual && state.projetoAtual.nome) || ''}`,
                    `RESP. TÉCNICO: ${Termos.responsavelCompleto(resp) ? Termos.textoResponsavel(resp) : 'não informado — estudo preliminar'}${resp.documento ? ' — ' + resp.documento : ''}`,
                    perfil.nomeEmpresa ? `EMPRESA: ${[perfil.nomeEmpresa, perfil.documento].filter(Boolean).join(' — ')}` : '',
                    `DATA: ${new Date().toLocaleDateString('pt-BR')} — UNIDADES: METROS — ESCALA 1:1`,
                    'Gerado pelo PRO-ELÉTRICA CAD. Confira as medidas e a norma vigente.',
                    licencaDxf.rodape ? licencaDxf.rodape.toUpperCase() : '',
                    ...(licencaDxf.marcas || []).map(m => `${rotuloMarcaLicenca(m)} — ${m}`)
                ].filter(Boolean);
                linhas.forEach((texto, i) => entidades.push({ tipo: 'texto', camada: 'CARIMBO', x: primeiro.x, y: primeiro.y - 0.8 - i * 0.4, altura: 0.22, texto }));
            }
            return { camadas: CAMADAS_DXF, entidades };
        }

        function exportarPlantaDXF() {
            if (!(state.comodos || []).length) {
                mostrarNotificacaoToast('A planta não tem cômodos para exportar.', 'aviso');
                return null;
            }
            try {
                const modelo = modeloDxfProjeto();
                const nome = nomeArquivoObra('Planta', 'dxf');
                baixarBytes(ExportadorDXF.gerarBytes(modelo), nome, 'application/dxf');
                mostrarNotificacaoToast(`Planta exportada em DXF (${nome}), em metros, com camadas por elemento.`, 'sucesso');
                return modelo;
            } catch (e) {
                console.error('Erro ao exportar DXF:', e);
                mostrarNotificacaoToast('Não foi possível exportar a planta em DXF: ' + e.message, 'erro');
                return null;
            }
        }

        // ---------------------------------------------------------------------
        // Memorial descritivo (.docx)
        // ---------------------------------------------------------------------
        function documentoMemorial() {
            if (!state.circuitosCalculados || !state.circuitosCalculados.length || !dadosUltimaDemandaCalculada) atualizarTabelas();
            const d = dadosUltimaDemandaCalculada || {};
            const conc = d.concessionaria || {};
            const cat = d.categoriaAtend || null;
            const circs = state.circuitosCalculados || [];
            const materiais = (state.quantitativoMateriaisDetalhado || []).filter(m => Number(m.qtdTotal) > 0);
            const resp = obterResponsavelProjeto();
            const assinado = Termos.responsavelCompleto(resp);
            const perfil = obterPerfilEscritorio();
            const proposta = (state.projetoAtual && state.projetoAtual.proposta) || null;
            const cliente = (proposta && proposta.cliente) || {};
            const obra = (state.projetoAtual && state.projetoAtual.nome) || 'Projeto elétrico';
            const p = obterParametrosNBR();
            const rede = redeAtivaProjeto();
            const fmt = (v, dec = 1) => Number(v || 0).toFixed(dec).replace('.', ',');
            const fca = NBR5410.fatorAgrupamento(p.circuitosAgrupados);
            const fct = NBR5410.fatorTemperatura(p.temperaturaAmbiente, p.isolacao);
            const iso = NBR5410.obterIsolacao(p.isolacao);
            const blocos = [];
            const quadros = descreverQuadros();      // os mesmos dados da prancha do quadro

            const logo = logoSeguro(perfil) ? Docx.imagemDeDataUrl(perfil.logo) : null;
            if (logo) {
                const proporcao = (Number(perfil.logoLargura) || 3) / (Number(perfil.logoAltura) || 1);
                const altura = 1.6;
                blocos.push(Object.assign({ tipo: 'imagem', alinhar: 'centro', alturaCm: altura, larguraCm: Math.min(7, altura * proporcao) }, logo));
            }
            if (perfil.nomeEmpresa) blocos.push({ tipo: 'paragrafo', alinhar: 'centro', partes: [{ texto: perfil.nomeEmpresa, negrito: true }, { texto: textoContatoEscritorio(perfil, false) ? '\n' + textoContatoEscritorio(perfil, false) : '' }], pequeno: false });
            blocos.push({ tipo: 'titulo', nivel: 0, texto: 'MEMORIAL DESCRITIVO E DE CÁLCULO' });
            blocos.push({ tipo: 'paragrafo', alinhar: 'centro', texto: 'Instalações elétricas de baixa tensão — ABNT NBR 5410' });
            if (!assinado) blocos.push({ tipo: 'paragrafo', alinhar: 'centro', partes: [{ texto: 'ESTUDO PRELIMINAR — sem responsável técnico informado', negrito: true }] });
            // licença conferida de novo nesta saída (js/app/25-licenca.js)
            const licencaMemorial = (typeof conferirLicencaParaSaida === 'function') ? conferirLicencaParaSaida() : { rodape: '', marcas: [] };
            (licencaMemorial.marcas || []).forEach(m => blocos.push({ tipo: 'paragrafo', alinhar: 'centro', partes: [{ texto: `${rotuloMarcaLicenca(m)} — ${m}`, negrito: true }] }));

            blocos.push({ tipo: 'titulo', nivel: 1, texto: '1. Identificação' });
            blocos.push({ tipo: 'tabela', larguras: [1.2, 3], linhas: [
                ['Obra', obra],
                ...(cliente.nome ? [['Proprietário / cliente', cliente.nome]] : []),
                ...(cliente.endereco ? [['Endereço da obra', cliente.endereco]] : []),
                ['Responsável técnico', assinado ? Termos.textoResponsavel(resp) : 'não informado — estudo preliminar'],
                ...(resp.documento ? [['ART / TRT', resp.documento]] : []),
                ...(perfil.nomeEmpresa ? [['Empresa', [perfil.nomeEmpresa, perfil.documento].filter(Boolean).join(' — ')]] : []),
                ['Data', new Date().toLocaleDateString('pt-BR')]
            ] });

            blocos.push({ tipo: 'titulo', nivel: 1, texto: '2. Objetivo' });
            blocos.push({ tipo: 'paragrafo', alinhar: 'justificado', texto: `Este memorial descreve as instalações elétricas de baixa tensão da obra "${obra}" e apresenta os critérios e os resultados do dimensionamento dos circuitos, do alimentador e da entrada de energia, conforme as normas listadas a seguir.` });

            blocos.push({ tipo: 'titulo', nivel: 1, texto: '3. Normas e referências' });
            blocos.push({ tipo: 'lista', itens: [
                'ABNT NBR 5410 — Instalações elétricas de baixa tensão.',
                conc.nome ? `${conc.nome} — ${conc.norma || 'norma de fornecimento em baixa tensão'}${d.fonteCategorias ? ' (' + d.fonteCategorias + ')' : ' (categorias de atendimento de referência: conferir na edição vigente)'}.` : 'Norma de fornecimento da distribuidora local.',
                ...(d.fatores ? [`Fatores de demanda: ${d.fatores.resumo}.`] : []),
                'NR-10 — Segurança em instalações e serviços em eletricidade.'
            ] });

            blocos.push({ tipo: 'titulo', nivel: 1, texto: '4. Fornecimento de energia e demanda' });
            blocos.push({ tipo: 'tabela', larguras: [1.4, 3], linhas: [
                ['Distribuidora', conc.nome || '—'],
                ['Rede', rede.rotulo],
                ['Carga instalada', `${fmt(d.cargaInstaladaTotalKW, 2)} kW`],
                ['Demanda provável', `${fmt(d.demandaTotalKW, 2)} kW (${fmt(d.demandaTotalkVA, 2)} kVA) — fator de demanda ${fmt((d.fatorDemandaGlobal || 0) * 100, 1)}%`],
                ['Categoria de atendimento', cat ? `${cat.id} — ${cat.tipo}, disjuntor ${cat.disj}, ramal ${cat.cabo}, eletroduto ${cat.tubo}` : '—'],
                ...(quadros.ramal ? [['Centro de medição', `disjuntor geral ${quadros.ramal.geral}, ramal ${quadros.ramal.cabos}`]] : []),
                ...quadros.quadros.filter(q => q.alimentador).map(q => [quadros.quadros.length > 1 ? `Alimentador — ${q.nome}` : 'Alimentador (entrada → quadro)', q.alimentador]),
                ['Esquema de aterramento', state.esquemaAterramento || '—']
            ] });
            blocos.push({ tipo: 'titulo', nivel: 2, texto: 'Cálculo da demanda por parcelas' });
            // cada parcela com o fator e a fonte (norma conferida, valor conhecido ou valor de referência)
            const linhasDemanda = [];
            if (d.parcelaA && d.parcelaA.potKW > 0) linhasDemanda.push(['(a) Iluminação e tomadas de uso geral', d.parcelaA.potKW, d.parcelaA.demKW, d.parcelaA.demKW / d.parcelaA.potKW, d.parcelaA.fonte]);
            (d.grupos || []).forEach(g => linhasDemanda.push([g.nome, g.potKW, g.demKW, g.fd, g.fonte]));
            blocos.push({ tipo: 'tabela', cabecalho: ['Parcela', 'Potência instalada', 'Fator', 'Demanda', 'Fonte do fator'], larguras: [2.2, 1, 0.7, 1, 3],
                linhas: linhasDemanda.map(([nome, pot, dem, fd, fonte]) => [nome, { texto: `${fmt(pot, 2)} kW`, alinhar: 'direita' }, { texto: `${fmt(fd * 100, 0)}%`, alinhar: 'direita' }, { texto: `${fmt(dem, 2)} kW`, alinhar: 'direita' }, fonte]) });
            if (d.fatores && d.fatores.pendentes.length) {
                blocos.push({ tipo: 'paragrafo', alinhar: 'justificado', texto: `Atenção: ${d.fatores.pendentes.length} fator(es) de demanda acima são valores de referência (${d.fatores.via === 'distribuidora' ? 'sem dado da distribuidora' : d.fatores.viaTexto}). Confira com a norma vigente da concessionária antes de protocolar o projeto.` });
            }

            blocos.push({ tipo: 'titulo', nivel: 1, texto: '5. Critérios de dimensionamento' });
            blocos.push({ tipo: 'lista', itens: [
                'Seção mínima dos condutores de cobre: 1,5 mm² em iluminação e 2,5 mm² em força (Tabela 47).',
                'Proteção: disjuntor com a menor corrente nominal comercial igual ou maior que a corrente de projeto (Ib ≤ In).',
                `Capacidade de condução: In ≤ Iz × FCA × FCT, Tabela ${iso.id === 'epr' ? 37 : 36} (método B1, cobre/${iso.rotulo}); ${p.circuitosAgrupados} circuito(s) agrupado(s) → FCA ${fmt(fca, 2)} (Tabela 42)${p.tueEletrodutoProprio !== false ? '; TUEs de 25 A ou mais em eletroduto próprio (FCA 1,00)' : ''}; ${p.temperaturaAmbiente} °C → FCT ${fmt(fct, 2)} (Tabela 40).`,
                `Queda de tensão nos circuitos terminais limitada a 4% (item 6.2.7). ${textoMetodoQuedaNBR()}`,
                'Condutor de proteção (PE) dimensionado pela Tabela 58.',
                'Dispositivo diferencial-residual de alta sensibilidade (30 mA) nos circuitos exigidos pelo item 5.1.3.2.2 (áreas molhadas, tomadas externas e cozinhas, entre outros).'
            ] });

            blocos.push({ tipo: 'titulo', nivel: 1, texto: '6. Quadro de circuitos' });
            quadros.quadros.forEach(q => blocos.push({ tipo: 'paragrafo', partes: [{ texto: `${q.nome}: `, negrito: true },
                { texto: `sistema ${q.sistema}, disjuntor geral ${q.geral}; DR: ${q.dr}; DPS: ${q.dps}; quadro de ${q.modulos}.${q.avisos.length ? ' Atenção: ' + q.avisos.join(' ') : ''}` }] }));
            blocos.push({ tipo: 'tabela', cabecalho: ['Circ.', 'Descrição', 'Tipo', 'Potência', 'Tensão', 'Fase', 'Ib (A)', 'Disj. (A)', 'Seção', 'ΔV (%)', 'DR'], larguras: [0.6, 3, 0.8, 1, 0.8, 0.7, 0.8, 0.8, 0.9, 0.8, 0.6],
                linhas: circs.map(c => [`C${c.num}`, c.nome, c.tipo === 'Iluminação' ? 'ILUM' : c.tipo, String(c.pot || '').replace(/\s*\([^)]*\)\s*$/, ''), `${c.polos === '3P' ? '3F ' : ''}${c.tensao} V`, c.fase || '—', { texto: fmt(c.ibVal, 1), alinhar: 'direita' },
                    { texto: String(c.disjuntor), alinhar: 'direita' }, String(c.cabo || '').replace('.', ','), { texto: fmt(c.deltaVPct, 2), alinhar: 'direita' }, c.requerIdr ? 'Sim' : '—']) });
            const alertas = circs.filter(c => c.alertas && c.alertas.length);
            if (alertas.length) blocos.push({ tipo: 'paragrafo', partes: [{ texto: 'Atenção: ', negrito: true }, { texto: alertas.map(c => `C${c.num}: ${c.alertas.join(' ')}`).join(' • ') }] });

            blocos.push({ tipo: 'titulo', nivel: 1, texto: '7. Quantitativo de materiais' });
            blocos.push({ tipo: 'tabela', cabecalho: ['Material', 'Quantidade', 'Unid.'], larguras: [4.5, 0.9, 0.6],
                linhas: materiais.map(m => [m.item, { texto: Number(m.qtdTotal).toLocaleString('pt-BR', { maximumFractionDigits: 2 }), alinhar: 'direita' }, m.unidade]) });

            blocos.push({ tipo: 'titulo', nivel: 1, texto: '8. Considerações finais' });
            blocos.push({ tipo: 'paragrafo', alinhar: 'justificado', texto: 'A execução deve seguir este memorial, as pranchas do projeto e as normas citadas, por profissional qualificado e com os equipamentos de proteção exigidos pela NR-10. Alterações de carga ou de traçado exigem a revisão do dimensionamento.' });
            blocos.push({ tipo: 'paragrafo', alinhar: 'justificado', pequeno: true, texto: Termos.AVISO_PRANCHA });
            blocos.push({ tipo: 'paragrafo', alinhar: 'centro', texto: `\n\n______________________________________\n${assinado ? Termos.textoResponsavel(resp) : 'Responsável técnico'}${perfil.nomeEmpresa ? '\n' + perfil.nomeEmpresa : ''}` });

            const marcaRodape = licencaMemorial.marcaDagua ? ` — ${licencaMemorial.marcaDagua}` : '';
            const rodapeLicenca = licencaMemorial.rodape ? ` — ${licencaMemorial.rodape}` : '';
            return { titulo: `Memorial descritivo — ${obra}`, autor: assinado ? resp.nome : (perfil.nomeEmpresa || 'PRO-ELÉTRICA CAD'),
                rodape: `Memorial descritivo — ${obra}${marcaRodape}${rodapeLicenca}`, descricao: licencaMemorial.rodape || (licencaMemorial.marcaDagua ? `PRO-ELÉTRICA CAD — ${licencaMemorial.marcaDagua}` : ''), blocos: Unidades.profundo(blocos) };
        }

        function exportarMemorialDocx() {
            try {
                const doc = documentoMemorial();
                const nome = nomeArquivoObra('Memorial', 'docx');
                baixarBytes(Docx.gerar(doc), nome, Docx.MIME_DOCX);
                mostrarNotificacaoToast(`Memorial em Word gerado (${nome}): edite à vontade no Word, LibreOffice ou Google Docs.`, 'sucesso');
                return doc;
            } catch (e) {
                console.error('Erro ao gerar o memorial .docx:', e);
                mostrarNotificacaoToast('Não foi possível gerar o memorial em Word: ' + e.message, 'erro');
                return null;
            }
        }
