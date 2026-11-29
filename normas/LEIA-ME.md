# Normas das distribuidoras (PDFs para conferência)

Coloque aqui os PDFs oficiais das normas de fornecimento em baixa tensão que você baixar no site de cada
distribuidora (por exemplo, `copel-ntc-901100.pdf`, `cpfl-ged-13.pdf`). Esta pasta:

- **não entra no pacote** do app (`npm run build:dist`) nem é servida pelo servidor local;
- **não vai para o git** (os PDFs são do titular de cada norma; o `.gitignore` ignora `normas/*.pdf`).

## Como um fator vira "norma"

1. Abra o PDF e localize as tabelas de fator de demanda (iluminação e tomadas, aquecimento, ar-condicionado,
   fornos e fogões, motores) e as categorias de atendimento.
2. Em `js/nbr5410.js`, crie o perfil da distribuidora em `PERFIS_FATORES` com os valores **copiados do PDF**,
   e preencha `fonte` (norma, revisão, data da conferência e arquivo) e, em cada tabela, `tabela` e `pagina`.
3. Aponte a distribuidora para o perfil (`fatores: '<id do perfil>'` em `CONCESSIONARIAS`).
4. Acrescente em `testes/fatores-demanda.test.js` um teste que trave os valores conferidos (como os da CEMIG e
   da Neoenergia) e atualize a lista de distribuidoras "norma" no primeiro teste.

Nunca marque como "norma" um valor que não foi conferido no PDF: sem o PDF, a distribuidora usa a referência
do grupo econômico ou da região, e o app mostra "valor de referência — confira com a norma da concessionária".
