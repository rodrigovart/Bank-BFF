# Bank-BFF

BFF (backend for frontend) do [Bank](https://github.com/rodrigovart/Bank), um app de controle de finanças para iPhone. É a porta de entrada do app: vai cuidar da sessão e montar as respostas das telas com o que vem da [Bank-API](https://github.com/rodrigovart/Bank-API).

> **Aviso:** projeto de portfólio, em construção. Este repositório é público: nenhuma chave, endereço de servidor ou dado real entra aqui.

```
Bank (iPhone) → Bank-BFF → Bank-API → banco de dados e Pluggy
```

Hoje ele entrega as telas Início e Extrato. O app entra com uma chave provisória: o login vem antes de publicar.

A arquitetura é a hexagonal (portas e adaptadores). As camadas, o caminho dos dados e o porquê das escolhas estão em [docs/arquitetura.md](docs/arquitetura.md).

## Como rodar

Precisa do Node na versão do [`.nvmrc`](.nvmrc) e da [Bank-API](https://github.com/rodrigovart/Bank-API) de pé.

```bash
npm ci
cp .env.example .env   # e preencha
npm run dev
curl http://127.0.0.1:3000/health
```

| Comando | O que faz |
|---|---|
| `npm run dev` | Sobe o servidor e reinicia quando um arquivo muda |
| `npm start` | Sobe o servidor |
| `npm test` | Roda os testes |
| `npm run check` | Lint, tipos e testes, como no CI |
| `npm run format` | Formata o código |

## Rotas

Com `DOCS=true` no `.env`, a documentação interativa abre em <http://127.0.0.1:3000/docs>, e o arquivo OpenAPI, em `/docs/json`. Ela é gerada dos schemas das rotas e só liga na própria máquina.

Todas pedem `Authorization: Bearer <APP_KEY>`, menos `/health` e a página `/docs`. Dinheiro em centavos, dias em `AAAA-MM-DD`.

| Rota | Tela | Devolve |
|---|---|---|
| `GET /v1/home` | Início | Somas do mês atual, total das contas e, por banco, a situação, as contas e os cartões com a próxima fatura |
| `GET /v1/statement?month=AAAA-MM` | Extrato | Somas do mês e os lançamentos por dia, com banco, parcela e propósito |

Fatura paga e transferência entre contas próprias aparecem no Extrato, mas não entram nas somas. Se uma parte falhar, a resposta traz o resto e diz em `missing` o que faltou. Sem nada para mostrar, é 503.

O Node roda o TypeScript direto, sem etapa de compilação. O `tsc` só confere os tipos.

## Processo

O fluxo é o gitflow: `feature/*` e `bugfix/*` entram na `develop`, `release/*` e `hotfix/*` entram na `master`. Toda entrada na `master` ganha uma tag com a versão do `package.json`. As regras de código e de revisão estão no [AGENTS.md](AGENTS.md).

Cada PR passa pelo CI, por uma revisão automática e por um QA, que sobe a Bank-API e o Bank-BFF juntos com dados inventados. O QA roda quando a PR abre; para repetir, ponha a label `qa`. Os agentes ficam no [Bank-Agents](https://github.com/rodrigovart/Bank-Agents), chamados por commit fixado, para que um PR não mude quem o revisa. Eles comentam, mas não travam o merge.

## Roadmap

- [ ] Login do app
- [x] Cliente da Bank-API
- [x] Início e Extrato
- [ ] Categorias
- [ ] Detalhe da fatura
- [ ] Hospedagem
