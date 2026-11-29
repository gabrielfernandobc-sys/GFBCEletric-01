/* =============================================================================
   PRO-ELÉTRICA CAD — TERMOS DE USO, PRIVACIDADE E RESPONSABILIDADE TÉCNICA
   -----------------------------------------------------------------------------
   ATENÇÃO (para quem mantém o app): o texto abaixo é uma MINUTA preparada para
   o produto e precisa ser revisado por um advogado antes da venda — em especial
   as cláusulas de limitação de responsabilidade (Código de Defesa do Consumidor)
   e de privacidade (LGPD, Lei 13.709/2018). Ao mudar o texto, troque
   VERSAO_TERMOS: o app pede o aceite de novo.

   Uso no navegador:  <script src="js/termos.js"></script>  →  window.Termos
   Uso no Node.js:    const Termos = require('./js/termos.js');
   ============================================================================= */
(function (raiz, fabrica) {
    'use strict';
    const modulo = fabrica();
    if (typeof module === 'object' && module.exports) module.exports = modulo;
    else raiz.Termos = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // data da versão e, se houver mais de uma no mesmo dia, a revisão (AAAA-MM-DD.N)
    const VERSAO_TERMOS = '2026-11-29.3';
    const CHAVE_ACEITE = 'proeletrica_aceite_termos';

    const SECOES = Object.freeze([
        {
            titulo: '1. O que é o PRO-ELÉTRICA CAD',
            paragrafos: [
                'O PRO-ELÉTRICA CAD é uma ferramenta de apoio à elaboração de projetos de instalações elétricas de baixa tensão em edificações, com cálculos baseados na ABNT NBR 5410 e em normas de fornecimento das distribuidoras de energia.',
                'O software auxilia o projetista; ele não substitui o conhecimento, a análise e a responsabilidade de um profissional legalmente habilitado.'
            ]
        },
        {
            titulo: '2. Responsabilidade técnica',
            paragrafos: [
                'Projetos de instalações elétricas devem ser elaborados e assinados por profissional legalmente habilitado, com a respectiva Anotação de Responsabilidade Técnica — ART (engenheiro, no CREA) ou Termo de Responsabilidade Técnica — TRT (técnico industrial, no sistema CFT/CRT), dentro das atribuições do seu registro.',
                'Cabe ao usuário conferir todos os dados de entrada e todos os resultados (circuitos, condutores, proteções, quedas de tensão, demanda, padrão de entrada, quantitativos e orçamento) e adequá-los às condições reais da obra, às normas vigentes e às exigências da distribuidora local.',
                'Pranchas sem o nome e o registro do responsável técnico são marcadas como "Estudo preliminar" e não devem ser usadas para execução, aprovação ou ligação.'
            ]
        },
        {
            titulo: '3. Normas, tabelas e preços',
            paragrafos: [
                'As tabelas normativas e as categorias de atendimento das distribuidoras são cadastradas a partir de documentos públicos, com a fonte indicada no app quando conferidas. Normas mudam: valores marcados como estimados ou sem fonte devem ser confirmados no documento oficial vigente.',
                'Preços de materiais e de mão de obra são referências e não constituem cotação; confirme com fornecedores antes de fechar um orçamento.'
            ]
        },
        {
            titulo: '4. Limitação de responsabilidade',
            paragrafos: [
                'O software é fornecido para apoio técnico, sem garantia de adequação a um caso específico. Na medida permitida pela lei, o fornecedor não responde por danos decorrentes do uso dos resultados sem a verificação do profissional responsável, nem por perda de dados causada pela limpeza do navegador ou pela falta de cópias de segurança.'
            ]
        },
        {
            titulo: '5. Privacidade e dados (LGPD)',
            paragrafos: [
                'Os projetos ficam gravados no seu próprio navegador (e, se você usar o servidor local, na pasta "projetos" do seu computador). O app não envia seus projetos nem dados pessoais a terceiros.',
                'A pesquisa de preços consulta lojas na internet apenas quando você pede, enviando somente o nome do material pesquisado.',
                'O registro de erros fica no seu navegador. Um relatório de erro só sai do seu computador se você mesmo o baixar ou enviar ao suporte, e você escolhe se o arquivo do projeto vai junto.',
                'Para apagar seus dados, exclua os projetos em Arquivo → Meus projetos ou limpe os dados do site no navegador. Guarde cópias .proeletrica dos projetos importantes.',
                'A chave de licença (com o nome do titular e o número da licença) fica salva no seu navegador e é impressa nos documentos gerados, como prevê o contrato de uso; ela não é enviada a terceiros.',
                'Se a sua cópia usa a ativação online, ao ativar (e depois, ao renovar, a cada poucas semanas) o app envia ao servidor de ativação do fornecedor só a chave de licença, um identificador aleatório criado para este computador e o nome do computador que aparece na janela "Licença". Isso serve para contar os computadores da licença. O servidor guarda o número da licença, o titular, o plano e, de cada computador, esse identificador, o nome e as datas de ativação e renovação; não guarda seus projetos, o seu endereço IP nem a chave.'
            ]
        },
        {
            titulo: '6. Contrato de licença de uso (EULA) — rascunho para revisão jurídica',
            paragrafos: [
                'O PRO-ELÉTRICA CAD é protegido pela Lei nº 9.609/1998 (Lei do Software) e pela Lei nº 9.610/1998 (Lei de Direitos Autorais) e pertence ao titular indicado em "Sobre". Este contrato concede a você uma licença de uso não exclusiva e intransferível, para o titular da licença (a pessoa ou o escritório indicado na chave), nos limites do plano contratado. Nenhum direito de propriedade é transferido.',
                'Sem autorização por escrito do titular, é proibido: copiar ou redistribuir o app ou a chave de licença; publicar o app em outro endereço; modificar, descompilar, desofuscar ou fazer engenharia reversa do código; contornar ou desativar a verificação da licença ou as marcas d\'água; revender, alugar, sublicenciar ou ceder o uso a terceiros; e remover avisos de direitos autorais ou de licença.',
                'Os documentos gerados com licença (pranchas, proposta, memorial e DXF) trazem o nome do titular e o número da licença, para identificar cópias não autorizadas. Sem licença, as saídas levam a marca "versão gratuita".',
                'Cada licença vale para o número de computadores do plano contratado (indicado na janela "Licença"). Com a ativação online, cada computador é ativado uma vez com internet e funciona sem internet entre as renovações automáticas. Trocar de computador é permitido pela lista de computadores da licença, com o limite de trocas informado no app; um computador sem uso por mais de 37 dias libera a vaga sozinho. Copiar a ativação de um computador para outro é proibido.',
                'Em caso de violação, a licença pode ser revogada, sem prejuízo das medidas legais cabíveis. Os documentos e projetos que você criou continuam seus.'
            ]
        },
        {
            titulo: '7. Aceite',
            paragrafos: [
                'Ao usar o PRO-ELÉTRICA CAD você declara que leu e aceita estes termos e o contrato de licença de uso. Quando os termos mudarem, o app pedirá um novo aceite.'
            ]
        }
    ]);

    /** Aviso curto impresso no rodapé de cada prancha. */
    const AVISO_PRANCHA = 'Documento gerado com auxílio do PRO-ELÉTRICA CAD. A responsabilidade técnica é do profissional indicado no carimbo, com ART (CREA) ou TRT (CFT/CRT); confira os resultados e a norma vigente da distribuidora.';

    const limpar = v => String(v === undefined || v === null ? '' : v).trim();

    /** Registro profissional plausível: conselho (CREA, CFT, CRT) e número com ao menos 3 dígitos. */
    function validarRegistro(texto) {
        const t = limpar(texto);
        return /\b(CREA|CFT|CRT)\b/i.test(t) && (t.match(/\d/g) || []).length >= 3;
    }

    /** Responsável completo para assinar as pranchas: nome e registro válidos. */
    function responsavelCompleto(resp) {
        const r = resp || {};
        return limpar(r.nome).length >= 3 && validarRegistro(r.registro);
    }

    /** "Nome — CREA-SP 123456" (ou o que estiver preenchido). */
    function textoResponsavel(resp) {
        const r = resp || {};
        return [limpar(r.nome), limpar(r.registro)].filter(Boolean).join(' — ');
    }

    /** "29/11/2026" ou "29/11/2026, revisão 2". */
    function rotuloVersao(versao) {
        const [data, rev] = String(versao || VERSAO_TERMOS).split('.');
        return data.split('-').reverse().join('/') + (rev ? `, revisão ${rev}` : '');
    }

    /** O aceite gravado vale para a versão atual dos termos? */
    function aceiteValido(aceite) {
        return !!aceite && aceite.versao === VERSAO_TERMOS && !!aceite.data;
    }

    return Object.freeze({ VERSAO_TERMOS, CHAVE_ACEITE, SECOES, AVISO_PRANCHA, validarRegistro, responsavelCompleto, textoResponsavel, aceiteValido, rotuloVersao });
});
