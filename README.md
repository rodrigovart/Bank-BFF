# Bank-BFF

BFF (backend for frontend) do [Bank](https://github.com/rodrigovart/Bank), um app de controle de finanças para iPhone. É a porta de entrada do app: vai cuidar da sessão e montar as respostas das telas com o que vem da [Bank-API](https://github.com/rodrigovart/Bank-API).

> **Aviso:** projeto de portfólio, em construção. Este repositório é público: nenhuma chave, endereço de servidor ou dado real entra aqui.

```
Bank (iPhone) → Bank-BFF → Bank-API → banco de dados e Pluggy
```

Hoje só existe a base: configuração, `GET /health`, testes e CI.

A arquitetura é a hexagonal (portas e adaptadores). As camadas, o caminho dos dados e o porquê das escolhas estão em [docs/arquitetura.md](docs/arquitetura.md).

## Como rodar

Precisa do Node na versão do [`.nvmrc`](.nvmrc).

```bash
npm ci
cp .env.example .env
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

O Node roda o TypeScript direto, sem etapa de compilação. O `tsc` só confere os tipos.

## Processo

O fluxo é o gitflow: `feature/*` e `bugfix/*` entram na `develop`, `release/*` e `hotfix/*` entram na `master`. Toda entrada na `master` ganha uma tag com a versão do `package.json`. As regras de código e de revisão estão no [AGENTS.md](AGENTS.md).

Cada PR passa pelo CI e por uma revisão automática. O agente fica no [Bank-Agents](https://github.com/rodrigovart/Bank-Agents), chamado por commit fixado, para que um PR não mude quem o revisa. Ele comenta, mas não trava o merge.

## Roadmap

- [ ] Login do app
- [ ] Cliente da Bank-API
- [ ] Respostas das telas: mês, extrato, bancos e fatura
- [ ] Hospedagem
