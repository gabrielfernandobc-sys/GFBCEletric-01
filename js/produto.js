/* =============================================================================
   PRO-ELÉTRICA CAD — DADOS DO PRODUTO
   -----------------------------------------------------------------------------
   Versão do app (a mesma do package.json e do cache do service worker — um teste
   confere), licenças de terceiros, contato de suporte e as funções puras do
   registro de erros e do relatório que o usuário baixa para enviar ao suporte.

   Uso no navegador:  <script src="js/produto.js"></script>  →  window.Produto
   Uso no Node.js:    const Produto = require('./js/produto.js');
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.Produto = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const NOME = 'PRO-ELÉTRICA CAD NBR 5410';

    /**
     * Titular dos direitos autorais (pessoa ou empresa). Preencha aqui e na primeira linha de LICENSE
     * (um teste confere que são iguais): vai para o "Sobre" e para o topo dos pacotes do build:dist.
     */
    const TITULAR_DIREITOS = '[TITULAR DOS DIREITOS — preencher]';
    const COPYRIGHT = `Copyright (c) 2026 ${TITULAR_DIREITOS}. Todos os direitos reservados.`;

    /**
     * Domínios autorizados da versão publicada em site (ex.: ['app.suaempresa.com.br']). Vazio = sem
     * verificação. Fora deles, o app mostra um aviso e as saídas levam a marca "cópia não autorizada".
     * Sempre aceitos: arquivo local, app instalado, localhost, 127.0.0.1, IPs da rede local e nomes .local.
     */
    const ORIGENS_AUTORIZADAS = Object.freeze([]);
    const VERSAO_APP = '4.8.0';
    const DATA_VERSAO = '2026-12-27';

    /**
     * Contato de suporte mostrado no app. Preencha antes de distribuir: com e-mail, o "Relatar um
     * problema" abre o e-mail já com o resumo; sem ele, o usuário só baixa o relatório.
     */
    const CONTATO_SUPORTE = Object.freeze({ email: null, site: null });

    /** Página de compra da licença (Hotmart, Kiwify, Mercado Pago...): aparece na janela "Licença". */
    const LINK_COMPRA = null;

    /**
     * Endereço do servidor de ativação online (servidor_ativacao/), ex.: 'https://ativacao.suaempresa.com.br'.
     * Com ele e a chave pública da ativação em js/licenca.js (npm run licenca -- criar-chaves-ativacao), cada
     * computador precisa ser ativado uma vez com internet e a licença respeita o limite de computadores.
     * Enquanto não for configurado, a licença funciona só com a chave (sem limite de computadores).
     */
    const SERVIDOR_ATIVACAO = 'PROELETRICA_SERVIDOR_ATIVACAO_NAO_CONFIGURADO';
    const servidorAtivacao = () => (/^https?:\/\/[^\s/]+/.test(SERVIDOR_ATIVACAO) ? SERVIDOR_ATIVACAO.replace(/\/+$/, '') : null);

    /** Bibliotecas de terceiros distribuídas com o app e suas licenças (textos em libs/). */
    const LICENCAS = Object.freeze([
        { nome: 'three.js (r128) e OrbitControls', uso: 'Maquete 3D', licenca: 'MIT', arquivo: 'libs/LICENSE-three.txt', site: 'https://threejs.org' },
        { nome: 'Font Awesome Free 6.4.0', uso: 'Ícones', licenca: 'Ícones CC BY 4.0, fontes SIL OFL 1.1, código MIT', arquivo: 'libs/fontawesome/LICENSE.txt', site: 'https://fontawesome.com' },
        { nome: 'SheetJS Community Edition 0.20.2', uso: 'Exportação para Excel', licenca: 'Apache 2.0', arquivo: 'libs/LICENSE-sheetjs.txt', site: 'https://sheetjs.com' },
        { nome: 'Tailwind CSS 3.4.19', uso: 'Estilos (CSS compilado)', licenca: 'MIT', arquivo: 'libs/LICENCAS-TERCEIROS.txt', site: 'https://tailwindcss.com' }
    ]);

    /** Registro de mudanças (a mais nova primeiro): janela "Novidades" e seção do "Sobre". */
    const NOVIDADES = Object.freeze([
        Object.freeze({ versao: '4.8.0', data: '2026-12-27', itens: Object.freeze([
            'Configurações (menu Arquivo): unidades de medida para eletrodutos, cabos, cotas da planta, alturas e potência.',
            'Eletrodutos em milímetros, em polegadas ou nos dois, como se usa no Brasil; o desenho do quadro mostra os dois.',
            'Cabos em mm², com o AWG aproximado se você quiser. As unidades valem para telas, pranchas, Excel e Word.'
        ]) }),
        Object.freeze({ versao: '4.7.1', data: '2026-12-26', itens: Object.freeze([
            'Desenho do quadro com a chegada de todos os eletrodutos: o do ramal e os dos circuitos, por andar, com o diâmetro, os circuitos de cada um e as fases, neutros e terra que entram nele.'
        ]) }),
        Object.freeze({ versao: '4.7.0', data: '2026-12-23', itens: Object.freeze([
            'Lista de materiais refeita: cabos, eletrodutos, tomadas, disjuntores e quadro contados pelo desenho e pelos circuitos do projeto. O total do orçamento pode mudar em relação à versão anterior.',
            'Pranchas de impressão novas: uma planta e um unifilar por andar, em escala verdadeira (A4 ou A3), com cotas, barra de escala e o quadro com alimentador, DR, DPS, fase e queda de tensão.',
            'Imóveis separados: um quadro para cada unidade, com alimentador próprio e o ramal do centro de medição.',
            'Janela de preços com Cancelar que desfaz, lista de compras completa e proposta com os mesmos pontos do orçamento.',
            'Ctrl+S salva em qualquer aba; Delete e as letras de atalho só mexem no desenho nas abas de desenho; no celular, um único "Salvar projeto".',
            'Modelos com o quadro em parede livre, dentro da casa e perto das cargas.'
        ]) }),
        Object.freeze({ versao: '4.6.0', data: '2026-11-29', itens: Object.freeze([
            'Zoom na planta com Ctrl + roda do mouse (ou pinça do touchpad) no ponto do cursor; no celular, pinça e arrasto com dois dedos sem ampliar a página; botão Enquadrar.',
            'Fatores de demanda por distribuidora com a origem de cada valor: norma conferida (CEMIG ND-5.1 e Neoenergia DIS-NOR-030), valor conhecido ou valor de referência do grupo ou da região.',
            'Novo Projeto: a UF da obra sugere a distribuidora; distribuidoras organizadas por região, UF e grupo econômico.',
            'Memorial, quadro de cargas e pendências citam a fonte de cada fator de demanda.',
            'Aviso de nova versão ao baixar a atualização, renovação da ativação com o app aberto e aviso de relógio do computador atrasado.'
        ]) }),
        Object.freeze({ versao: '4.5.0', data: '2026-11-29', itens: Object.freeze([
            'Ativação online (quando a sua cópia usa): cada licença vale para um número de computadores (Profissional 2, Escritório 5, ou o da sua chave).',
            'Ative o computador uma vez com internet; depois o app funciona sem internet e renova a ativação sozinho quando houver conexão.',
            'Janela Licença: lista dos computadores da licença, nome deste computador, desativar um computador e usar a vaga de outro.',
            'Computador sem ativação válida: as saídas levam a marca "licença não ativada".',
            'Termos de uso: privacidade da ativação e limite de computadores no contrato de licença; o app pede um novo aceite.'
        ]) }),
        Object.freeze({ versao: '4.4.0', data: '2026-11-29', itens: Object.freeze([
            'Contrato de licença de uso (EULA) nos termos de uso: o app pede um novo aceite.',
            'A licença é conferida de novo a cada saída (pranchas, proposta, memorial e DXF).',
            'Saídas licenciadas trazem "Licenciado para: titular — licença nº", também nos dados do arquivo .docx e no carimbo do DXF.',
            'Licenças revogadas deixam de valer nas novas versões; validade com tolerância de 7 dias para relógio errado.',
            'Versão publicada em site: aviso e marca quando o app roda fora dos endereços autorizados.'
        ]) }),
        Object.freeze({ versao: '4.3.0', data: '2026-11-29', itens: Object.freeze([
            'CEMIG conferida com a ND-5.1 (revisão de mar/2026): categorias A1, B1 e C1 a C6 e fatores de demanda das Tabelas 10 e 13.',
            'Distribuidoras ainda não conferidas com a norma oficial aparecem como "valores de referência", com aviso nas pendências.',
            'Preços: importação da planilha da SINAPI do seu estado e da planilha do seu fornecedor, com prévia antes de aplicar.',
            'Aviso quando a tabela de preços passa de 90 dias.',
            'Licença com chave: ative o plano Profissional ou Escritório; sem licença, as saídas levam a marca da versão gratuita.'
        ]) }),
        Object.freeze({ versao: '4.2.0', data: '2026-11-29', itens: Object.freeze([
            'Dados do escritório: logotipo, empresa e responsável técnico nas pranchas, no memorial, na planilha e na proposta.',
            'Proposta comercial em PDF para o cliente: escopo, valores com BDI embutido e desconto, valor por extenso, condições e assinaturas.',
            'Planta em DXF para AutoCAD, LibreCAD e outros programas de CAD, em metros e com uma camada por elemento.',
            'Memorial descritivo e de cálculo em Word (.docx), editável.',
            'Tour de primeiros passos e esta janela de novidades.'
        ]) }),
        Object.freeze({ versao: '4.1.0', data: '2026-11-29', itens: Object.freeze([
            'Salvamento confiável no banco do navegador, com aviso quando o projeto não é salvo e lembrete de cópia de segurança.',
            'Termos de uso e responsável técnico nas pranchas (sem ele, as folhas saem como estudo preliminar).',
            'Servidor local só neste computador; pela rede, com PIN.',
            'Janela "Sobre", registro de erros e relatório para o suporte.',
            'Abertura mais rápida: maquete 3D e Excel carregados só quando usados; exportação para o Excel sem internet.'
        ]) })
    ]);

    /** Compara versões "a.b.c": negativo se a < b, 0 se iguais, positivo se a > b. */
    function compararVersoes(a, b) {
        const pa = String(a || '0').split('.').map(n => parseInt(n, 10) || 0);
        const pb = String(b || '0').split('.').map(n => parseInt(n, 10) || 0);
        for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
            const d = (pa[i] || 0) - (pb[i] || 0);
            if (d) return d;
        }
        return 0;
    }

    /** Novidades das versões depois de `versaoVista` (todas, se não houver). */
    function novidadesDesde(versaoVista) {
        return NOVIDADES.filter(n => !versaoVista || compararVersoes(n.versao, versaoVista) > 0);
    }

    const MAX_ERROS = 50;

    /**
     * Acrescenta um erro ao registro (o mais novo no fim), sem passar de MAX_ERROS; erros iguais em
     * sequência viram um só, com a contagem (evita encher o registro com um erro em laço).
     */
    function registrarErro(lista, erro, quando) {
        const base = Array.isArray(lista) ? lista.slice() : [];
        const e = erro || {};
        const item = {
            quando: quando || new Date().toISOString(),
            mensagem: String(e.mensagem || e.message || 'Erro desconhecido').slice(0, 500),
            origem: String(e.origem || '').slice(0, 200),
            pilha: String(e.pilha || e.stack || '').split('\n').slice(0, 8).join('\n').slice(0, 1500),
            aba: String(e.aba || '').slice(0, 40),
            versao: VERSAO_APP,
            vezes: 1
        };
        const ultimo = base[base.length - 1];
        if (ultimo && ultimo.mensagem === item.mensagem && ultimo.origem === item.origem) {
            base[base.length - 1] = Object.assign({}, ultimo, { vezes: (ultimo.vezes || 1) + 1, quando: item.quando });
            return base;
        }
        base.push(item);
        return base.slice(-MAX_ERROS);
    }

    /**
     * Relatório para o suporte. Só leva o projeto se o usuário marcar (o projeto pode ter dados do
     * cliente: endereço, nomes); sem isso, só dados técnicos do app e do navegador.
     */
    function montarRelatorio(p) {
        const op = p || {};
        const rel = {
            produto: NOME,
            versao: VERSAO_APP,
            dataVersao: DATA_VERSAO,
            geradoEm: op.agora || new Date().toISOString(),
            ambiente: Object.assign({}, op.ambiente || {}),
            armazenamento: op.armazenamento || null,
            descricao: String(op.descricao || '').slice(0, 4000),
            erros: Array.isArray(op.erros) ? op.erros.slice(-MAX_ERROS) : []
        };
        if (op.incluirProjeto && op.projeto) rel.projeto = op.projeto;
        return rel;
    }

    /** Texto curto do relatório para o corpo do e-mail ao suporte. */
    function resumoRelatorio(rel) {
        const r = rel || {};
        const erros = r.erros || [];
        const linhas = [
            `${r.produto} ${r.versao} (${r.dataVersao})`,
            `Navegador: ${(r.ambiente && r.ambiente.navegador) || '—'}`,
            `Erros registrados: ${erros.length}`
        ];
        erros.slice(-3).forEach(e => linhas.push(`- ${e.quando}: ${e.mensagem}${e.origem ? ` (${e.origem})` : ''}`));
        if (r.descricao) linhas.push('', 'Descrição:', r.descricao);
        linhas.push('', 'Anexe o arquivo do relatório baixado pelo app.');
        return linhas.join('\n');
    }

    return Object.freeze({ NOME, TITULAR_DIREITOS, COPYRIGHT, ORIGENS_AUTORIZADAS, VERSAO_APP, DATA_VERSAO, CONTATO_SUPORTE, LINK_COMPRA, SERVIDOR_ATIVACAO, servidorAtivacao, LICENCAS, NOVIDADES, MAX_ERROS, compararVersoes, novidadesDesde, registrarErro, montarRelatorio, resumoRelatorio });
});
