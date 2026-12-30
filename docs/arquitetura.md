# Arquitetura do Bank-BFF

O Bank-BFF segue o padrão **backend for frontend**: um servidor feito para um app só, que entrega a cada tela a resposta de que ela precisa. Por dentro, usa a **arquitetura hexagonal** (portas e adaptadores), como a [Bank-API](https://github.com/rodrigovart/Bank-API), em uma versão menor: aqui não há regra de negócio nem armazenamento de dados financeiros, só dos aparelhos pareados.

> Existem as telas Início, Extrato, Detalhe, Contas fixas, Orçamento, Ano e Categorias. O app entra com a chave que recebeu ao parear o aparelho.

## O sistema

```mermaid
flowchart LR
  App["Bank<br>(iPhone)"] --> BFF["Bank-BFF<br>sessão e telas"]
  BFF --> Devices[("Aparelhos")]
  BFF --> API["Bank-API<br>regras e dados"]
  API --> DB[("Banco de dados")]
  API --> Pluggy["Pluggy<br>(Open Finance)"]
```

| Serviço | Responsabilidade | Não faz |
|---|---|---|
| **Bank-BFF** | Pareamento do aparelho e respostas prontas para cada tela | Regra de negócio, armazenamento de dado financeiro, Pluggy |
| **Bank-API** | Regras, armazenamento e integrações | Sessão do app, formato de tela |

O app só conhece o BFF. A Bank-API pode mudar sem quebrar o app já instalado, porque o contrato com ele fica aqui.

## Por dentro

```mermaid
flowchart LR
  Rotas["routes/<br>entrada e sessão"] --> Telas["screens/<br>montagem das telas"]
  Telas --> Porta["Porta (contrato)"]
  Rotas --> Aparelhos["devices/<br>contrato dos aparelhos"]
  Banco["adapters/database/<br>PostgreSQL"] -. implementa .-> Aparelhos
  Cliente["adapters/bank-api/<br>cliente HTTP"] -. implementa .-> Porta
```

| Parte | O que faz |
|---|---|
| **Rota** | Valida a entrada, confere a sessão, chama a montagem e responde |
| **Montagem** | Junta e formata os dados de uma tela, em TypeScript puro |
| **Porta** | Contrato que a montagem pede, como "saldo e situação dos bancos" |
| **Cliente da Bank-API** | Cumpre a porta por HTTP, com tempo limite e tratamento de falha |
| **Aparelhos** | Contrato do pareamento, e como o código e a chave são gerados |
| **Banco de dados** | Cumpre esse contrato: gasta o código, confere e cancela a chave |
| **Guarda de gasto** | Serviço à parte, com a mesma imagem. Fecha o acesso público quando o mês chega ao orçamento |
| **`server.ts`** | Lê o ambiente e liga cada porta ao seu adaptador |

### Pastas

```
src/
  server.ts          partida e escolha das implementações   (existe)
  spending-guard.ts  partida do guarda de gasto             (existe)
  app.ts             monta o Fastify e trata os erros       (existe)
  config.ts          lê e valida o ambiente                 (existe)
  routes/            entrada e sessão                       (existe)
  screens/           montagem das telas e portas            (existe)
  devices/           contrato dos aparelhos, código e chave (existe)
  spending/          decisão do guarda de gasto             (existe)
  commands/          `pair` e `devices`, para quem administra (existe)
  adapters/
    database/        aparelhos no PostgreSQL              (existe)
    bank-api/        cliente da Bank-API                    (existe)
    google/          identidade e acesso público            (existe)
test/
```

## Caminho de uma requisição

```mermaid
sequenceDiagram
  participant A as App
  participant R as Rota
  participant M as Montagem
  participant C as Cliente da Bank-API
  A->>R: abre a tela do mês
  R->>R: confere a sessão
  R->>M: monta a tela
  par
    M->>C: bancos
  and
    M->>C: lançamentos do mês
  end
  C-->>M: o que veio e o que falhou
  M-->>R: resposta da tela, com o que faltou
  R-->>A: JSON
```

Se uma parte falhar, a tela recebe o resto, com o aviso do que faltou e de quando é o dado.

## Escolhas

| Escolha | Por quê | O que custa |
|---|---|---|
| BFF separado da API | O serviço aberto à internet não guarda os dados nem as chaves da Pluggy | Dois deploys e uma chamada a mais |
| Resposta por tela | O app faz uma chamada em vez de várias, e não refaz contas | Tela nova pode pedir mudança aqui |
| Somas da tela aqui, e o que é gasto na API | A regra vale para qualquer tela; a soma depende de qual tela pede | Mudar o que é gasto é um PR lá |
| O app não guarda nada, e as respostas vão com `no-store` | Não sobra dado financeiro no aparelho | Sem internet, o app só avisa |
| Mudança passa direto para a Bank-API | A regra é dela, e a frase da recusa também, escrita lá para quem usa o app e com até 200 letras aqui. O BFF confere só o formato e descarta campo a mais | Os dois contratos são parecidos |
| O Extrato vem com o mês inteiro | As somas já precisam de todos os lançamentos do mês, e o app busca dentro dele | Um mês com mais de 10 mil lançamentos vira erro, e não uma lista cortada |
| Uma chave por aparelho e outra para a API | Quem extrair a do aparelho não alcança a API, e dá para cancelar só um | O BFF precisa de um banco de dados |
| Pareamento, e não senha | O app atende uma pessoa. Não há senha para vazar nem recuperar | Parear pede acesso ao servidor |
| O Face ID não entra no contrato | Ele acontece dentro do iPhone, e o servidor não teria como conferir. Lá, protege a chave guardada | O servidor confia na chave, e não em quem segura o aparelho |
| Código longo, sem limite de erros | Com limite, qualquer um erraria de propósito para impedir o pareamento | 12 caracteres para digitar, uma vez |
| Limite por origem em memória | Não pede outro serviço, e só uma instância roda | Recomeça quando o servidor reinicia |
| O guarda fecha o acesso, e não o faturamento | Desligar o faturamento pode apagar recursos de vez | As tarefas diárias continuam gastando um pouco |
| Fastify, e não NestJS | Pequeno, com validação por schema e testes sem abrir porta | A organização depende deste documento e da revisão |
| Node roda o TypeScript direto | Sem etapa de compilação. O que é testado é o que vai para produção | Não dá para usar `enum` nem `namespace` |
| `node:test` e Biome | Menos dependências para vigiar | Menos plugins que Jest e ESLint |

## Ainda em aberto

- Publicação. O plano está em [hospedagem.md](hospedagem.md).
