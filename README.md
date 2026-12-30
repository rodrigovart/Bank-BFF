# Bank-BFF

BFF (backend for frontend) do [Bank](https://github.com/rodrigovart/Bank), um app de controle de finanças para iPhone. É a porta de entrada do app: cuida do acesso e monta as respostas das telas com o que vem da [Bank-API](https://github.com/rodrigovart/Bank-API).

> **Aviso:** projeto de portfólio, em construção. Este repositório é público: nenhuma chave, endereço de servidor ou dado real entra aqui.

```
Bank (iPhone) → Bank-BFF → Bank-API → banco de dados e Pluggy
```

Hoje ele entrega as telas Início e Extrato. O iPhone entra pareado com o servidor, sem e-mail nem senha.

A arquitetura é a hexagonal (portas e adaptadores). As camadas, o caminho dos dados e o porquê das escolhas estão em [docs/arquitetura.md](docs/arquitetura.md).

## Como rodar

Precisa do Node na versão do [`.nvmrc`](.nvmrc) da [Bank-API](https://github.com/rodrigovart/Bank-API) de pé e do PostgreSQL 18.

```bash
createdb bank_bff && createdb bank_bff_test
npm ci
cp .env.example .env   # e preencha
npm run dev
curl http://127.0.0.1:3000/health
```

| Comando | O que faz |
|---|---|
| `npm run dev` | Sobe o servidor e reinicia quando um arquivo muda |
| `npm start` | Sobe o servidor |
| `npm run pair` | Gera o código para parear um aparelho |
| `npm run devices` | Mostra os aparelhos pareados. Com `-- remove <id>`, cancela um |
| `npm test` | Roda os testes |
| `npm run check` | Lint, tipos e testes, como no CI |
| `npm run format` | Formata o código |

## Pareamento

1. No primeiro aparelho, `npm run pair`, no servidor, mostra um código de 12 caracteres. Nos seguintes, um aparelho já pareado pede o código em `POST /v1/devices/codes`. Ele vale uma vez, por 10 minutos, e cancela o anterior.
2. O app envia o código e o nome do aparelho para `POST /v1/devices` e recebe a chave daquele aparelho. Ela só aparece nessa resposta.
3. Toda chamada leva `Authorization: Bearer <chave>`. A chave vence após 90 dias sem uso.
4. Aparelho perdido: `npm run devices` mostra o id, e `npm run devices -- remove <id>` cancela na hora a chave e o código que estiver aberto. Confira a lista toda: quem estava com ele pode ter pareado outro antes.

No banco de dados ficam só o nome, as datas e o resumo (hash) da chave.

## Rotas

Com `DOCS=true` no `.env`, a documentação interativa abre em <http://127.0.0.1:3000/docs>, e o arquivo OpenAPI, em `/docs/json`. Ela é gerada dos schemas das rotas e só liga na própria máquina.

Todas pedem a chave de um aparelho pareado, menos `/health`, o pareamento e a página `/docs`. Dinheiro em centavos, dias em `AAAA-MM-DD`.

| Rota | Tela | Devolve |
|---|---|---|
| `POST /v1/devices` | Pareamento | A chave do aparelho, em troca do código |
| `POST /v1/devices/codes` | Conectar outro aparelho | Um código novo e em quantos segundos ele vence |
| `GET /v1/home` | Início | Somas do mês atual, gastos por categoria e por conta, total das contas e, por banco, a situação, as contas e os cartões com a próxima fatura |
| `GET /v1/statement?month=AAAA-MM` | Extrato | Somas do mês, os meses que dá para escolher e os lançamentos por dia, com conta, categoria, parcela e propósito |
| `POST /v1/statement/search` | Busca no Extrato | Até 200 lançamentos de todos os meses, por nome ou categoria. É `POST` para o texto não ir no endereço, que sempre fica nos logs |
| `GET /v1/banks` | Bancos | As contas e os cartões de cada banco, com a próxima fatura |
| `GET /v1/transactions/:id` | Detalhe | Um lançamento, as categorias e a que o lugar dele já tem |
| `GET /v1/entry-options` | Lançamento novo e conta fixa | As categorias, as contas e a categoria de cada lugar |
| `GET /v1/recurring-bills` | Contas fixas | As do mês atual, a pagar e pagas, e uma sugestão |
| `GET /v1/budget` | Orçamento | Quanto ainda dá para gastar no mês, por dia e por categoria |
| `GET /v1/budget/categories/:id` | Categoria no orçamento | Os gastos e as contas a pagar dela |
| `GET /v1/year` | Ano | Os últimos 12 meses e as médias dos que fecharam |
| `GET /v1/categories` | Categorias | Nome, desenho, limite e quantos lançamentos tem |

| Mudança | O que faz |
|---|---|
| `POST /v1/transactions`; `DELETE /v1/transactions/:id` | Lança à mão e apaga o que foi lançado assim |
| `PUT /v1/transactions/:id/choices` | Categoria, se entra nas somas e "usar sempre neste lugar" |
| `POST /v1/categories`; `PUT`, `DELETE /v1/categories/:id` | Cria, muda e apaga uma categoria |
| `POST /v1/recurring-bills`; `PUT`, `DELETE /v1/recurring-bills/:id` | Cria, muda e apaga uma conta fixa |
| `PUT /v1/recurring-bills/:id/payment` | Diz se ela está paga no mês atual |
| `POST /v1/recurring-bills/suggestion/dismissal` | Não sugerir mais um nome |

Toda mudança responde 204. A mensagem de 404, 409 e 422 é para quem usa o app. Em 503 a mudança pode ter sido gravada: o app repete o mesmo pedido, com o mesmo `id`, e nada duplica. Se o pedido era apagar, um 404 na repetição quer dizer que já saiu. Nenhuma resposta fica guardada no aparelho (`no-store`).

Fatura paga e transferência entre contas próprias aparecem no Extrato, mas não entram nas somas. Se uma parte falhar, a resposta traz o resto e diz em `missing` o que faltou. Sem nada para mostrar, é 503. Mais de 300 chamadas por minuto da mesma origem recebem 429.

O Node roda o TypeScript direto, sem etapa de compilação. O `tsc` só confere os tipos.

## Hospedagem

O `Dockerfile` monta a imagem que vai para o ar, e o CI a constrói e liga a cada PR. As peças, as permissões e o guarda de gasto estão em [docs/hospedagem.md](docs/hospedagem.md).

## Processo

O fluxo é o gitflow: `feature/*` e `bugfix/*` entram na `develop`, `release/*` e `hotfix/*` entram na `master`. Toda entrada na `master` ganha uma tag com a versão do `package.json`, se a auditoria de segurança do PR passou. O relatório dela sai em um comentário no PR da versão. Ela protege contra descuido, e não contra quem já escreve no repositório: mudança em `.github/` em um PR de versão pede leitura com atenção. As regras de código e de revisão estão no [AGENTS.md](AGENTS.md).

Cada PR passa pelo CI, por uma revisão automática e por um QA, que sobe a Bank-API e o Bank-BFF juntos com dados inventados. O QA roda quando a PR abre; para repetir, ponha a label `qa`. Os agentes ficam no [Bank-Agents](https://github.com/rodrigovart/Bank-Agents), chamados por commit fixado, para que um PR não mude quem o revisa. Eles comentam, mas não travam o merge.

## Roadmap

- [x] Pareamento do aparelho
- [x] Cliente da Bank-API
- [x] Início e Extrato
- [x] Categorias, contas fixas, orçamento, ano e lançamentos à mão
- [ ] Detalhe da fatura
- [x] Preparação da hospedagem
- [ ] Publicação
