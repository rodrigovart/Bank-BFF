# Hospedagem

O plano é rodar no Google Cloud Run, em São Paulo, com o PostgreSQL no Neon. **Nada está publicado ainda.** Este documento diz quais são as peças, o que cada uma recebe e o que conferir antes de abrir. Os comandos entram aqui quando a conta existir, já testados.

```mermaid
flowchart LR
  App["Bank<br>(iPhone)"] -- internet --> BFF["Bank-BFF<br>público"]
  BFF -- identidade e chave --> API["Bank-API<br>fechada"]
  BFF --> D1[("aparelhos")]
  API --> D2[("dados")]
  Agenda["Agendador"] --> Sync["tarefa: sincronizar"] --> D2
  Agenda --> Backup["tarefa: backup"] --> Balde[("arquivos criptografados")]
  Orcamento["Orçamento do Google"] -- aviso --> Guarda["Guarda de gasto"] -. fecha .-> BFF
```

## Peças

Cada peça tem a própria conta de serviço, só com a permissão da última coluna.

| Peça | Imagem e comando | Quem chama | Recebe | Permissão |
|---|---|---|---|---|
| Bank-BFF | BFF, o padrão | A internet | `DATABASE_URL`, `BANK_API_KEY`, `BANK_API_URL`, `BANK_API_IDENTITY=google`, `PROXY_HOPS=1` | Chamar a Bank-API |
| Guarda de gasto | BFF, `node src/spending-guard.ts` | O aviso de orçamento | `BFF_SERVICE` | Ler e mudar o acesso do Bank-BFF |
| Bank-API e as tarefas | Ver o [guia de lá](https://github.com/rodrigovart/Bank-API/blob/develop/docs/hospedagem.md) | O BFF e o agendador | | |

- Cada serviço roda com **no máximo uma instância**. Isso limita o gasto, e o limite de chamadas por origem conta em memória.
- Chaves e `DATABASE_URL` ficam no cofre do Google, e não na configuração do serviço.
- O Cloud Run põe quem chamou no fim do `X-Forwarded-For`. Por isso `PROXY_HOPS=1`. Um domínio próprio com balanceador na frente mudaria esse número.
- O acesso público do BFF é dado com a permissão de chamar para `allUsers`. O Google também oferece desligar a conferência de acesso: não use, porque o guarda não conseguiria fechar.

## Guarda de gasto

O orçamento do Google avisa várias vezes por dia quanto o mês já custou. Quando o valor chega ao orçamento, o guarda tira o acesso público do BFF. O Google recusa as chamadas dali em diante e não cobra por elas.

- Ele não desliga o faturamento: o Google avisa que isso pode apagar recursos de vez.
- O aviso atrasa algumas horas, então o gasto pode passar um pouco do orçamento.
- Para reabrir no mesmo mês, aumente antes o orçamento. Senão, o próximo aviso fecha de novo.
- Risco aceito: a permissão de mudar o acesso também serviria para abrir. Quem garante que ele só fecha é o código. Ele não atende a internet, só lê dois números do aviso e só alcança o BFF, que já é público e continua pedindo a chave do aparelho.
- As tarefas diárias continuam. O gasto delas é pequeno e não depende de quem está na internet.

## Parear o iPhone

O código sai de um comando, e não de uma rota. Rode no seu computador com o endereço do banco publicado em um arquivo que o git ignora:

```bash
node --env-file=.env.producao src/commands/pair.ts
```

## Antes de abrir para a internet

- [ ] Chamar a Bank-API de fora, sem identidade, e receber 403
- [ ] Chamar o guarda de fora e receber 403
- [ ] Mandar um aviso de teste acima do orçamento e ver o BFF fechar. Depois, reabrir
- [ ] Fazer uma rajada de um aparelho e ver 429, com outra rede ainda atendida
- [ ] Conferir no log que o endereço de quem chama é o real
- [ ] Rodar a sincronização e o backup pelo agendador, e restaurar esse backup em um banco vazio
