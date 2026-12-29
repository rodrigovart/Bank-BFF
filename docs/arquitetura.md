# Arquitetura do Bank-BFF

O Bank-BFF segue o padrão **backend for frontend**: um servidor feito para um app só, que entrega a cada tela a resposta de que ela precisa. Por dentro, usa a **arquitetura hexagonal** (portas e adaptadores), como a [Bank-API](https://github.com/rodrigovart/Bank-API), em uma versão menor: aqui não há regra de negócio nem armazenamento de dados financeiros.

> Existem as telas Início e Extrato. O login ainda não: o app apresenta uma chave provisória, que serve só enquanto o BFF atende a própria máquina.

## O sistema

```mermaid
flowchart LR
  App["Bank<br>(iPhone)"] --> BFF["Bank-BFF<br>sessão e telas"]
  BFF --> API["Bank-API<br>regras e dados"]
  API --> DB[("Banco de dados")]
  API --> Pluggy["Pluggy<br>(Open Finance)"]
```

| Serviço | Responsabilidade | Não faz |
|---|---|---|
| **Bank-BFF** | Login do app e respostas prontas para cada tela | Regra de negócio, armazenamento, Pluggy |
| **Bank-API** | Regras, armazenamento e integrações | Sessão do app, formato de tela |

O app só conhece o BFF. A Bank-API pode mudar sem quebrar o app já instalado, porque o contrato com ele fica aqui.

## Por dentro

```mermaid
flowchart LR
  Rotas["routes/<br>entrada e sessão"] --> Telas["screens/<br>montagem das telas"]
  Telas --> Porta["Porta (contrato)"]
  Cliente["adapters/bank-api/<br>cliente HTTP"] -. implementa .-> Porta
```

| Parte | O que faz |
|---|---|
| **Rota** | Valida a entrada, confere a sessão, chama a montagem e responde |
| **Montagem** | Junta e formata os dados de uma tela, em TypeScript puro |
| **Porta** | Contrato que a montagem pede, como "saldo e situação dos bancos" |
| **Cliente da Bank-API** | Cumpre a porta por HTTP, com tempo limite e tratamento de falha |
| **`server.ts`** | Lê o ambiente e liga cada porta ao seu adaptador |

### Pastas

```
src/
  server.ts          partida e escolha das implementações   (existe)
  app.ts             monta o Fastify e trata os erros       (existe)
  config.ts          lê e valida o ambiente                 (existe)
  routes/            entrada e sessão                       (existe)
  screens/           montagem das telas e portas            (existe)
  adapters/
    bank-api/        cliente da Bank-API                    (existe)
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
| O Extrato vem com o mês inteiro | As somas já precisam de todos os lançamentos do mês, e o app busca dentro dele | Um mês com mais de 10 mil lançamentos vira erro, e não uma lista cortada |
| Uma chave para o app e outra para a API | Quem extrair a do app não alcança a API | Duas chaves para guardar |
| Fastify, e não NestJS | Pequeno, com validação por schema e testes sem abrir porta | A organização depende deste documento e da revisão |
| Node roda o TypeScript direto | Sem etapa de compilação. O que é testado é o que vai para produção | Não dá para usar `enum` nem `namespace` |
| `node:test` e Biome | Menos dependências para vigiar | Menos plugins que Jest e ESLint |

## Ainda em aberto

- Forma de login do app.
- Hospedagem.
