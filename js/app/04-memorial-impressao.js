/* PRO-ELÉTRICA CAD — 04-memorial-impressao.js
   Memorial técnico, impressão das pranchas, formulário de cômodos e eventos do canvas da planta.
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */
        // =====================================================================
        // ABA 6: RENDERIZAÇÃO DO MEMORIAL TÉCNICO DE CIRCUITOS NBR 5410
        // =====================================================================
        // Justificativa técnica de um circuito a partir do dimensionamento do módulo NBR5410
        function justificativaCircuitoNBR(c) {
            const fmt = v => String(v).replace('.', ',');
            const secMin = c.tipo === 'Iluminação' ? NBR5410.SECAO_MINIMA_ILUMINACAO : NBR5410.SECAO_MINIMA_FORCA;
            const partes = [
                `I<sub>b</sub> ${fmt(c.ibVal.toFixed(1))} A ≤ I<sub>n</sub> ${c.disjuntor} A ≤ I<sub>z</sub> ${fmt((c.izCorrigida || 0).toFixed(1))} A ` +
                    `(Tab. ${c.isolacao === 'epr' ? 37 : 36} B1 × FCA ${fmt((c.fca || 1).toFixed(2))} × FCT ${fmt((c.fct || 1).toFixed(2))})`,
                `ΔV ${fmt(c.deltaVPct.toFixed(1))}% em ${Math.round(c.distanciaCritica || c.rota)} m (item 6.2.7: ≤ 4%; método ${c.metodoQueda === 'detalhado' ? 'detalhado' : 'simplificado'})`,
                `Seção mín. ${fmt(secMin)} mm² (Tab. 47)`,
                `PE ${fmt(c.secaoPE || c.secaoMm2)} mm² (Tab. 58)`
            ];
            let html = partes.join(' • ');
            if (c.alertas && c.alertas.length) {
                html += `<br><span class="text-red-400 font-bold">⚠ ${c.alertas.join(' ')}</span>`;
            }
            return html;
        }

        // Seção 2 do Guia NBR: bitolas com Iz corrigida e circuitos do projeto que as usam
        function renderizarGuiaBitolasNBR() {
            const tbody = document.getElementById('tabelaGuiaBitolasNBR');
            const p = obterParametrosNBR();
            const fca = NBR5410.fatorAgrupamento(p.circuitosAgrupados);
            const fct = NBR5410.fatorTemperatura(p.temperaturaAmbiente, p.isolacao);
            const fmt = (v, d = 1) => Number(v).toFixed(d).replace('.', ',');
            const lblMetodo = document.getElementById('lblGuiaMetodoQueda');
            if (lblMetodo) lblMetodo.textContent = `${textoMetodoQuedaNBR()} Rede ${redeAtivaProjeto().rotulo}.`;
            const txtFatores = `${p.circuitosAgrupados} circuito(s) → FCA ${fmt(fca, 2)}; ${p.temperaturaAmbiente} °C → FCT ${fmt(fct, 2)}`;
            const l1 = document.getElementById('lblGuiaFatoresNBR');
            const l2 = document.getElementById('lblGuiaCriterioFatores');
            if (l1) l1.textContent = `FCA ${fmt(fca, 2)} × FCT ${fmt(fct, 2)} (${p.circuitosAgrupados} circ., ${p.temperaturaAmbiente} °C)`;
            if (l2) l2.textContent = txtFatores;
            if (!tbody) return;

            const usos = {
                1.5: 'Seção mínima de iluminação (Tab. 47)',
                2.5: 'Seção mínima de força/tomadas (Tab. 47)'
            };
            const circs = state.circuitosCalculados || [];
            tbody.innerHTML = '';
            NBR5410.SECOES_PADRONIZADAS.forEach(sec => {
                const iz = NBR5410.izTabela(sec, 2, p.isolacao);
                const izc = NBR5410.izCorrigida(sec, fca, fct, 2, p.isolacao);
                const maiorDj = [...NBR5410.DISJUNTORES_PADRONIZADOS].reverse().find(d => d <= izc);
                const doProjeto = circs.filter(c => c.secaoMm2 === sec);
                if (sec > 25 && doProjeto.length === 0) return; // seções grandes só quando usadas
                const cargas = maiorDj ? `${fmt(maiorDj * redeAtivaProjeto().fn / 1000)} kW / ${fmt(maiorDj * redeAtivaProjeto().ff / 1000)} kW` : '—';
                const lista = doProjeto.length
                    ? doProjeto.map(c => `<span class="inline-block mr-1 mb-0.5 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[10px]" title="${c.nome}">C${c.num} ${c.disjuntor}A</span>`).join('')
                    : '<span class="text-slate-600">não usada neste projeto</span>';
                const tr = document.createElement('tr');
                tr.className = 'hover:bg-slate-900/60 transition';
                tr.innerHTML = `
                    <td class="p-2.5 font-mono font-bold text-amber-400">${fmt(sec, sec % 1 ? 1 : 0)} mm²</td>
                    <td class="p-2.5 font-mono text-slate-300">${fmt(iz)} A</td>
                    <td class="p-2.5 font-mono font-bold text-sky-300">${fmt(izc)} A</td>
                    <td class="p-2.5 font-mono text-slate-300">${maiorDj ? maiorDj + ' A' : '<span class="text-red-400">nenhum ≥ 10 A</span>'}</td>
                    <td class="p-2.5 font-mono text-slate-400">${cargas}</td>
                    <td class="p-2.5 font-mono text-slate-400">${fmt(NBR5410.secaoProtecao(sec), NBR5410.secaoProtecao(sec) % 1 ? 1 : 0)} mm²</td>
                    <td class="p-2.5 text-slate-400 text-[10px]">${usos[sec] ? `<div class="mb-1">${usos[sec]}</div>` : ''}${lista}</td>
                `;
                tbody.appendChild(tr);
            });
        }

        function renderizarMemorialAba6() {
            renderizarGuiaBitolasNBR();
            const tbody = document.getElementById('tabelaMemorialCircuitosAba6');
            if (!tbody) return;
            tbody.innerHTML = '';

            const estilos = {
                'Iluminação': { cor: 'amber', rotulo: 'ILUM' },
                'TUG': { cor: 'emerald', rotulo: 'TUG' },
                'TUE': { cor: 'blue', rotulo: 'TUE' }
            };

            (state.circuitosCalculados || []).forEach(c => {
                const e = estilos[c.tipo] || estilos.TUG;
                const tr = document.createElement('tr');
                tr.className = 'hover:bg-slate-900/60 transition';
                tr.innerHTML = `
                    <td class="p-2.5 font-bold text-${e.cor}-400 font-mono">C${c.num}</td>
                    <td class="p-2.5 text-white font-medium">${c.nome}</td>
                    <td class="p-2.5"><span class="px-2 py-0.5 rounded text-[9px] font-bold bg-${e.cor}-500/20 text-${e.cor}-300 border border-${e.cor}-500/30">${e.rotulo}</span></td>
                    <td class="p-2.5 font-mono text-slate-300">${c.pot}</td>
                    <td class="p-2.5 font-mono text-slate-400">${c.polos === '3P' ? '3F ' : ''}${c.tensao} V</td>
                    <td class="p-2.5 font-mono text-sky-400 font-bold">${c.ibVal.toFixed(1)} A</td>
                    <td class="p-2.5 font-mono text-slate-300">DJ ${c.disjuntor}A</td>
                    <td class="p-2.5 font-mono font-bold text-${e.cor}-400">${c.cabo.replace('.', ',')}</td>
                    <td class="p-2.5 text-slate-400 text-[10px]">${justificativaCircuitoNBR(c)}</td>
                `;
                tbody.appendChild(tr);
            });
        }

        // =====================================================================
        // CENTRAL DE IMPRESSÃO & EXPORTAÇÃO PDF DAS PRANCHAS DO PROJETO
        // =====================================================================
        function abrirModalImpressaoPDF() {
            const modal = document.getElementById('modalImpressaoPDF');
            if (typeof preencherCamposResponsavelPdf === 'function') preencherCamposResponsavelPdf();
            if (modal) modal.classList.remove('hidden');
            // adianta o carregamento do motor 3D (a prancha 03 leva a maquete) enquanto o usuário preenche
            if (typeof garantirMotor3D === 'function') garantirMotor3D().catch(() => { /* a prancha sai sem a imagem 3D */ });
        }

        function fecharModalImpressaoPDF() {
            const modal = document.getElementById('modalImpressaoPDF');
            if (modal) modal.classList.add('hidden');
        }

        // Justificativa das bitolas para a prancha 6, gerada a partir dos circuitos calculados
        function htmlJustificativaBitolasImpressao() {
            const p = obterParametrosNBR();
            const fca = NBR5410.fatorAgrupamento(p.circuitosAgrupados);
            const fct = NBR5410.fatorTemperatura(p.temperaturaAmbiente, p.isolacao);
            const iso = NBR5410.obterIsolacao(p.isolacao);
            const fmt = (v, d = 1) => Number(v).toFixed(d).replace('.', ',');
            const circs = state.circuitosCalculados || [];
            const secoes = [...new Set(circs.map(c => c.secaoMm2))].sort((a, b) => a - b);
            const td = 'style="border: 1px solid #cbd5e1; padding: 3px 5px;"';
            const linhas = secoes.map(sec => {
                const usam = circs.filter(c => c.secaoMm2 === sec);
                const lista = usam.map(c => `C${c.num} (${c.disjuntor} A)`).join(', ');
                return `<tr><td ${td}><strong>${fmt(sec, sec % 1 ? 1 : 0)} mm²</strong></td><td ${td}>${fmt(NBR5410.izTabela(sec, 2, p.isolacao))} A</td>` +
                       `<td ${td}>${fmt(NBR5410.izCorrigida(sec, fca, fct, 2, p.isolacao))} A</td><td ${td}>${fmt(NBR5410.secaoProtecao(sec), NBR5410.secaoProtecao(sec) % 1 ? 1 : 0)} mm²</td><td ${td}>${lista}</td></tr>`;
            }).join('');
            const alertas = circs.filter(c => c.alertas && c.alertas.length).map(c => `C${c.num}: ${c.alertas.join(' ')}`);
            return `<p style="margin: 0 0 4px 0;">Critérios: seção mínima da Tabela 47 (1,5 mm² iluminação; 2,5 mm² força); disjuntor = menor corrente nominal comercial ≥ I<sub>b</sub>;
                    seção = menor que atende I<sub>n</sub> ≤ I<sub>z</sub> × FCA × FCT (Tabela ${iso.id === 'epr' ? 37 : 36}, método B1, cobre/${iso.rotulo}, 2 condutores carregados) e queda de tensão ≤ 4% (item 6.2.7).
                    Premissas deste projeto: rede ${redeAtivaProjeto().rotulo}; ${p.circuitosAgrupados} circuito(s) por eletroduto → FCA ${fmt(fca, 2)} (Tabela 42)${p.tueEletrodutoProprio !== false ? '; TUEs de 25 A ou mais em eletroduto próprio (FCA 1,00)' : ''}; ${p.temperaturaAmbiente} °C → FCT ${fmt(fct, 2)} (Tabela 40).
                    ${textoMetodoQuedaNBR()} Correntes e quedas comparadas com 2 casas decimais. Condutor de proteção (PE) pela Tabela 58.</p>
                <table style="width: 100%; border-collapse: collapse; font-size: 7.5pt; margin: 4px 0 6px 0;">
                    <thead><tr style="background: #f1f5f9;"><th ${td}>Bitola</th><th ${td}>I<sub>z</sub> Tab. ${iso.id === 'epr' ? 37 : 36}</th><th ${td}>I<sub>z</sub> corrigida</th><th ${td}>PE</th><th ${td}>Circuitos (disjuntor)</th></tr></thead>
                    <tbody>${linhas}</tbody>
                </table>
                ${alertas.length ? `<p style="margin: 0 0 6px 0; color: #b91c1c;"><strong>Atenção:</strong> ${alertas.join(' • ')}</p>` : ''}`;
        }


        /** Espera o motor 3D (até `limiteMs`) para a imagem da maquete sair na prancha 03. */
        async function aguardarMotor3DParaPrancha(limiteMs = 8000) {
            if (typeof garantirMotor3D !== 'function') return false;
            try {
                return await Promise.race([garantirMotor3D(), new Promise(r => setTimeout(() => r(false), limiteMs))]);
            } catch (e) {
                return false;                       // sem a biblioteca 3D: a prancha 03 sai sem a imagem
            }
        }

        /** Imprime todas as pranchas ou só as da `aba` indicada (na planta e nas instalações, a do pavimento aberto). */
        async function imprimirPranchas(aba) {
            fecharModalImpressaoPDF();
            document.body.classList.remove('imprimindo-proposta');      // as pranchas nunca saem escondidas pela proposta
            if (!aba || aba === 'visualizacao3d') await aguardarMotor3DParaPrancha();
            if (!gerarPranchasImpressao()) { window.print(); return; }
            const container = document.getElementById('containerPranchasImpressaoCompleta');
            const folhas = [...container.querySelectorAll('.folha-prancha-abnt')];
            const daAba = folhas.filter(f => f.dataset.aba === aba);
            const doAndar = daAba.filter(f => !f.dataset.pavimento || f.dataset.pavimento === state.pavimentoAtivoId);
            const escolhidas = doAndar.length ? doAndar : daAba;       // aba sem prancha própria (Arquivos) → todas
            folhas.forEach(f => f.classList.toggle('folha-atual', escolhidas.includes(f)));
            container.classList.toggle('so-folha-atual', escolhidas.length > 0);
            const limpar = () => {
                container.classList.remove('so-folha-atual');
                folhas.forEach(f => f.classList.remove('folha-atual'));
                window.removeEventListener('afterprint', limpar);
            };
            window.addEventListener('afterprint', limpar);
            setTimeout(() => window.print(), 300);
        }

        function imprimirApenasFolhaAtual() {
            imprimirPranchas(state.abaAtiva);
        }

        function imprimirTodasFolhasProjeto() {
            imprimirPranchas(null);
        }

        // Área útil (mm) para o desenho em cada papel, já sem margens, cabeçalho, barra de escala e carimbo
        const _AREA_PRANCHA = {
            A4: { paisagem: [262, 122], retrato: [176, 204] },
            A3: { paisagem: [386, 206], retrato: [262, 324] }
        };
        const _ESCALAS_PRANCHA = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 5000];
        const _PX_POR_MM = 96 / 25.4;

        function papelDasPranchas() {
            const sel = document.getElementById('selPdfPapel');
            return sel && _AREA_PRANCHA[sel.value] ? sel.value : 'A4';
        }

        /** Menor escala comercial (1:n) em que `w × h` metros cabem na área (mm); null se nenhuma. */
        function escalaQueCabe(w, h, area) {
            return _ESCALAS_PRANCHA.find(n => w * 1000 / n <= area[0] && h * 1000 / n <= area[1]) || null;
        }

        /** Retângulo (m) da construção num pavimento, com folga para as cotas e o quadro. */
        function recorteDoPavimento(pavId) {
            const e = state.escala || 35;
            const caixas = (state.comodos || []).filter(c => c.pavimentoId === pavId).map(c => [c.x / e, c.y / e, c.x / e + c.largura, c.y / e + c.comprimento]);
            if (!caixas.length) return null;
            const q = state.qdtPos;
            if (q) caixas.push([(q.x + q.w / 2) / e - 0.4, (q.y + q.h / 2) / e - 0.4, (q.x + q.w / 2) / e + 0.4, (q.y + q.h / 2) / e + 0.4]);
            const x = Math.min(...caixas.map(c => c[0])) - 1, y = Math.min(...caixas.map(c => c[1])) - 1;
            return { x, y, w: Math.max(...caixas.map(c => c[2])) + 0.6 - x, h: Math.max(...caixas.map(c => c[3])) + 0.6 - y };
        }

        /** Retângulo (m) do lote com o passeio; null sem lote. */
        function recorteDoLote() {
            const t = state.terreno, e = state.escala || 35;
            if (!t || !t.ativo) return null;
            const a = state.alimentacaoExterna;
            const base = Math.max(t.y / e + t.comprimento + 2, a ? (a.y + a.h) / e : 0);
            return { x: t.x / e - 1, y: t.y / e - 0.5, w: t.largura + 2, h: base - t.y / e + 2 };
        }

        /** Orientação e escala do papel para um recorte: a folha em que o desenho sai maior. */
        function enquadrarNoPapel(recorte, papel) {
            const opcoes = ['paisagem', 'retrato'].map(orientacao => ({ orientacao, area: _AREA_PRANCHA[papel][orientacao], escala: escalaQueCabe(recorte.w, recorte.h, _AREA_PRANCHA[papel][orientacao]) }))
                .filter(o => o.escala);
            return opcoes.sort((a, b) => a.escala - b.escala)[0] || { orientacao: 'paisagem', area: _AREA_PRANCHA[papel].paisagem, escala: 5000 };
        }

        /** Figura em escala: o desenho em milímetros, o título com a escala e a barra para conferir a impressão. */
        function figuraEmEscala(tipo, pavId, recorte, escala, titulo) {
            const mm = m => (m * 1000 / escala).toFixed(1);
            const src = imagemDoPavimento({ tipo, pavId, recorte, pxPorMetro: 1000 / escala * _PX_POR_MM });
            const barra = [1, 2, 5, 10, 20, 50].find(m => m * 1000 / escala >= 20) || 50;
            return `<figure class="figura-prancha" data-escala="${escala}" style="margin: 0; flex: none; text-align: left; break-inside: avoid;">
                <img src="${src}" alt="${escHtml(titulo)}" style="display: block; width: ${mm(recorte.w)}mm; height: ${mm(recorte.h)}mm; max-width: none;">
                <figcaption style="display: flex; align-items: flex-end; gap: 10px; margin-top: 2mm; font-size: 8pt; color: #0f172a;">
                    <strong style="white-space: nowrap;">${escHtml(titulo)} — 1:${escala}</strong>
                    <span class="barra-escala" style="flex: none; width: ${mm(barra)}mm; border: 1px solid #0f172a; border-top: 0; height: 1.6mm; box-sizing: border-box;"></span><span style="white-space: nowrap;">${barra} m</span>
                </figcaption>
            </figure>`;
        }

        /** Legenda do unifilar: os mesmos símbolos da aba Instalações. */
        function legendaUnifilarParaImpressao() {
            const itens = [...document.querySelectorAll('#legendaUnifilar svg')].map(svg => {
                const copia = svg.cloneNode(true);
                const rotulo = [...svg.parentElement.childNodes].filter(n => n !== svg).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
                copia.removeAttribute('class');
                copia.setAttribute('width', '34');
                copia.setAttribute('height', '14');
                return `<span style="display: inline-flex; align-items: center; gap: 3px;">${copia.outerHTML}${escHtml(rotulo)}</span>`;
            });
            return `<div class="legenda-prancha" style="display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: 7pt; color: #0f172a; border: 1px solid #cbd5e1; padding: 3px 6px; margin-top: 2mm;">
                ${itens.join('')}<span>O número junto aos traços é o circuito do quadro.</span></div>`;
        }

        /** Dados de cada quadro (geral, alimentador, DR, DPS, módulos) e os seus circuitos. */
        /** Texto de cada quadro (geral, alimentador, DR, DPS e módulos) e do ramal do centro de medição, para a prancha e o memorial. */
        function descreverQuadros() {
            const fmt = (v, d = 1) => Number(v).toFixed(d).replace('.', ',');
            const bitola = s => fmt(s, s % 1 ? 1 : 0) + ' mm²';
            const polos = { monofasico: '1P', bifasico: '2P', trifasico: '3P' }, nomeSistema = { monofasico: 'monofásico', bifasico: 'bifásico', trifasico: 'trifásico' };
            const nFases = { monofasico: 1, bifasico: 2, trifasico: 3 };
            const cabos = (a, sistema) => `${nFases[sistema] || 1}F + N ${bitola(a.secao)} + PE ${bitola(a.secaoPE)}`;
            const r = state.ramalColetivo;
            const quadros = (state.quadros || []).map(q => {
                const idrs = (q.planoIdr && q.planoIdr.idrs) || [], a = q.alimentador;
                return {
                    nome: q.nome, sistema: nomeSistema[q.sistema] || q.sistema, geral: `${polos[q.sistema] || ''} ${q.inGeral} A`.trim(),
                    alimentador: a ? `${cabos(a, q.sistema)}, ${fmt(q.distancia)} m, ΔV ${fmt(a.quedaPct)}%` : '',
                    dr: idrs.length ? idrs.map(d => `${d.polos} ${d.corrente} A / ${d.sensibilidade} mA tipo ${d.tipo} (${d.nome})`).join('; ')
                        : (state.esquemaAterramento !== 'TN-C' && state.tipoConfigIdr === 'ddr_individual' ? 'DDR em cada circuito' : 'sem DR'),
                    dps: `${q.numDps || 0} classe II`,
                    modulos: `${q.modulosCaixa} módulos (${q.modulosUsados} usados, ${q.modulosReserva} de reserva)`,
                    avisos: ((q.planoIdr && q.planoIdr.alertas) || []).concat((a && a.alertas) || []), circuitos: q.circuitos
                };
            });
            return { quadros, ramal: r ? { geral: `${polos[r.sistema] || ''} ${r.inGeral} A`.trim(), cabos: `${cabos(r, r.sistema)}, ${fmt(r.distancia)} m` } : null };
        }

        function htmlQuadrosParaImpressao() {
            const th = t => `<th style="padding: 5px; border: 1px solid #334155;">${t}</th>`;
            const { quadros, ramal } = descreverQuadros();
            const linhaRamal = ramal ? `<p class="resumo-quadro" style="font-size: 8pt; margin: 0 0 6px;"><strong>Centro de medição:</strong> disjuntor geral ${ramal.geral} • ramal ${ramal.cabos}.</p>` : '';
            return linhaRamal + quadros.map(q => `<div style="margin-bottom: 8px;">
                    <p class="resumo-quadro" style="font-size: 8pt; margin: 0 0 4px; line-height: 1.5;"><strong>${escHtml(q.nome)}</strong> — ${q.sistema}, disjuntor geral ${q.geral}${q.alimentador ? ` • alimentador ${q.alimentador}` : ''}<br>
                        DR: ${escHtml(q.dr)} • DPS: ${q.dps} • quadro de ${q.modulos}${q.avisos.length ? `<br><span style="color: #b91c1c;"><strong>Atenção:</strong> ${escHtml(q.avisos.join(' '))}</span>` : ''}</p>
                    <table style="width: 100%; font-size: 8pt; border-collapse: collapse; text-align: left;">
                        <thead><tr style="background: #0f172a; color: #ffffff;">${['Circ.', 'Descrição', 'Tipo', 'Potência', 'Tensão', 'Fase', 'Ib (A)', 'Disjuntor', 'Bitola', 'ΔV', 'Proteção DR'].map(th).join('')}</tr></thead>
                        <tbody>${gerarLinhasTabelaPdfCircuitos(q.circuitos)}</tbody>
                    </table></div>`).join('');
        }

        // Monta as pranchas no container de impressão (não imprime): uma planta e um projeto elétrico por
        // pavimento, maquete, quadros, materiais, memorial e, quando incluída, a automação
        function gerarPranchasImpressao() {
            const modal = document.getElementById('modalImpressaoPDF');
            if (modal) modal.classList.add('hidden');

            const container = document.getElementById('containerPranchasImpressaoCompleta');
            if (!container) return false;
            if (!state.circuitosCalculados || state.circuitosCalculados.length === 0) atualizarTabelas();

            const campoObra = document.getElementById('txtPdfNomeObra');
            const nomeObra = textoSeguro((campoObra && campoObra.value.trim()) || (state.projetoAtual && state.projetoAtual.nome) || 'Projeto Elétrico Residencial NBR 5410');
            const dataHoje = new Date().toLocaleDateString('pt-BR');
            // Responsável técnico (js/app/19-termos-responsavel.js): sem nome e registro, a prancha sai como estudo preliminar
            const resp = (typeof obterResponsavelProjeto === 'function') ? obterResponsavelProjeto() : {};
            const assinado = typeof Termos !== 'undefined' && Termos.responsavelCompleto(resp);
            const projetista = assinado ? textoSeguro(Termos.textoResponsavel(resp)) : '<span style="color:#b91c1c;font-weight:700;">não informado — estudo preliminar</span>';
            const documentoResp = assinado && resp.documento ? textoSeguro(resp.documento) : '';
            // licença conferida de novo nesta saída (js/app/25-licenca.js): marca d'água e "Licenciado para"
            const licencaPranchas = (typeof conferirLicencaParaSaida === 'function') ? conferirLicencaParaSaida() : { rodape: '', marcaDagua: '' };
            // demanda e fonte dos fatores (norma conferida ou valor de referência) no quadro de cargas
            const demandaPrancha = (typeof dadosUltimaDemandaCalculada !== 'undefined' && dadosUltimaDemandaCalculada) || ((typeof calcularDemandaConcessionaria === 'function') ? calcularDemandaConcessionaria() : null);
            const marcaPreliminar = (assinado ? '' : '<div class="marca-estudo-preliminar" aria-hidden="true"><span>ESTUDO PRELIMINAR<br>SEM RESPONSÁVEL TÉCNICO</span></div>')
                + ((typeof marcaVersaoGratuitaHtml === 'function') ? marcaVersaoGratuitaHtml(licencaPranchas) : '');
            const avisoPrancha = (typeof Termos !== 'undefined')
                ? `<p class="aviso-prancha">${escHtml(Termos.AVISO_PRANCHA)}${licencaPranchas.rodape ? ` <strong class="licenciado-para">${escHtml(licencaPranchas.rodape)}.</strong>` : ''}</p>` : '';
            // Identidade do escritório (js/app/21-escritorio-proposta.js): logotipo e nome no título das folhas
            const cabEscritorio = (typeof cabecalhoEscritorioHtml === 'function') ? cabecalhoEscritorioHtml({ alturaLogo: 40, tamanhoNome: '13pt' }) : null;
            const tituloPrancha = cabEscritorio || '<h1 style="font-size: 14pt; font-weight: 900; margin: 0; color: #0f172a;">PRO-ELÉTRICA CAD NBR 5410</h1>';
            const perfilEsc = (typeof obterPerfilEscritorio === 'function') ? obterPerfilEscritorio() : {};
            const empresaCarimbo = perfilEsc.nomeEmpresa ? escHtml([perfilEsc.nomeEmpresa, perfilEsc.documento, perfilEsc.telefone].filter(Boolean).join(' — ')) : '';

            const papel = papelDasPranchas();
            const pavimentos = (state.pavimentos || []).filter(p => (state.comodos || []).some(c => c.pavimentoId === p.id));
            const nomePav = p => String(p.nome || p.id).toUpperCase();
            const folhas = [];               // { aba, pavId, cor, titulo, direita, orientacao, corpo }

            // PLANTAS BAIXAS, com o lote na folha do primeiro pavimento (ou em folha própria, se não couber ao lado)
            const lote = recorteDoLote();
            pavimentos.forEach((pav, i) => {
                const recorte = recorteDoPavimento(pav.id), f = enquadrarNoPapel(recorte, papel);
                const largura = recorte.w * 1000 / f.escala;
                let implantacao = '', loteAParte = null;
                if (i === 0 && lote) {
                    const n = escalaQueCabe(lote.w, lote.h, [f.area[0] - largura - 8, f.area[1]]);
                    if (n && n <= 500) implantacao = figuraEmEscala('implantacao', pav.id, lote, n, 'IMPLANTAÇÃO');
                    else loteAParte = enquadrarNoPapel(lote, papel);
                }
                folhas.push({ aba: 'planta', pavId: pav.id, cor: '#475569', titulo: `PLANTA BAIXA — ${nomePav(pav)}`, orientacao: f.orientacao,
                    direita: `ESCALA 1:${f.escala} (${papel}) • MEDIDAS EM METROS`,
                    corpo: `<div style="display: flex; gap: 8mm; align-items: flex-end; justify-content: center; margin: 4mm 0;">${figuraEmEscala('arquitetura', pav.id, recorte, f.escala, `PLANTA — ${nomePav(pav)}`)}${implantacao}</div>` });
                if (loteAParte) folhas.push({ aba: 'planta', pavId: pav.id, cor: '#475569', titulo: 'IMPLANTAÇÃO NO LOTE E ENTRADA DE ENERGIA', orientacao: loteAParte.orientacao,
                    direita: `ESCALA 1:${loteAParte.escala} (${papel})`, corpo: `<div style="display: flex; justify-content: center; margin: 4mm 0;">${figuraEmEscala('implantacao', pav.id, lote, loteAParte.escala, 'IMPLANTAÇÃO')}</div>` });
            });
            // PROJETO ELÉTRICO (diagrama unifilar NBR 5444) de cada pavimento
            pavimentos.forEach(pav => {
                const recorte = recorteDoPavimento(pav.id), f = enquadrarNoPapel(recorte, papel);
                folhas.push({ aba: 'instalacoes', pavId: pav.id, cor: '#059669', titulo: `INSTALAÇÕES ELÉTRICAS — ${nomePav(pav)}`, orientacao: f.orientacao,
                    direita: `ESCALA 1:${f.escala} (${papel}) • SIMBOLOGIA NBR 5444`,
                    corpo: `<div style="display: flex; justify-content: center; margin: 3mm 0 0;">${figuraEmEscala('eletrica', pav.id, recorte, f.escala, `UNIFILAR — ${nomePav(pav)}`)}</div>${legendaUnifilarParaImpressao()}` });
            });

            // MAQUETE 3D: a cena só é montada quando a aba 3D é aberta; garante que exista e renderiza um quadro antes da captura
            let dataUrl3d = '';
            if (state.renderer3d && state.renderer3d.domElement) {
                try {
                    if (typeof reconstruirCena3D === 'function') reconstruirCena3D(true);
                    // no papel, fundo branco e sem a malha; a cena da tela volta como estava
                    const cena = state.scene3d, fundo = cena && cena.background, malha = state.gridHelper3D, malhaVisivel = malha && malha.visible;
                    if (cena) cena.background = new THREE.Color(0xffffff);
                    if (malha) malha.visible = false;
                    if (cena && state.camera3d) state.renderer3d.render(cena, state.camera3d);
                    dataUrl3d = state.renderer3d.domElement.toDataURL('image/png');
                    if (cena) cena.background = fundo;
                    if (malha) malha.visible = malhaVisivel;
                    if (cena && state.camera3d) state.renderer3d.render(cena, state.camera3d);
                } catch(e) {
                    console.log("3D snapshot catch:", e);
                }
            }
            folhas.push({ aba: 'visualizacao3d', cor: '#2563eb', titulo: 'MAQUETE 3D E PRUMADAS', direita: 'PERSPECTIVA — SEM ESCALA',
                corpo: `<div style="text-align: center; margin: 15px 0;">${dataUrl3d
                    ? `<img src="${dataUrl3d}" alt="Maquete 3D" style="max-width: 100%; max-height: 130mm; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 4px;">`
                    : '<p style="padding: 40px; background: #f1f5f9; border-radius: 8px;">Imagem 3D indisponível: abra a aba da maquete 3D antes de imprimir.</p>'}</div>` });

            // Carga instalada = soma das potências dos circuitos do QDT (mesmo valor da aba QDT)
            const totalPot = (state.circuitosCalculados || []).reduce((s, c) => s + (Number(c.potVal) || 0), 0);
            folhas.push({ aba: 'alimentador', cor: '#d97706', titulo: 'QUADRO DE CARGAS E PROTEÇÃO', direita: `CARGA INSTALADA: ${(totalPot / 1000).toFixed(2).replace('.', ',')} kVA`,
                corpo: `<div style="margin: 10px 0;">${htmlQuadrosParaImpressao()}</div>
                    ${demandaPrancha && demandaPrancha.fatores ? `<p class="demanda-prancha" style="font-size: 8pt; margin: 4px 0 0;"><strong>DEMANDA PROVÁVEL: ${demandaPrancha.demandaTotalkVA.toFixed(2).replace('.', ',')} kVA</strong> — ${escHtml(demandaPrancha.concessionaria.nome)}, categoria ${escHtml(demandaPrancha.categoriaAtend.id)} (${escHtml(demandaPrancha.categoriaAtend.disj)}). Fatores de demanda: ${escHtml(demandaPrancha.fatores.resumo)}.</p>` : ''}` });

            const thMat = t => `<th style="padding: 6px; border: 1px solid #334155;">${t}</th>`;
            folhas.push({ aba: 'materiais', cor: '#7c3aed', titulo: 'LISTA DE MATERIAIS E ORÇAMENTO', direita: 'QUANTIDADES COM A SOBRA DE COMPRA',
                corpo: `<div style="margin: 10px 0;">
                        <table style="width: 100%; font-size: 8pt; border-collapse: collapse; text-align: left;">
                            <thead><tr style="background: #0f172a; color: #ffffff;">${['Categoria', 'Descrição do material', 'Especificação técnica', 'Quantidade', 'Unidade'].map(thMat).join('')}</tr></thead>
                            <tbody>${gerarLinhasTabelaPdfMateriais()}</tbody>
                        </table>
                        ${typeof htmlMaoDeObraParaImpressao === 'function' ? htmlMaoDeObraParaImpressao() : ''}
                    </div>` });

            const h4 = t => `<h4 style="font-size: 9pt; font-weight: bold; margin: 8px 0 4px 0; color: #0f172a;">${t}</h4>`;
            folhas.push({ aba: 'duvidas', cor: '#be123c', titulo: 'MEMORIAL DE CÁLCULO E JUSTIFICATIVA DAS BITOLAS', direita: 'CRITÉRIOS: ABNT NBR 5410:2004',
                corpo: `<div style="font-size: 8pt; line-height: 1.5; color: #1e293b;">
                        ${h4('1. JUSTIFICATIVA TÉCNICA DAS BITOLAS ADOTADAS')}
                        ${htmlJustificativaBitolasImpressao()}
                        ${h4('2. CORES DOS CONDUTORES (ITEM 6.1.5.3)')}
                        <p style="margin: 0 0 6px 0;">
                            • <strong>Neutro</strong>: azul-claro, exclusivo do neutro.<br>
                            • <strong>Proteção (terra)</strong>: verde ou verde-amarelo, exclusivo da proteção.<br>
                            • <strong>Fase</strong>: preto, vermelho, branco ou cinza (escolha deste projeto; a norma aceita outras cores).<br>
                            • <strong>Retorno de lâmpada</strong>: amarelo, com o condutor de proteção em verde. Se a proteção for verde-amarela, use outra cor no retorno para não confundir.
                        </p>
                        ${h4('3. OCUPAÇÃO DE ELETRODUTOS E PROTEÇÃO DR')}
                        <p style="margin: 0 0 6px 0;">
                            • <strong>Taxa de ocupação (item 6.2.11.1.6)</strong>: soma das áreas externas dos condutores ≤ 53% (1 condutor), 31% (2) ou 40% (3 ou mais) da área interna do eletroduto; diâmetro calculado por circuito${state.trechoAgrupadoNBR ? ` e no trecho com os circuitos agrupados (${state.trechoAgrupadoNBR.rotulo})` : ''}.<br>
                            • <strong>Dispositivo DR 30 mA (item 5.1.3.2)</strong>: obrigatório nos circuitos de áreas molhadas, tomadas internas que alimentem áreas externas e tomadas externas.
                        </p>
                    </div>` });

            // AUTOMAÇÃO RESIDENCIAL (só quando incluída no projeto)
            const autom = (typeof obterResultadoAutomacao === 'function') ? obterResultadoAutomacao() : null;
            if (autom && typeof htmlPranchaAutomacao === 'function') {
                folhas.push({ aba: 'automacao', cor: '#475569', titulo: `AUTOMAÇÃO RESIDENCIAL (${escHtml(autom.tec.nome)})`, direita: `${autom.dispositivos.length} DISPOSITIVOS`, corpo: htmlPranchaAutomacao(autom, '') });
            }

            const total = String(folhas.length).padStart(2, '0');
            container.dataset.papel = papel;
            container.innerHTML = folhas.map((f, i) => {
                const num = String(i + 1).padStart(2, '0');
                return `<div class="folha-prancha-abnt folha-${papel.toLowerCase()}-${f.orientacao || 'paisagem'}" data-aba="${f.aba}"${f.pavId ? ` data-pavimento="${escHtml(f.pavId)}"` : ''}>${marcaPreliminar}
                    <div style="border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 6px; display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                        <div>
                            ${tituloPrancha}
                            <p style="font-size: 9pt; margin: 0; color: ${f.cor};">PRANCHA ${num}/${total} — ${f.titulo}</p>
                        </div>
                        <div style="text-align: right; font-size: 8pt; font-family: monospace;">${f.direita}</div>
                    </div>
                    ${f.corpo}
                    <div class="carimbo-tecnico" style="margin-top: 10px; padding: 8px; display: grid; grid-template-columns: 2fr 2fr 1fr 1fr; gap: 10px; font-size: 8pt; break-inside: avoid;">
                        <div><strong>OBRA:</strong> ${nomeObra}</div>
                        <div><strong>RESP. TÉCNICO:</strong> ${projetista}${documentoResp ? `<br><strong>ART/TRT:</strong> ${documentoResp}` : ''}${empresaCarimbo ? `<br><strong>EMPRESA:</strong> ${empresaCarimbo}` : ''}</div>
                        <div><strong>DATA:</strong> ${dataHoje}</div>
                        <div><strong>FOLHA:</strong> ${num} / ${total}</div>
                    </div>
                    ${avisoPrancha}
                </div>`;
            }).join('');
            return true;
        }

        function gerarLinhasTabelaPdfCircuitos(circuitos) {
            let html = '';
            (circuitos || []).forEach(c => {
                const rotulo = c.tipo === 'Iluminação' ? 'ILUM' : c.tipo;
                const obrigatorio = c.idrTag && c.idrTag.includes('Obrigatório');
                const alerta = (c.alertas && c.alertas.length)
                    ? `<br><span style="color: #dc2626; font-weight: bold;">⚠ ${c.alertas.join(' ')}</span>` : '';
                html += `<tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 5px; font-weight: bold;">C${c.num}</td>
                    <td style="padding: 5px;">${c.nome}${alerta}</td>
                    <td style="padding: 5px;">${rotulo}</td>
                    <td style="padding: 5px;">${c.pot}</td>
                    <td style="padding: 5px;">${c.polos === '3P' ? '3F ' : ''}${c.tensao} V</td>
                    <td style="padding: 5px;">${c.fase || ''}</td>
                    <td style="padding: 5px;">${c.ibVal.toFixed(1).replace('.', ',')}</td>
                    <td style="padding: 5px; white-space: nowrap;">${c.polos || ''} ${c.curva || ''} ${c.disjuntor} A</td>
                    <td style="padding: 5px; font-weight: bold; white-space: nowrap;">${c.cabo.replace('.', ',')}</td>
                    <td style="padding: 5px;">${c.deltaVPct.toFixed(1).replace('.', ',')}%</td>
                    <td style="padding: 5px; color: ${obrigatorio ? '#dc2626' : '#059669'}; font-weight: bold;">${c.idrTag}</td>
                </tr>`;
            });
            return html;
        }

        function gerarLinhasTabelaPdfMateriais() {
            const mats = state.quantitativoMateriaisDetalhado || [];
            if (!mats.length) return '<tr><td colspan="5" style="padding: 10px; text-align: center; color: #475569;">Nenhum material: lance os cômodos e os pontos elétricos na planta.</td></tr>';
            const unidades = { m: 'metros', un: 'unidades' };
            return mats.map(it => `<tr style="border-bottom: 1px solid #e2e8f0;">
                        <td style="padding: 5px; font-weight: bold;">${escHtml(it.categoria || '')}</td>
                        <td style="padding: 5px;">${escHtml(it.item || '')}</td>
                        <td style="padding: 5px; color: #475569;">${escHtml(it.especificacao || '')}</td>
                        <td style="padding: 5px; font-weight: bold; text-align: right;">${it.qtdTotal || it.qtdCalculada || 0}</td>
                        <td style="padding: 5px;">${escHtml(unidades[it.unidade] || it.unidade || 'un')}</td>
                    </tr>`).join('');
        }

        function setupFormulario() {
            const form = document.getElementById('formComodo');
            if (!form) return;

            form.addEventListener('submit', (e) => {
                e.preventDefault();
                const nome = document.getElementById('txtNome').value.trim() || 'Novo Ambiente';
                const tipo = document.getElementById('selTipo').value;
                const selPav = document.getElementById('selComodoPavimento');
                const destinoPavId = (selPav && selPav.value) ? selPav.value : state.pavimentoAtivoId;

                const largura = parseFloat(document.getElementById('numLargura').value) || 4;
                const comprimento = parseFloat(document.getElementById('numComprimento').value) || 4;
                const area = largura * comprimento;
                const perimetro = 2 * (largura + comprimento);

                const cargasSalvar = JSON.parse(JSON.stringify(state.cargasFormulario));

                const selPassagem = document.getElementById('selPassagemTomadasComodo');
                const passagemTomadas = selPassagem ? selPassagem.value : 'horizontal';

                const selEspComodo = document.getElementById('selEspessuraParedeComodo');
                let espessuraComodo = null;
                if (selEspComodo && selEspComodo.value !== 'padrao') {
                    espessuraComodo = parseFloat(selEspComodo.value) || null;
                }

                if (state.comodoEmEdicaoId !== null) {
                    const idx = state.comodos.findIndex(c => String(c.id) === String(state.comodoEmEdicaoId));
                    if (idx !== -1) {
                        state.comodos[idx].nome = nome;
                        state.comodos[idx].tipo = tipo;
                        state.comodos[idx].pavimentoId = destinoPavId;
                        state.comodos[idx].largura = largura;
                        state.comodos[idx].comprimento = comprimento;
                        state.comodos[idx].area = area;
                        state.comodos[idx].perimetro = perimetro;
                        state.comodos[idx].cargas = cargasSalvar;
                        state.comodos[idx].passagemTomadas = passagemTomadas;
                        state.comodos[idx].espessuraParede = espessuraComodo;
                    }
                    fecharModalComodo();
                } else {
                    const comodoId = Date.now();
                    const comodosAndar = state.comodos.filter(c => c.pavimentoId === destinoPavId);
                    const novox = 120 + (comodosAndar.length % 3) * 230;
                    const novoy = 80 + Math.floor(comodosAndar.length / 3) * 200;

                    const novoComodo = {
                        id: comodoId,
                        pavimentoId: destinoPavId,
                        nome,
                        tipo,
                        largura,
                        comprimento,
                        area,
                        perimetro,
                        x: novox,
                        y: novoy,
                        cargas: cargasSalvar,
                        passagemTomadas: passagemTomadas,
                        espessuraParede: espessuraComodo
                    };
                    state.comodos.push(novoComodo);
                    gerarPontosEletricosParaComodo(novoComodo);
                    fecharModalComodo();
                }

                detectarProximidadeComodos();
                atualizarTudo();
                reconstruirCena3D();
            });

        }

        /** Afastamento dos pontos até a parede (px): 0,25 m, em qualquer zoom; menos em cômodo muito estreito. */
        function recuoDaParede(c) {
            return Math.min(0.25, Math.min(c.largura, c.comprimento) * 0.25) * (state.escala || 40);
        }

        function gerarPontosEletricosParaComodo(c) {
            const w = c.largura * state.escala;
            const h = c.comprimento * state.escala;
            // NBR 5410 item 9.5.2.2.1: quantidade mínima de tomadas pela função do ambiente (js/nbr5410.js)
            const qtdTugs = NBR5410.tomadasMinimas(c.nome, c.area, c.perimetro);
            const potsTugs = NBR5410.potenciasTomadas(c.nome, qtdTugs, 0);
            // destinação de cada tomada pelo uso do ambiente (geladeira, cabeceira, TV...)
            const destinosTugs = NBR5410.destinacoesTomadas(c.nome, qtdTugs, 0);
            const margem = recuoDaParede(c);

            // 1. PONTO DE ILUMINAÇÃO CENTRAL NBR 5410 (PERSISTENTE EM state.pontosEletricos)
            const jaTemIlum = state.pontosEletricos.some(p => p.comodoId === c.id && p.tipo === 'ILUM');
            if (!jaTemIlum) {
                state.pontosEletricos.push({
                    id: 'pt_ilum_' + c.id + '_' + Date.now(),
                    comodoId: c.id,
                    pavimentoId: c.pavimentoId || 'terreo',
                    tipo: 'ILUM',
                    nome: `Iluminação ${c.nome}`,
                    pot: 100 + (c.area >= 6 ? Math.floor((c.area - 6) / 4) * 60 : 0),
                    tensao: 127,
                    altura: 'teto',
                    x: c.x + w / 2,
                    y: c.y + h / 2
                });
            }

            // 1.1 INTERRUPTOR SIMPLES COM RETORNO DE LÂMPADA (NBR 5410 / NBR 5444)
            const jaTemInt = state.pontosEletricos.some(p => p.comodoId === c.id && p.tipo === 'INTERRUPTOR');
            if (!jaTemInt) {
                const letraComando = String.fromCharCode(97 + (state.comodos.findIndex(cm => cm.id === c.id) % 26));
                state.pontosEletricos.push({
                    id: 'pt_int_' + c.id + '_' + Date.now(),
                    comodoId: c.id,
                    pavimentoId: c.pavimentoId || 'terreo',
                    tipo: 'INTERRUPTOR',
                    nome: `Interruptor ${c.nome}`,
                    comando: letraComando,
                    pot: 0,
                    tensao: 127,
                    altura: 'media',
                    x: c.x + margem,
                    y: c.y + h - margem
                });
            }

            // 2. TOMADAS TUG DISTRIBUÍDAS UNIFORMEMENTE PELO PERÍMETRO (item 9.5.2.2.1: "espaçados
            // tão uniformemente quanto possível"; antes havia só 6 posições fixas e cozinhas
            // grandes ficavam abaixo do mínimo)
            const posicoesParede = [];
            const wi = Math.max(1, w - 2 * margem), hi = Math.max(1, h - 2 * margem);
            const perPx = 2 * (wi + hi);
            for (let k = 0; k < qtdTugs; k++) {
                let d = ((k + 0.5) / qtdTugs) * perPx;
                let x, y;
                if (d < wi) { x = c.x + margem + d; y = c.y + h - margem; }
                else if ((d -= wi) < hi) { x = c.x + w - margem; y = c.y + h - margem - d; }
                else if ((d -= hi) < wi) { x = c.x + w - margem - d; y = c.y + margem; }
                else { d -= wi; x = c.x + margem; y = c.y + margem + d; }
                posicoesParede.push({ x, y });
            }

            for (let i = 0; i < posicoesParede.length; i++) {
                const pt = posicoesParede[i];
                state.pontosEletricos.push({
                    id: 'pt_' + Date.now() + '_' + Math.floor(Math.random() * 10000) + '_' + i,
                    comodoId: c.id,
                    pavimentoId: c.pavimentoId || 'terreo',
                    tipo: 'TUG',
                    nome: `TUG ${destinosTugs[i].destino}`,
                    destino: destinosTugs[i].destino,
                    pot: potsTugs[i] || 100,                 // item 9.5.2.2.2
                    tensao: 127,
                    altura: destinosTugs[i].altura,
                    x: pt.x,
                    y: pt.y
                });
            }

            // 3. CARGAS ESPECÍFICAS (TUE)
            if (c.cargas && c.cargas.length > 0) {
                c.cargas.forEach((cg, idx) => {
                    if (cg.tipo === 'TUE') {
                        state.pontosEletricos.push({
                            id: 'pt_tue_' + Date.now() + '_' + idx,
                            comodoId: c.id,
                            pavimentoId: c.pavimentoId || 'terreo',
                            tipo: 'TUE',
                            nome: cg.nome,
                            pot: cg.potencia,
                            tensao: cg.tensao || 220,
                            ...(Number(cg.fases) === 3 ? { fases: 3 } : {}),
                            altura: cg.altura || 'alta',
                            x: c.x + w - margem,
                            y: c.y + Math.min(h - margem, margem + (0.3 + idx * 0.55) * state.escala)
                        });
                    }
                });
            }
        }

        function limparCamposFormulario() {
            document.getElementById('txtNome').value = '';
            document.getElementById('selTipo').value = 'geral';
            document.getElementById('numLargura').value = '4.0';
            document.getElementById('numComprimento').value = '4.0';
            document.getElementById('txtCargaNome').value = '';
            document.getElementById('numCargaPot').value = '';
            document.getElementById('selSugestaoBR').value = '';
        }

        // CARREGA PLANTA DE EXEMPLO COMPLETA COM 2 PAVIMENTOS (TÉRREO E SUPERIOR)
        function carregarExemploInicial() {
            state.comodoEmEdicaoId = null;
            state.cargasFormulario = [];
            state.pontosEletricos = [];
            state.eletrodutoWaypoints = {};
            atualizarModoFormulario(false);

            state.pavimentos = [
                { id: 'terreo', nome: 'Pavimento Térreo', nivel: 0, alturaPeDireito: 2.8, temLajePiso: true, tipoLajePiso: 'concreto', espessuraLajePiso: 0.20, temLajeTeto: true, tipoLajeTeto: 'concreto', espessuraLajeTeto: 0.15, tipoPassagemCabos: 'teto' },
                { id: 'superior', nome: '1º Pavimento (Superior)', nivel: 1, alturaPeDireito: 2.8, temLajePiso: true, tipoLajePiso: 'concreto', espessuraLajePiso: 0.20, temLajeTeto: true, tipoLajeTeto: 'concreto', espessuraLajeTeto: 0.15, tipoPassagemCabos: 'teto' }
            ];

            state.comodos = [
                // 1. PAVIMENTO TÉRREO
                {
                    id: 1,
                    pavimentoId: 'terreo',
                    nome: 'Sala de Estar',
                    tipo: 'geral',
                    largura: 4.5,
                    comprimento: 4.0,
                    area: 18.0,
                    perimetro: 17.0,
                    x: 100,
                    y: 160,
                    cargas: [
                        { id: 'c1', nome: 'Smart TV 55" LED', tipo: 'TUG', potencia: 120, tensao: 127, altura: 'media' },
                        { id: 'c2', nome: 'Ar Condicionado 12.000 BTU', tipo: 'TUE', potencia: 1150, tensao: 220, altura: 'alta' }
                    ]
                },
                {
                    id: 2,
                    pavimentoId: 'terreo',
                    nome: 'Cozinha',
                    tipo: 'servico',
                    largura: 3.5,
                    comprimento: 4.0,
                    area: 14.0,
                    perimetro: 15.0,
                    x: 280,
                    y: 160,
                    cargas: [
                        { id: 'c3', nome: 'Torneira Elétrica Cozinha', tipo: 'TUE', potencia: 5500, tensao: 220, altura: 'media' },
                        { id: 'c4', nome: 'Forno Elétrico de Embutir', tipo: 'TUE', potencia: 2800, tensao: 220, altura: 'media' },
                        { id: 'c5', nome: 'Geladeira Frost Free', tipo: 'TUG', potencia: 300, tensao: 127, altura: 'media' }
                    ]
                },
                {
                    id: 3,
                    pavimentoId: 'terreo',
                    nome: 'Banheiro Social',
                    tipo: 'servico',
                    largura: 2.0,
                    comprimento: 3.0,
                    area: 6.0,
                    perimetro: 10.0,
                    x: 420,
                    y: 160,
                    cargas: [
                        { id: 'c6', nome: 'Chuveiro Elétrico Térreo', tipo: 'TUE', potencia: 6800, tensao: 220, altura: 'alta' }
                    ]
                },

                // garagem na frente, sob o Dormitório 2 do andar de cima
                {
                    id: 7,
                    pavimentoId: 'terreo',
                    nome: 'Garagem',
                    tipo: 'geral',
                    largura: 3.5,
                    comprimento: 5.0,
                    area: 17.5,
                    perimetro: 17.0,
                    x: 100,
                    y: 320,
                    cargas: []
                },

                // 2. 1º PAVIMENTO (SUPERIOR)
                {
                    id: 4,
                    pavimentoId: 'superior',
                    nome: 'Suíte Master (Superior)',
                    tipo: 'geral',
                    largura: 4.5,
                    comprimento: 4.0,
                    area: 18.0,
                    perimetro: 17.0,
                    x: 100,
                    y: 160,
                    cargas: [
                        { id: 'c7', nome: 'Ar Condicionado Inverter 18.000 BTU', tipo: 'TUE', potencia: 1700, tensao: 220, altura: 'alta' },
                        { id: 'c8', nome: 'Smart TV Suíte', tipo: 'TUG', potencia: 100, tensao: 127, altura: 'media' }
                    ]
                },
                {
                    id: 5,
                    pavimentoId: 'superior',
                    nome: 'Banheiro da Suíte',
                    tipo: 'servico',
                    largura: 2.5,
                    comprimento: 4.0,
                    area: 10.0,
                    perimetro: 13.0,
                    x: 280,
                    y: 160,
                    cargas: [
                        { id: 'c9', nome: 'Chuveiro Elétrico Turbo Master', tipo: 'TUE', potencia: 7500, tensao: 220, altura: 'alta' },
                        { id: 'c10', nome: 'Hidromassagem', tipo: 'TUE', potencia: 1500, tensao: 220, altura: 'baixa' }
                    ]
                },
                {
                    id: 6,
                    pavimentoId: 'superior',
                    nome: 'Dormitório 2 (Superior)',
                    tipo: 'geral',
                    largura: 3.5,
                    comprimento: 3.5,
                    area: 12.25,
                    perimetro: 14.0,
                    x: 100,
                    y: 320,
                    cargas: [
                        { id: 'c11', nome: 'Ar Condicionado Inverter 9.000 BTU', tipo: 'TUE', potencia: 900, tensao: 220, altura: 'alta' }
                    ]
                }
            ];

            // Gerar tomadas automáticas para todos os cômodos de ambos os pavimentos
            state.comodos.forEach(c => gerarPontosEletricosParaComodo(c));

            // lote de 13 × 25 m: a casa fica dentro dos recuos (1,5 m nas laterais, 3 m nos fundos e 4 m na frente)
            Object.assign(state.terreno, { largura: 13.0, comprimento: 25.0, recuoFrontal: 4.0, recuoLateral: 1.5, recuoFundos: 3.0, x: 40, y: 40 });
            // quadro na parede da sala ao lado da cozinha, prumada junto dele e entrada de energia na frente do lote
            state.qdtPos = { x: 233, y: 290, w: 45, h: 26 };
            state.prumadaPos = { x: 265, y: 270, w: 20, h: 20 };
            Object.assign(state.alimentacaoExterna, { x: 52, y: 1000, sistema: 'trifasico' });

            // Escada Arquitetônica interligando Sala de Estar (Térreo) ao Pavimento Superior
            state.escadas = [
                {
                    id: 'escada_exemplo_1',
                    comodoId: 1,
                    comodoNome: 'Sala de Estar',
                    pavimentoOrigemId: 'terreo',
                    pavimentoDestinoId: 'superior',
                    x: 110,
                    y: 190,
                    largura: 0.95,
                    comprimento: 2.60,
                    direcao: 'H_DIR',
                    orientacao: 'H',
                    numDegraus: 16
                }
            ];

            renderizarSeletorPavimentos();
            detectarProximidadeComodos();
            atualizarTudo();
            reconstruirCena3D();
        }

        // EVENTOS NO CANVAS CAD 2D (Aba 1) - ARRASTAR E REDIMENSIONAR CÔMODOS
        function setupCanvasEvents() {
            const canvas = document.getElementById('cadCanvas');
            if (!canvas) return;

            canvas.addEventListener('mousedown', (e) => {
                const rect = canvas.getBoundingClientRect();
                const scaleX = larguraLogicaCanvas(canvas) / rect.width;
                const scaleY = alturaLogicaCanvas(canvas) / rect.height;
                const mx = (e.clientX - rect.left) * scaleX;
                const my = (e.clientY - rect.top) * scaleY;

                if (state.ferramentaAtiva === 'draw') {
                    state.linhaAtual = [{ x: mx, y: my, pavimentoId: state.pavimentoAtivoId }];
                    return;
                }

                // 1. Arrastar Alimentação Externa (visível no térreo)
                if (state.pavimentoAtivoId === 'terreo') {
                    const alim = state.alimentacaoExterna;
                    if (mx >= alim.x && mx <= alim.x + alim.w && my >= alim.y && my <= alim.y + alim.h) {
                        state.arrastando = { tipo: 'alimExterna' };
                        state.offsetArrasto = { x: mx - alim.x, y: my - alim.y };
                        return;
                    }
                }

                // 2. Arrastar QDT ou Prumada
                if (mx >= state.qdtPos.x && mx <= state.qdtPos.x + state.qdtPos.w && my >= state.qdtPos.y && my <= state.qdtPos.y + state.qdtPos.h) {
                    state.arrastando = { tipo: 'qdt' };
                    state.offsetArrasto = { x: mx - state.qdtPos.x, y: my - state.qdtPos.y };
                    return;
                }

                // 2b. Arrastar Prumada (somente se ativa)
                if (state.prumadaAtiva !== false) {
                    const distPru = Math.sqrt(Math.pow(mx - state.prumadaPos.x, 2) + Math.pow(my - state.prumadaPos.y, 2));
                    if (distPru <= 14) {
                        state.arrastando = { tipo: 'prumada' };
                        state.offsetArrasto = { x: mx - state.prumadaPos.x, y: my - state.prumadaPos.y };
                        return;
                    }
                }

                // 2c. Excluir Escada pelo botão [x]
                if (state.escadas && state.escadas.length > 0) {
                    for (let esc of state.escadas) {
                        const ehOrigem = (esc.pavimentoOrigemId === state.pavimentoAtivoId);
                        const ehDestino = (esc.pavimentoDestinoId === state.pavimentoAtivoId);
                        if (!ehOrigem && !ehDestino) continue;

                        const isVert = (esc.orientacao === 'V');
                        const wPx = (isVert ? esc.largura : esc.comprimento) * state.escala;
                        const btnBx = esc.x + wPx - 9;
                        const btnBy = esc.y + 9;
                        const distBtn = Math.sqrt(Math.pow(mx - btnBx, 2) + Math.pow(my - btnBy, 2));
                        if (distBtn <= 14) {
                            if (confirm(`Deseja remover a escada do cômodo "${esc.comodoNome}"?`)) {
                                removerEscadaId(esc.id);
                            }
                            return;
                        }
                    }
                }

                // 3. Clicar em Transições
                for (let t of state.transicoes.filter(tr => tr.pavimentoId === state.pavimentoAtivoId)) {
                    const distTrans = Math.sqrt(Math.pow(mx - t.x, 2) + Math.pow(my - t.y, 2));
                    if (distTrans <= 20) {
                        abrirModalTransicao(t.key, t.nomeA, t.nomeB);
                        return;
                    }
                }

                // 4. Redimensionar ou Arrastar Cômodos do pavimento ativo
                const comodosAndar = state.comodos.filter(c => c.pavimentoId === state.pavimentoAtivoId);
                
                // Primeiro testa alça de redimensionamento no canto inferior direito (SE)
                for (let c of comodosAndar) {
                    if (c.fixado || state.comodosFixados) continue;
                    const cw = c.largura * state.escala;
                    const ch = c.comprimento * state.escala;
                    const seX = c.x + cw;
                    const seY = c.y + ch;
                    if (Math.abs(mx - seX) <= 14 && Math.abs(my - seY) <= 14) {
                        state.arrastando = {
                            tipo: 'resize_comodo',
                            comodo: c,
                            startMx: mx,
                            startMy: my,
                            startW: c.largura,
                            startH: c.comprimento
                        };
                        return;
                    }
                }

                // Segundo testa o corpo do cômodo para arrastar ou selecionar
                for (let c of comodosAndar) {
                    const cw = c.largura * state.escala;
                    const ch = c.comprimento * state.escala;
                    if (mx >= c.x && mx <= c.x + cw && my >= c.y && my <= c.y + ch) {
                        // 1. Verifica clique no botão [✕] de exclusão rápida se estiver selecionado
                        if (String(state.comodoEmEdicaoId) === String(c.id)) {
                            const btnSize = 22;
                            const btnX = c.x + cw - btnSize - 2;
                            const btnY = c.y + 2;
                            if (mx >= btnX && mx <= btnX + btnSize && my >= btnY && my <= btnY + btnSize) {
                                removerComodoId(c.id);
                                return;
                            }
                        }

                        // 2. Seleciona o cômodo na planta e na barra lateral
                        state.comodoEmEdicaoId = c.id;
                        state.pontoSelecionadoId = null;
                        desenharCAD();
                        desenharInstalacoes();
                        renderListaComodosSidebar();

                        // 3. Se estiver com bloqueio de modificação (fixado), impede arrasto
                        if (c.fixado || state.comodosFixados) {
                            mostrarNotificacaoToast(`🔒 Cômodo "${c.nome}" selecionado (posição travada). Clique no [✕] vermelho ou pressione [Delete] para excluir.`, 'info');
                            return;
                        }

                        // Verifica se já iniciou dentro do perímetro do lote
                        let iniciouNoLote = false;
                        if (state.terreno && state.terreno.ativo) {
                            const t = state.terreno;
                            const tw = (t.largura || 12.0) * state.escala;
                            const th = (t.comprimento || 25.0) * state.escala;
                            const tLeft = t.x !== undefined ? t.x : 40;
                            const tTop = t.y !== undefined ? t.y : 40;
                            const tRight = tLeft + tw;
                            const tBottom = tTop + th;
                            iniciouNoLote = (c.x >= tLeft - 2 && c.y >= tTop - 2 && (c.x + cw) <= tRight + 2 && (c.y + ch) <= tBottom + 2);
                        }

                        state.arrastando = {
                            tipo: 'move_comodo',
                            comodo: c,
                            iniciouNoLote: iniciouNoLote
                        };
                        state.offsetArrasto = { x: mx - c.x, y: my - c.y };
                        return;
                    }
                }

                // Clicou com botão esquerdo no espaço vazio: limpa seleção e move canvas (Pan)
                if (e.button === 0) {
                    if (state.comodoEmEdicaoId !== null) {
                        state.comodoEmEdicaoId = null;
                        desenharCAD();
                        desenharInstalacoes();
                        renderListaComodosSidebar();
                    }
                    state.arrastando = {
                        tipo: 'pan_canvas',
                        lastMx: mx,
                        lastMy: my
                    };
                    canvas.style.cursor = 'grabbing';
                }
            });

            canvas.addEventListener('dblclick', (e) => {
                const rect = canvas.getBoundingClientRect();
                const scaleX = larguraLogicaCanvas(canvas) / rect.width;
                const scaleY = alturaLogicaCanvas(canvas) / rect.height;
                const mx = (e.clientX - rect.left) * scaleX;
                const my = (e.clientY - rect.top) * scaleY;

                const comodosAndar = state.comodos.filter(c => c.pavimentoId === state.pavimentoAtivoId);
                for (let c of comodosAndar) {
                    const cw = c.largura * state.escala;
                    const ch = c.comprimento * state.escala;
                    if (mx >= c.x && mx <= c.x + cw && my >= c.y && my <= c.y + ch) {
                        // Abre pop-up para adição rápida de ponto elétrico ou edição
                        abrirModalAdicionarPontoRapido(c, mx, my);
                        return;
                    }
                }
            });

            // Menu de contexto com botão direito do mouse no canvas CAD
            canvas.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                const rect = canvas.getBoundingClientRect();
                const scaleX = larguraLogicaCanvas(canvas) / rect.width;
                const scaleY = alturaLogicaCanvas(canvas) / rect.height;
                const mx = (e.clientX - rect.left) * scaleX;
                const my = (e.clientY - rect.top) * scaleY;

                const comodosAndar = state.comodos.filter(c => c.pavimentoId === state.pavimentoAtivoId);
                for (let i = comodosAndar.length - 1; i >= 0; i--) {
                    const c = comodosAndar[i];
                    const cw = c.largura * state.escala;
                    const ch = c.comprimento * state.escala;
                    if (mx >= c.x && mx <= c.x + cw && my >= c.y && my <= c.y + ch) {
                        abrirMenuContextoComodo(c, e.clientX, e.clientY);
                        return;
                    }
                }
                fecharMenuContextoComodo();
            });

            canvas.addEventListener('mousemove', (e) => {
                const rect = canvas.getBoundingClientRect();
                const scaleX = larguraLogicaCanvas(canvas) / rect.width;
                const scaleY = alturaLogicaCanvas(canvas) / rect.height;
                const mx = (e.clientX - rect.left) * scaleX;
                const my = (e.clientY - rect.top) * scaleY;

                if (state.ferramentaAtiva === 'draw' && state.linhaAtual) {
                    state.linhaAtual.push({ x: mx, y: my, pavimentoId: state.pavimentoAtivoId });
                    desenharCAD();
                    return;
                }

                // Atualização dinâmica de cursor quando não estiver arrastando
                if (!state.arrastando) {
                    const comodosAndar = state.comodos.filter(c => c.pavimentoId === state.pavimentoAtivoId);
                    let sobreAlca = false;
                    let sobreComodo = false;

                    for (let c of comodosAndar) {
                        const cw = c.largura * state.escala;
                        const ch = c.comprimento * state.escala;
                        const seX = c.x + cw;
                        const seY = c.y + ch;
                        if (Math.abs(mx - seX) <= 14 && Math.abs(my - seY) <= 14) {
                            sobreAlca = true;
                            break;
                        }
                        if (mx >= c.x && mx <= c.x + cw && my >= c.y && my <= c.y + ch) {
                            sobreComodo = true;
                        }
                    }

                    if (sobreAlca) {
                        canvas.style.cursor = 'nwse-resize';
                    } else if (sobreComodo) {
                        canvas.style.cursor = 'move';
                    } else if (mx >= state.qdtPos.x && mx <= state.qdtPos.x + state.qdtPos.w && my >= state.qdtPos.y && my <= state.qdtPos.y + state.qdtPos.h) {
                        canvas.style.cursor = 'grab';
                    } else {
                        canvas.style.cursor = 'grab';
                    }
                    return;
                }

                const arr = state.arrastando;

                if (arr.tipo === 'pan_canvas') {
                    const dx = mx - arr.lastMx;
                    const dy = my - arr.lastMy;
                    arr.lastMx = mx;
                    arr.lastMy = my;
                    moverProjetoOffset(dx, dy);
                    desenharCAD();
                    desenharInstalacoes();
                    return;
                } else if (arr.tipo === 'alimExterna') {
                    state.alimentacaoExterna.x = mx - state.offsetArrasto.x;
                    state.alimentacaoExterna.y = my - state.offsetArrasto.y;
                    desenharCAD();
                    desenharInstalacoes();
                    atualizarTabelas();
                } else if (arr.tipo === 'qdt') {
                    state.qdtPos.x = mx - state.offsetArrasto.x;
                    state.qdtPos.y = my - state.offsetArrasto.y;
                    desenharCAD();
                    desenharInstalacoes();
                    atualizarTabelas();
                } else if (arr.tipo === 'prumada') {
                    state.prumadaPos.x = mx - state.offsetArrasto.x;
                    state.prumadaPos.y = my - state.offsetArrasto.y;
                    desenharCAD();
                    desenharInstalacoes();
                    atualizarTabelas();
                } else if (arr.tipo === 'resize_comodo') {
                    const c = arr.comodo;
                    if (c.fixado || state.comodosFixados) return;

                    const deltaW = (mx - arr.startMx) / state.escala;
                    const deltaH = (my - arr.startMy) / state.escala;
                    const snapRes = calcularEncaixeResizeMagnetico(c, arr.startW + deltaW, arr.startH + deltaH, state.escala);
                    let novaLarg = snapRes.largura;
                    let novoComp = snapRes.comprimento;
                    state.linhasGuiaMagnetica = snapRes.guias;

                    // Restrição ao perímetro do lote: não permitir expandir para fora do lote se estiver dentro
                    if (state.terreno && state.terreno.ativo) {
                        const t = state.terreno;
                        const tw = (t.largura || 12.0) * state.escala;
                        const th = (t.comprimento || 25.0) * state.escala;
                        const tLeft = t.x !== undefined ? t.x : 40;
                        const tTop = t.y !== undefined ? t.y : 40;
                        const tRight = tLeft + tw;
                        const tBottom = tTop + th;
                        if (c.x >= tLeft - 2 && c.y >= tTop - 2) {
                            const maxLarg = Math.max(0.5, (tRight - c.x) / state.escala);
                            const maxComp = Math.max(0.5, (tBottom - c.y) / state.escala);
                            novaLarg = Math.min(novaLarg, maxLarg);
                            novoComp = Math.min(novoComp, maxComp);
                        }
                    }

                    const oldW = c.largura;
                    const oldH = c.comprimento;

                    if (novaLarg !== c.largura || novoComp !== c.comprimento) {
                        const propX = novaLarg / oldW;
                        const propY = novoComp / oldH;
                        c.largura = novaLarg;
                        c.comprimento = novoComp;
                        c.area = parseFloat((novaLarg * novoComp).toFixed(2));
                        c.perimetro = parseFloat((2 * (novaLarg + novoComp)).toFixed(2));

                        // Reposiciona proporcionalmente os pontos elétricos
                        state.pontosEletricos.forEach(pt => {
                            if (pt.comodoId === c.id) {
                                pt.x = c.x + (pt.x - c.x) * propX;
                                pt.y = c.y + (pt.y - c.y) * propY;
                            }
                        });

                        detectarProximidadeComodos();
                        desenharCAD();
                        desenharInstalacoes();
                        atualizarTabelas();
                        renderListaComodosSidebar();
                    } else if (state.linhasGuiaMagnetica.length > 0) {
                        desenharCAD();
                    }
                } else if (arr.tipo === 'move_comodo') {
                    const c = arr.comodo;
                    if (c.fixado || state.comodosFixados) return;

                    const snapPos = calcularEncaixeMagnetico(c, mx - state.offsetArrasto.x, my - state.offsetArrasto.y, c.largura, c.comprimento, state.escala);
                    let novoX = snapPos.x;
                    let novoY = snapPos.y;
                    state.linhasGuiaMagnetica = snapPos.guias;

                    // Restrição estrita ao perímetro do lote:
                    // "Após o cômodo estar dentro do perímetro não permitir movimentação para fora"
                    if (state.terreno && state.terreno.ativo) {
                        const t = state.terreno;
                        const tw = (t.largura || 12.0) * state.escala;
                        const th = (t.comprimento || 25.0) * state.escala;
                        const tLeft = t.x !== undefined ? t.x : 40;
                        const tTop = t.y !== undefined ? t.y : 40;
                        const tRight = tLeft + tw;
                        const tBottom = tTop + th;
                        const cw = c.largura * state.escala;
                        const ch = c.comprimento * state.escala;

                        // Se o cômodo entrou no perímetro do lote ou já iniciou nele, retém estritamente dentro
                        if (!arr.iniciouNoLote) {
                            if (novoX >= tLeft - 2 && novoY >= tTop - 2 && (novoX + cw) <= tRight + 2 && (novoY + ch) <= tBottom + 2) {
                                arr.iniciouNoLote = true;
                            }
                        }

                        if (arr.iniciouNoLote) {
                            if (cw <= tw) {
                                novoX = Math.max(tLeft, Math.min(tRight - cw, novoX));
                            }
                            if (ch <= th) {
                                novoY = Math.max(tTop, Math.min(tBottom - ch, novoY));
                            }
                        }
                    }

                    const diffX = novoX - c.x;
                    const diffY = novoY - c.y;

                    if (diffX !== 0 || diffY !== 0) {
                        c.x = novoX;
                        c.y = novoY;

                        state.pontosEletricos.forEach(pt => {
                            if (pt.comodoId === c.id) {
                                pt.x += diffX;
                                pt.y += diffY;
                            }
                        });

                        detectarProximidadeComodos();
                        desenharCAD();
                        desenharInstalacoes();
                        atualizarTabelas();
                    } else if (state.linhasGuiaMagnetica.length > 0) {
                        desenharCAD();
                    }
                }
            });

            canvas.addEventListener('mouseleave', () => {
                const tooltip = document.getElementById('tooltipInstalacoesCanvas');
                if (tooltip) tooltip.classList.add('hidden');
                if (state.linhasGuiaMagnetica && state.linhasGuiaMagnetica.length > 0) {
                    state.linhasGuiaMagnetica = [];
                    desenharCAD();
                }
            });

            canvas.addEventListener('mouseup', () => {
                state.linhasGuiaMagnetica = [];
                if (state.linhaAtual) {
                    state.linhasMaoLivre.push(state.linhaAtual);
                    state.linhaAtual = null;
                }
                if (state.arrastando) {
                    const eraPan = (state.arrastando.tipo === 'pan_canvas');
                    state.arrastando = null;
                    if (!eraPan) {
                        reconstruirCena3D();
                        salvarProjetoSilencioso();
                    }
                    desenharCAD();
                    desenharInstalacoes();
                }
                canvas.style.cursor = 'grab';
            });
        }

        // EVENTOS NO CANVAS DE INSTALAÇÕES 2D (Aba 2) - SUPORTA ARRASTAR/REDIMENSIONAR CÔMODOS
        
