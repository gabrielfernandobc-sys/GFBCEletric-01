/* PRO-ELÉTRICA CAD — 21-escritorio-proposta.js
   Identidade do escritório (logotipo, razão social, CPF/CNPJ e contatos) nas pranchas, no
   memorial, na planilha e na proposta; e a proposta comercial para o cliente final (escopo,
   valores com BDI e desconto, condições, assinaturas), impressa em PDF pelo navegador.
   Cálculos da proposta: js/proposta.js. Dados do escritório: banco local (js/armazenamento.js);
   a proposta de cada obra fica no próprio projeto (state.projetoAtual.proposta).
   Script clássico (escopo global compartilhado): os módulos de js/app/ são
   carregados em ordem numérica pelo index.html e dependem dessa ordem. */

        const CHAVE_PERFIL_ESCRITORIO = 'proeletrica_perfil_escritorio';
        const CAMPOS_ESCRITORIO = ['nomeEmpresa', 'documento', 'endereco', 'cidade', 'telefone', 'email', 'site'];
        const LOGO_MAX = { largura: 600, altura: 240 };

        // ---------------------------------------------------------------------
        // Dados do escritório
        // ---------------------------------------------------------------------
        function obterPerfilEscritorio() {
            try { return JSON.parse(ArmazenamentoProjetos.getItem(CHAVE_PERFIL_ESCRITORIO) || '{}') || {}; } catch (e) { return {}; }
        }

        function gravarPerfilEscritorio(perfil) {
            return ArmazenamentoProjetos.setItem(CHAVE_PERFIL_ESCRITORIO, JSON.stringify(perfil)).catch(() => {
                mostrarNotificacaoToast('Os dados do escritório não foram salvos no navegador.', 'erro');
            });
        }

        /** Só aceita a imagem do logotipo como data URL PNG/JPEG (vai direto para o HTML das pranchas). */
        function logoSeguro(perfil) {
            const logo = perfil && perfil.logo;
            return /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(logo || '')) ? logo : '';
        }

        function escritorioPreenchido(perfil) {
            const p = perfil || obterPerfilEscritorio();
            return !!(p.nomeEmpresa || logoSeguro(p));
        }

        /** "Elétrica Silva Ltda — CNPJ 11.222.333/0001-81 — (31) 99999-0000 — contato@..." */
        function textoContatoEscritorio(perfil, incluirNome) {
            const p = perfil || obterPerfilEscritorio();
            const doc = p.documento ? Proposta.validarDocumento(p.documento) : null;
            return [incluirNome ? p.nomeEmpresa : '', doc && doc.tipo ? `${doc.tipo} ${doc.formatado}` : (p.documento || ''),
                [p.endereco, p.cidade].filter(Boolean).join(' — '), p.telefone, p.email, p.site].filter(Boolean).join(' • ');
        }

        /** Cabeçalho com logotipo e nome do escritório (pranchas e proposta); null se não houver dados. */
        function cabecalhoEscritorioHtml(opcoes) {
            const op = opcoes || {};
            const p = obterPerfilEscritorio();
            if (!escritorioPreenchido(p)) return null;
            const logo = logoSeguro(p);
            return `<div style="display: flex; align-items: center; gap: 10px;">
                ${logo ? `<img src="${logo}" alt="" style="max-height: ${op.alturaLogo || 42}px; max-width: 180px; object-fit: contain;">` : ''}
                <div>
                    ${p.nomeEmpresa ? `<div style="font-size: ${op.tamanhoNome || '14pt'}; font-weight: 900; color: #0f172a; line-height: 1.1;">${escHtml(p.nomeEmpresa)}</div>` : ''}
                    ${op.comContato ? `<div style="font-size: 7.5pt; color: #475569; margin-top: 2px;">${escHtml(textoContatoEscritorio(p, false))}</div>` : ''}
                </div>
            </div>`;
        }

        function abrirDadosEscritorio() {
            renderizarDadosEscritorio();
            const modal = document.getElementById('modalEscritorio');
            if (modal) modal.classList.remove('hidden');
        }

        function fecharDadosEscritorio() {
            const modal = document.getElementById('modalEscritorio');
            if (modal) modal.classList.add('hidden');
            // o modal de impressão aberto por baixo mostra o novo responsável
            if (typeof preencherCamposResponsavelPdf === 'function') preencherCamposResponsavelPdf();
        }

        function renderizarDadosEscritorio() {
            const corpo = document.getElementById('corpoEscritorio');
            if (!corpo) return;
            const p = obterPerfilEscritorio();
            const resp = obterPerfilResponsavel();
            const logo = logoSeguro(p);
            const campo = (id, rotulo, valor, extra) => `
                <label class="flex flex-col gap-1 ${extra && extra.largo ? 'sm:col-span-2' : ''}">
                    <span class="text-[10px] text-slate-400">${rotulo}</span>
                    <input id="txtEscritorio_${id}" type="${(extra && extra.tipo) || 'text'}" value="${escHtml(valor || '')}" maxlength="120"
                        placeholder="${escHtml((extra && extra.exemplo) || '')}" onchange="alterarCampoEscritorio('${id}', this.value)"
                        class="bg-slate-950 border border-slate-700 text-white rounded-lg px-2.5 py-2 text-xs">
                </label>`;
            const doc = p.documento ? Proposta.validarDocumento(p.documento) : null;
            corpo.innerHTML = `
                <section class="space-y-2">
                    <h4 class="text-white font-bold text-xs">Logotipo</h4>
                    <div class="flex flex-wrap items-center gap-3">
                        <div class="w-48 h-20 rounded-xl border border-dashed border-slate-600 bg-white flex items-center justify-center overflow-hidden">
                            ${logo ? `<img id="imgLogoEscritorio" src="${logo}" alt="Logotipo" class="max-w-full max-h-full object-contain">` : '<span class="text-[10px] text-slate-500">sem logotipo</span>'}
                        </div>
                        <div class="flex flex-col gap-1.5">
                            <label class="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer text-center">
                                <i class="fa-solid fa-image"></i> Escolher imagem
                                <input id="inputLogoEscritorio" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" class="hidden" onchange="carregarLogoEscritorio(this)">
                            </label>
                            ${logo ? '<button type="button" onclick="removerLogoEscritorio()" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700">Remover</button>' : ''}
                            <span class="text-[10px] text-slate-500">PNG ou JPG; vai para as pranchas, o memorial e a proposta.</span>
                        </div>
                    </div>
                </section>
                <section class="space-y-2">
                    <h4 class="text-white font-bold text-xs">Empresa</h4>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        ${campo('nomeEmpresa', 'Nome da empresa ou do profissional', p.nomeEmpresa, { largo: true, exemplo: 'Ex.: Silva Instalações Elétricas Ltda' })}
                        ${campo('documento', 'CNPJ ou CPF', p.documento, { exemplo: '00.000.000/0000-00' })}
                        ${campo('telefone', 'Telefone / WhatsApp', p.telefone, { exemplo: '(00) 90000-0000' })}
                        ${campo('email', 'E-mail', p.email, { tipo: 'email', exemplo: 'contato@empresa.com.br' })}
                        ${campo('site', 'Site ou rede social', p.site, { exemplo: 'www.empresa.com.br' })}
                        ${campo('endereco', 'Endereço', p.endereco, { exemplo: 'Rua, número, bairro' })}
                        ${campo('cidade', 'Cidade / UF', p.cidade, { exemplo: 'Belo Horizonte / MG' })}
                    </div>
                    <p id="lblValidacaoDocumentoEscritorio" class="text-[11px] ${doc && !doc.valido ? 'text-amber-300' : 'text-slate-500'}">${doc && !doc.valido ? `<i class="fa-solid fa-triangle-exclamation"></i> ${doc.tipo ? doc.tipo + ' com dígito verificador inválido' : 'Documento não reconhecido como CPF ou CNPJ'}: confira o número.` : (doc ? `${doc.tipo} válido.` : '')}</p>
                </section>
                <section class="space-y-2">
                    <h4 class="text-white font-bold text-xs">Responsável técnico (padrão para os projetos)</h4>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label class="flex flex-col gap-1"><span class="text-[10px] text-slate-400">Nome completo</span>
                            <input id="txtEscritorio_respNome" type="text" value="${escHtml(resp.nome || '')}" maxlength="120" onchange="alterarResponsavelPadrao('nome', this.value)" class="bg-slate-950 border border-slate-700 text-white rounded-lg px-2.5 py-2 text-xs"></label>
                        <label class="flex flex-col gap-1"><span class="text-[10px] text-slate-400">Registro profissional</span>
                            <input id="txtEscritorio_respRegistro" type="text" value="${escHtml(resp.registro || '')}" maxlength="120" placeholder="Ex.: CREA-SP 5061234567 ou CFT 12345678" onchange="alterarResponsavelPadrao('registro', this.value)" class="bg-slate-950 border border-slate-700 text-white rounded-lg px-2.5 py-2 text-xs"></label>
                    </div>
                    <p class="text-[10px] text-slate-500">A ART ou TRT é de cada obra: informe na impressão das pranchas.</p>
                </section>`;
        }

        function alterarCampoEscritorio(campo, valor) {
            if (!CAMPOS_ESCRITORIO.includes(campo)) return;
            const p = obterPerfilEscritorio();
            p[campo] = textoSeguro(String(valor || '').trim()).slice(0, 120);
            if (campo === 'documento' && p.documento) {
                const doc = Proposta.validarDocumento(p.documento);
                if (doc.valido) p.documento = doc.formatado;
            }
            gravarPerfilEscritorio(p).then(() => { if (campo === 'documento') renderizarDadosEscritorio(); });
        }

        /** Nome e registro do responsável padrão (os mesmos do modal de impressão). */
        function alterarResponsavelPadrao(campo, valor) {
            if (!['nome', 'registro'].includes(campo)) return;
            const perfil = Object.assign(obterPerfilResponsavel(), { [campo]: textoSeguro(String(valor || '').trim()).slice(0, 120) });
            ArmazenamentoProjetos.setItem(CHAVE_PERFIL_RESPONSAVEL, JSON.stringify(perfil)).catch(() => {});
            // o projeto aberto sem responsável próprio passa a usar o padrão
            if (state.projetoAtual && state.projetoAtual.responsavel && !(state.projetoAtual.responsavel.nome || state.projetoAtual.responsavel.registro)) delete state.projetoAtual.responsavel;
        }

        /** Lê a imagem, reduz para no máximo 600×240 px e guarda como PNG (ou JPEG, se ficar menor). */
        function carregarLogoEscritorio(input) {
            const arquivo = input && input.files && input.files[0];
            if (!arquivo) return Promise.resolve(false);
            if (!/^image\//.test(arquivo.type) || arquivo.size > 8 * 1024 * 1024) {
                mostrarNotificacaoToast('Escolha uma imagem PNG ou JPG de até 8 MB.', 'erro');
                return Promise.resolve(false);
            }
            return new Promise(resolve => {
                const leitor = new FileReader();
                leitor.onerror = () => { mostrarNotificacaoToast('Não foi possível ler a imagem.', 'erro'); resolve(false); };
                leitor.onload = () => {
                    const img = new Image();
                    img.onerror = () => { mostrarNotificacaoToast('Arquivo de imagem inválido.', 'erro'); resolve(false); };
                    img.onload = () => {
                        const escala = Math.min(1, LOGO_MAX.largura / (img.naturalWidth || 1), LOGO_MAX.altura / (img.naturalHeight || 1));
                        const canvas = document.createElement('canvas');
                        canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * escala));
                        canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * escala));
                        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                        const png = canvas.toDataURL('image/png');
                        let logo = png;
                        if (png.length > 300000) {           // foto grande: JPEG com fundo branco
                            const ctx = canvas.getContext('2d');
                            ctx.globalCompositeOperation = 'destination-over';
                            ctx.fillStyle = '#ffffff';
                            ctx.fillRect(0, 0, canvas.width, canvas.height);
                            logo = canvas.toDataURL('image/jpeg', 0.88);
                        }
                        const p = obterPerfilEscritorio();
                        p.logo = logo;
                        p.logoLargura = canvas.width;           // proporção do logotipo no memorial (.docx)
                        p.logoAltura = canvas.height;
                        gravarPerfilEscritorio(p).then(() => {
                            renderizarDadosEscritorio();
                            mostrarNotificacaoToast('Logotipo salvo: aparece nas pranchas, no memorial e na proposta.', 'sucesso');
                            resolve(true);
                        });
                    };
                    img.src = leitor.result;
                };
                leitor.readAsDataURL(arquivo);
            });
        }

        function removerLogoEscritorio() {
            const p = obterPerfilEscritorio();
            delete p.logo; delete p.logoLargura; delete p.logoAltura;
            return gravarPerfilEscritorio(p).then(() => renderizarDadosEscritorio());
        }

        // ---------------------------------------------------------------------
        // Proposta comercial
        // ---------------------------------------------------------------------
        function dataHojeISO() {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }

        /** Proposta do projeto aberto (criada com os valores padrão e o próximo número na primeira vez). */
        function obterPropostaProjeto() {
            if (!state.projetoAtual) state.projetoAtual = {};
            let pr = state.projetoAtual.proposta;
            if (!pr || typeof pr !== 'object') {
                const perfil = obterPerfilEscritorio();
                const seq = Math.max(1, Number(perfil.sequenciaProposta) || 1);
                pr = Object.assign({}, Proposta.PADRAO, {
                    numero: Proposta.numeroProposta(new Date().getFullYear(), seq),
                    emissao: dataHojeISO(),
                    cliente: { nome: '', documento: '', telefone: '', email: '', endereco: '' },
                    observacoes: 'Não estão incluídos o fechamento dos rasgos, a recomposição de reboco, a pintura e outros serviços de alvenaria, salvo indicação nesta proposta.'
                });
                perfil.sequenciaProposta = seq + 1;
                gravarPerfilEscritorio(perfil);
                state.projetoAtual.proposta = pr;
                if (typeof salvarProjetoSilencioso === 'function') salvarProjetoSilencioso().catch(() => {});
            }
            pr.cliente = Object.assign({ nome: '', documento: '', telefone: '', email: '', endereco: '' }, pr.cliente || {});
            return pr;
        }

        /** Resumo do projeto para o escopo e os totais (recalcula se ainda não houver cálculo). */
        function resumoProjetoParaProposta() {
            if (!state.circuitosCalculados || !state.circuitosCalculados.length || !state.orcamentoMaoDeObra) atualizarTabelas();
            // os mesmos cômodos e pontos do orçamento (unidade escolhida ou todas; um ponto de luz e um comando por cômodo)
            const comodos = (state.comodos || []).length ? (_comodosDaLista || state.comodos) : [];
            const q = obterQuantidadesMaoDeObra();
            const aut = (typeof obterResultadoAutomacao === 'function') ? obterResultadoAutomacao() : null;
            const d = (typeof dadosUltimaDemandaCalculada !== 'undefined' && dadosUltimaDemandaCalculada) || {};
            const cat = d.categoriaAtend || null;
            const mat = state.quantitativoMateriaisDetalhado || [];
            const cfgMO = configMaoDeObra();
            return {
                comodos: comodos.length,
                area: comodos.reduce((s, c) => s + (Number(c.area) || 0), 0),
                pavimentos: new Set(comodos.map(c => c.pavimentoId)).size,
                pontosIlum: q.luzes, interruptores: q.interruptores, tugs: q.tomadas, tues: q.especificos,
                quadros: q.quadros,
                automacao: aut ? { tecnologia: aut.tec.nome, dispositivos: aut.dispositivos.length } : null,
                circuitos: (state.circuitosCalculados || []).length,
                temIdr: (state.circuitosCalculados || []).some(c => c.requerIdr) || mat.some(m => /IDR|DR /.test(m.item)),
                temDps: mat.some(m => /DPS/.test(m.item)),
                aterramento: cfgMO.incluirAterramento !== false ? (state.esquemaAterramento || '') : '',
                categoria: cat ? cat.id : '', sistema: cat && cat.tipo ? cat.tipo.toLowerCase() : '',
                incluirPadrao: !!cfgMO.incluirPadrao,
                totais: (state.orcamentoMaoDeObra && state.orcamentoMaoDeObra.totais) || { material: 0, maoDeObra: 0, bdiPct: 0 }
            };
        }

        function totaisProposta(pr, resumo) {
            const r = resumo || resumoProjetoParaProposta();
            return Proposta.calcularTotais({ material: r.totais.material, maoDeObra: r.totais.maoDeObra, bdiPct: configMaoDeObra().bdiPct,
                descontoPct: pr.descontoPct, incluirMaterial: pr.incluirMaterial });
        }

        function abrirProposta() {
            const pr = obterPropostaProjeto();
            renderizarFormularioProposta(pr);
            const modal = document.getElementById('modalProposta');
            if (modal) modal.classList.remove('hidden');
        }

        function fecharProposta() {
            const modal = document.getElementById('modalProposta');
            if (modal) modal.classList.add('hidden');
        }

        function renderizarFormularioProposta(pr) {
            const corpo = document.getElementById('corpoProposta');
            if (!corpo) return;
            const c = pr.cliente;
            const input = (id, rotulo, valor, op) => `
                <label class="flex flex-col gap-1 ${op && op.largo ? 'sm:col-span-2' : ''}">
                    <span class="text-[10px] text-slate-400">${rotulo}</span>
                    ${op && op.area
                        ? `<textarea id="txtProposta_${id}" rows="2" maxlength="600" onchange="alterarCampoProposta('${id}', this.value)" class="bg-slate-950 border border-slate-700 text-white rounded-lg px-2.5 py-2 text-xs">${escHtml(valor || '')}</textarea>`
                        : `<input id="txtProposta_${id}" type="${(op && op.tipo) || 'text'}" value="${escHtml(valor == null ? '' : valor)}" maxlength="200" ${op && op.passo ? `step="${op.passo}" min="0"` : ''}
                            placeholder="${escHtml((op && op.exemplo) || '')}" onchange="alterarCampoProposta('${id}', this.value)" class="bg-slate-950 border border-slate-700 text-white rounded-lg px-2.5 py-2 text-xs">`}
                </label>`;
            const marcar = (id, rotulo, valor) => `
                <label class="flex items-center gap-2 text-[11px] text-slate-300">
                    <input id="chkProposta_${id}" type="checkbox" ${valor ? 'checked' : ''} onchange="alterarCampoProposta('${id}', this.checked)" class="rounded bg-slate-950 border-slate-700"> ${rotulo}
                </label>`;
            const semEscritorio = !escritorioPreenchido();
            corpo.innerHTML = `
                ${semEscritorio ? `<div class="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-200 flex flex-wrap items-center gap-2">
                    <i class="fa-solid fa-triangle-exclamation"></i> Sem os dados do escritório, a proposta sai sem logotipo e sem o nome da empresa.
                    <button type="button" onclick="abrirDadosEscritorio()" class="underline font-bold">Preencher agora</button></div>` : ''}
                <section class="space-y-2">
                    <h4 class="text-white font-bold text-xs">Cliente</h4>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        ${input('cliente.nome', 'Nome do cliente', c.nome, { largo: true })}
                        ${input('cliente.documento', 'CPF ou CNPJ', c.documento)}
                        ${input('cliente.telefone', 'Telefone', c.telefone)}
                        ${input('cliente.email', 'E-mail', c.email, { tipo: 'email' })}
                        ${input('cliente.endereco', 'Endereço da obra', c.endereco)}
                    </div>
                </section>
                <section class="space-y-2">
                    <h4 class="text-white font-bold text-xs">Proposta nº <span class="font-mono text-amber-300">${escHtml(pr.numero)}</span></h4>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        ${input('emissao', 'Data de emissão', pr.emissao, { tipo: 'date' })}
                        ${input('validadeDias', 'Validade (dias)', pr.validadeDias, { tipo: 'number', passo: 1 })}
                        ${input('descontoPct', 'Desconto (%)', pr.descontoPct, { tipo: 'number', passo: 0.5 })}
                        ${input('prazoExecucao', 'Prazo de execução', pr.prazoExecucao, { largo: true })}
                        ${input('garantia', 'Garantia', pr.garantia)}
                        ${input('condicoesPagamento', 'Condições de pagamento', pr.condicoesPagamento, { largo: true, area: true })}
                        ${input('observacoes', 'Observações', pr.observacoes, { area: true })}
                    </div>
                </section>
                <section class="space-y-2">
                    <h4 class="text-white font-bold text-xs">Valores</h4>
                    <div class="flex flex-wrap gap-x-4 gap-y-1.5">
                        ${marcar('incluirMaterial', 'Materiais fornecidos pela empresa', pr.incluirMaterial)}
                        ${marcar('detalharMateriais', 'Anexar a lista de materiais (quantidades)', pr.detalharMateriais)}
                        ${marcar('detalharMaoDeObra', 'Detalhar os serviços de mão de obra', pr.detalharMaoDeObra)}
                    </div>
                    <div id="resumoValoresProposta"></div>
                    <p class="text-[10px] text-slate-500">Material e mão de obra vêm do orçamento do projeto (aba Materiais). O BDI/margem é o da aba Mão de obra:
                        <button type="button" onclick="fecharProposta(); trocarAba('materiais'); trocarVisaoMateriais('maoDeObra');" class="underline text-sky-300">alterar</button>.
                        Na proposta ele vai embutido nos valores.</p>
                </section>`;
            atualizarValoresProposta();
        }

        function atualizarValoresProposta() {
            const el = document.getElementById('resumoValoresProposta');
            if (!el) return;
            const pr = obterPropostaProjeto();
            const t = totaisProposta(pr);
            const v = Proposta.valoresParaCliente(t);
            const linha = (rotulo, valor, classe) => `<div class="flex justify-between gap-3 ${classe || ''}"><span>${rotulo}</span><span class="font-mono">${valor}</span></div>`;
            el.innerHTML = `<div class="rounded-xl border border-slate-800 bg-slate-950 p-3 text-[11px] text-slate-300 space-y-1 max-w-md">
                ${linha('Materiais', t.incluirMaterial ? Proposta.reais(v.material) : 'por conta do cliente')}
                ${linha('Mão de obra', Proposta.reais(v.maoDeObra))}
                ${t.bdiPct ? linha(`<span class="text-slate-500">BDI/margem embutido (${String(t.bdiPct).replace('.', ',')}%)</span>`, `<span class="text-slate-500">${Proposta.reais(t.bdi)}</span>`) : ''}
                ${t.desconto ? linha(`Desconto (${String(t.descontoPct).replace('.', ',')}%)`, '− ' + Proposta.reais(t.desconto)) : ''}
                ${linha('<strong class="text-white">Total</strong>', `<strong id="lblTotalProposta" class="text-emerald-300">${Proposta.reais(t.total)}</strong>`, 'pt-1 border-t border-slate-800')}
                <div id="lblExtensoProposta" class="text-[10px] text-slate-500">(${escHtml(Proposta.valorPorExtenso(t.total))})</div>
            </div>`;
        }

        const CAMPOS_PROPOSTA_TEXTO = ['prazoExecucao', 'condicoesPagamento', 'garantia', 'observacoes'];
        const CAMPOS_CLIENTE = ['nome', 'documento', 'telefone', 'email', 'endereco'];

        function alterarCampoProposta(campo, valor) {
            const pr = obterPropostaProjeto();
            const texto = v => textoSeguro(String(v == null ? '' : v).trim());
            if (campo.startsWith('cliente.')) {
                const k = campo.slice(8);
                if (!CAMPOS_CLIENTE.includes(k)) return;
                pr.cliente[k] = texto(valor).slice(0, 200);
            } else if (CAMPOS_PROPOSTA_TEXTO.includes(campo)) pr[campo] = texto(valor).slice(0, 600);
            else if (campo === 'emissao') { if (/^\d{4}-\d{2}-\d{2}$/.test(String(valor))) pr.emissao = String(valor); }
            else if (campo === 'validadeDias') pr.validadeDias = Math.max(1, Math.min(365, Math.round(Number(valor) || Proposta.PADRAO.validadeDias)));
            else if (campo === 'descontoPct') pr.descontoPct = Math.max(0, Math.min(100, Number(String(valor).replace(',', '.')) || 0));
            else if (['incluirMaterial', 'detalharMateriais', 'detalharMaoDeObra'].includes(campo)) pr[campo] = !!valor;
            else return;
            atualizarValoresProposta();
            if (typeof salvarProjetoSilencioso === 'function') salvarProjetoSilencioso().catch(() => {});
        }

        /** HTML da proposta (folha A4) no container de impressão. Devolve o resumo usado (para testes). */
        function gerarPropostaImpressao() {
            const container = document.getElementById('containerPropostaImpressao');
            if (!container) return null;
            const pr = obterPropostaProjeto();
            // licença conferida de novo nesta saída (js/app/25-licenca.js)
            const licencaProposta = (typeof conferirLicencaParaSaida === 'function') ? conferirLicencaParaSaida() : { rodape: '', marcaDagua: '' };
            const resumo = resumoProjetoParaProposta();
            const t = totaisProposta(pr, resumo);
            const v = Proposta.valoresParaCliente(t);
            const escopo = Proposta.escopoServicos(resumo);
            const perfil = obterPerfilEscritorio();
            const resp = obterResponsavelProjeto();
            const temResp = typeof Termos !== 'undefined' && Termos.responsavelCompleto(resp);
            const cab = cabecalhoEscritorioHtml({ comContato: true, alturaLogo: 56, tamanhoNome: '15pt' }) ||
                '<div style="font-size: 15pt; font-weight: 900; color: #0f172a;">Proposta de serviços elétricos</div>';
            const c = pr.cliente;
            const docCliente = c.documento ? Proposta.validarDocumento(c.documento) : null;
            const td = 'padding: 3px 8px; border-bottom: 1px solid #e2e8f0;';
            const linhaValor = (rotulo, valor, forte) => `<tr><td style="${td}${forte ? ' font-weight: 900; font-size: 11pt;' : ''}">${rotulo}</td><td style="${td} text-align: right; white-space: nowrap;${forte ? ' font-weight: 900; font-size: 11pt;' : ''}">${valor}</td></tr>`;
            const materiais = (state.quantitativoMateriaisDetalhado || []).filter(m => Number(m.qtdTotal) > 0);
            const servicos = (state.orcamentoMaoDeObra && state.orcamentoMaoDeObra.itens) || [];
            const fmtQtd = q => Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
            const secao = (n, titulo) => `<h2 style="font-size: 10.5pt; margin: 12px 0 5px; padding-bottom: 2px; border-bottom: 1.5px solid #0f172a; color: #0f172a;">${n}. ${titulo}</h2>`;
            let n = 0;
            container.innerHTML = `
                <div class="folha-proposta" style="position: relative; background: #fff; color: #0f172a; font-family: Arial, Helvetica, sans-serif; font-size: 9pt; line-height: 1.45;">
                    ${(typeof marcaVersaoGratuitaHtml === 'function') ? marcaVersaoGratuitaHtml(licencaProposta) : ''}
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 10px; border-bottom: 3px solid #0f172a;">
                        ${cab}
                        <div style="text-align: right; white-space: nowrap;">
                            <div style="font-size: 12pt; font-weight: 900;">PROPOSTA COMERCIAL</div>
                            <div style="font-family: monospace; font-size: 10pt;">Nº ${escHtml(pr.numero)}</div>
                            <div style="font-size: 8pt; color: #475569;">Emissão: ${Proposta.dataBR(pr.emissao)} • Válida até ${Proposta.dataBR(Proposta.dataValidade(pr.emissao, pr.validadeDias))}</div>
                        </div>
                    </div>

                    ${secao(++n, 'Cliente e obra')}
                    <table style="width: 100%; border-collapse: collapse; font-size: 9pt;">
                        <tr><td style="padding: 2px 0; width: 22%; color: #475569;">Cliente</td><td style="padding: 2px 0; font-weight: bold;">${escHtml(c.nome || '—')}${docCliente && docCliente.tipo ? ` — ${docCliente.tipo} ${escHtml(docCliente.formatado)}` : (c.documento ? ' — ' + escHtml(c.documento) : '')}</td></tr>
                        ${c.telefone || c.email ? `<tr><td style="padding: 2px 0; color: #475569;">Contato</td><td style="padding: 2px 0;">${escHtml([c.telefone, c.email].filter(Boolean).join(' • '))}</td></tr>` : ''}
                        <tr><td style="padding: 2px 0; color: #475569;">Obra</td><td style="padding: 2px 0;">${escHtml((state.projetoAtual && state.projetoAtual.nome) || '')}${escopo.resumoObra ? ` (${escHtml(escopo.resumoObra)})` : ''}</td></tr>
                        ${c.endereco ? `<tr><td style="padding: 2px 0; color: #475569;">Endereço da obra</td><td style="padding: 2px 0;">${escHtml(c.endereco)}</td></tr>` : ''}
                    </table>

                    ${secao(++n, 'Escopo dos serviços')}
                    <ul style="margin: 0; padding-left: 18px; list-style: disc;">${escopo.itens.map(i => `<li style="margin: 1px 0;">${escHtml(i)}</li>`).join('')}</ul>
                    <p style="margin: 6px 0 0; font-size: 8pt; color: #475569;">Serviços executados conforme o projeto elétrico da obra e a ABNT NBR 5410${temResp ? `, sob responsabilidade técnica de ${escHtml(Termos.textoResponsavel(resp))}` : ''}.</p>

                    ${secao(++n, 'Investimento')}
                    <table style="width: 100%; border-collapse: collapse; font-size: 9.5pt;">
                        ${linhaValor('Materiais elétricos (conforme o projeto)', t.incluirMaterial ? Proposta.reais(v.material) : 'Por conta do cliente')}
                        ${linhaValor('Mão de obra de instalação', Proposta.reais(v.maoDeObra))}
                        ${t.desconto ? linhaValor(`Desconto (${String(t.descontoPct).replace('.', ',')}%)`, '− ' + Proposta.reais(t.desconto)) : ''}
                        ${linhaValor('TOTAL', Proposta.reais(t.total), true)}
                    </table>
                    <p style="margin: 4px 0 0; font-size: 8.5pt;">Valor total: ${escHtml(Proposta.valorPorExtenso(t.total))}.</p>

                    ${pr.detalharMaoDeObra && servicos.length ? `${secao(++n, 'Serviços de mão de obra')}
                    <table style="width: 100%; border-collapse: collapse; font-size: 8pt;">
                        <thead><tr style="background: #f1f5f9;"><th style="${td} text-align: left;">Serviço</th><th style="${td} text-align: right;">Qtd.</th><th style="${td} text-align: left;">Unid.</th></tr></thead>
                        <tbody>${servicos.map(s => `<tr><td style="${td}">${escHtml(s.servico)}</td><td style="${td} text-align: right;">${fmtQtd(s.qtd)}</td><td style="${td}">${escHtml(s.unidade)}</td></tr>`).join('')}</tbody>
                    </table>` : ''}

                    ${secao(++n, 'Condições')}
                    <table style="width: 100%; border-collapse: collapse; font-size: 9pt;">
                        <tr><td style="padding: 2px 0; width: 22%; color: #475569; vertical-align: top;">Validade</td><td style="padding: 2px 0;">${pr.validadeDias} dias (até ${Proposta.dataBR(Proposta.dataValidade(pr.emissao, pr.validadeDias))})</td></tr>
                        <tr><td style="padding: 2px 0; color: #475569; vertical-align: top;">Prazo de execução</td><td style="padding: 2px 0;">${escHtml(pr.prazoExecucao || '—')}</td></tr>
                        <tr><td style="padding: 2px 0; color: #475569; vertical-align: top;">Pagamento</td><td style="padding: 2px 0;">${escHtml(pr.condicoesPagamento || '—')}</td></tr>
                        ${pr.garantia ? `<tr><td style="padding: 2px 0; color: #475569; vertical-align: top;">Garantia</td><td style="padding: 2px 0;">${escHtml(pr.garantia)}</td></tr>` : ''}
                        ${pr.observacoes ? `<tr><td style="padding: 2px 0; color: #475569; vertical-align: top;">Observações</td><td style="padding: 2px 0;">${escHtml(pr.observacoes)}</td></tr>` : ''}
                    </table>

                    <div style="display: flex; gap: 40px; margin-top: 34px; font-size: 8.5pt; page-break-inside: avoid; break-inside: avoid;">
                        <div style="flex: 1; text-align: center; border-top: 1px solid #0f172a; padding-top: 4px;">
                            ${escHtml(perfil.nomeEmpresa || (temResp ? resp.nome : 'Contratada'))}${temResp ? `<br><span style="color: #475569;">${escHtml(Termos.textoResponsavel(resp))}</span>` : ''}
                        </div>
                        <div style="flex: 1; text-align: center; border-top: 1px solid #0f172a; padding-top: 4px;">
                            ${escHtml(c.nome || 'Cliente')}<br><span style="color: #475569;">De acordo — data: ____/____/______</span>
                        </div>
                    </div>
                    ${licencaProposta.rodape ? `<p class="licenciado-para" style="margin: 14px 0 0; font-size: 6.5pt; color: #64748b; text-align: right;">${escHtml(licencaProposta.rodape)}</p>` : ''}

                    ${pr.detalharMateriais && t.incluirMaterial && materiais.length ? `<div style="page-break-before: always; break-before: page;"></div>
                    ${secao('Anexo', 'Lista de materiais (quantidades)')}
                    <table style="width: 100%; border-collapse: collapse; font-size: 7.5pt;">
                        <thead><tr style="background: #f1f5f9;"><th style="${td} text-align: left;">Material</th><th style="${td} text-align: right;">Qtd.</th><th style="${td} text-align: left;">Unid.</th></tr></thead>
                        <tbody>${materiais.map(m => `<tr><td style="${td}">${escHtml(m.item)}</td><td style="${td} text-align: right;">${fmtQtd(m.qtdTotal)}</td><td style="${td}">${escHtml(m.unidade)}</td></tr>`).join('')}</tbody>
                    </table>` : ''}
                </div>`;
            return { totais: t, escopo, numero: pr.numero };
        }

        function imprimirProposta() {
            const r = gerarPropostaImpressao();
            if (!r) return;
            fecharProposta();
            document.body.classList.add('imprimindo-proposta');
            // volta ao normal depois da impressão (a impressão das pranchas também limpa a marca)
            const limpar = () => { document.body.classList.remove('imprimindo-proposta'); window.removeEventListener('afterprint', limpar); };
            window.addEventListener('afterprint', limpar);
            setTimeout(() => window.print(), 250);
        }
