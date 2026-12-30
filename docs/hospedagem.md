# Hospedagem

Os servidores rodam no Google Cloud Run, em São Paulo, com o PostgreSQL no Neon. Só o Bank-BFF está aberto para a internet, e ele só entrega dados a um aparelho pareado. Este documento diz quais são as peças, o que cada uma recebe, como criar tudo do zero e o que conferir antes de abrir.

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
| Bank-BFF | BFF, o padrão | A internet | `DATABASE_URL`, `BANK_API_KEY`, `BANK_API_URL`, `BANK_API_IDENTITY=google`, `PROXY_HOPS=1` e, se o dono quiser, `LOG_BODIES=true` | Chamar a Bank-API |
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

## Criar do zero

Os comandos abaixo criaram o ambiente atual. Entre na conta com `gcloud auth login` e troque os valores do primeiro bloco. As permissões novas levam cerca de um minuto para valer: até lá, uma chamada pode receber 403.

### 1. Base e orçamento

O orçamento vem antes de tudo que gasta.

```bash
export CLOUDSDK_CORE_PROJECT=meu-projeto
P=$CLOUDSDK_CORE_PROJECT
L=southamerica-east1
FATURAMENTO=000000-000000-000000
conta() { echo "serviceAccount:$1@$P.iam.gserviceaccount.com"; }

gcloud services enable run.googleapis.com cloudscheduler.googleapis.com secretmanager.googleapis.com \
  artifactregistry.googleapis.com cloudbuild.googleapis.com pubsub.googleapis.com \
  billingbudgets.googleapis.com monitoring.googleapis.com iam.googleapis.com \
  cloudresourcemanager.googleapis.com cloudbilling.googleapis.com

gcloud pubsub topics create orcamento
gcloud billing budgets create --billing-account=$FATURAMENTO --display-name=Bank \
  --budget-amount=20BRL --calendar-period=month --filter-projects=projects/$P \
  --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0 \
  --notifications-rule-pubsub-topic=projects/$P/topics/orcamento
```

### 2. Contas, cofre e imagens

```bash
for nome in bank-bff bank-api bank-sincronizar bank-backup bank-guarda bank-agendador bank-aviso bank-construtor; do
  gcloud iam service-accounts create $nome
done

for nome in api-database-url bff-database-url service-key pluggy-client-id pluggy-client-secret pluggy-item-ids; do
  gcloud secrets create $nome --replication-policy=user-managed --locations=$L
done
openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add service-key --data-file=-

ler() { gcloud secrets add-iam-policy-binding $1 --member=$(conta $2) --role=roles/secretmanager.secretAccessor; }
ler bff-database-url bank-bff
ler service-key bank-bff

gcloud artifacts repositories create bank --location=$L --repository-format=docker
gcloud artifacts repositories add-iam-policy-binding bank --location=$L \
  --member=$(conta bank-construtor) --role=roles/artifactregistry.writer
gcloud projects add-iam-policy-binding $P --member=$(conta bank-construtor) \
  --role=roles/logging.logWriter --condition=None
```

Os outros valores entram pela entrada do comando, nunca como argumento, que ficaria no histórico do terminal:

```bash
read -rs valor && printf %s "$valor" | gcloud secrets versions add bff-database-url --data-file=-; unset valor
```

No Neon, cada serviço tem o próprio banco e o próprio usuário. Com o dono do projeto, para `bank_bff` e depois para `bank_api`:

```sql
CREATE ROLE bank_bff LOGIN PASSWORD '...';
GRANT bank_bff TO CURRENT_USER;
CREATE DATABASE bank_bff;
ALTER DATABASE bank_bff OWNER TO bank_bff;
REVOKE ALL ON DATABASE bank_bff FROM PUBLIC;
```

### 3. Construir a imagem

O Google constrói a partir da tag publicada, e não do que está no computador. Salve como `construir.yaml`:

```yaml
steps:
  - name: gcr.io/cloud-builders/docker
    args: [build, --tag, $_IMAGEM, .]
images: [$_IMAGEM]
serviceAccount: projects/$PROJECT_ID/serviceAccounts/bank-construtor@$PROJECT_ID.iam.gserviceaccount.com
options:
  logging: CLOUD_LOGGING_ONLY
```

```bash
VERSAO=0.5.1
IMAGEM=$L-docker.pkg.dev/$P/bank/bank-bff:$VERSAO
gcloud builds submit https://github.com/rodrigovart/Bank-BFF --git-source-revision=v$VERSAO \
  --config=construir.yaml --substitutions=_IMAGEM=$IMAGEM
```

### 4. Guarda de gasto

```bash
gcloud run deploy bank-guarda --region=$L --image=$IMAGEM \
  --service-account=bank-guarda@$P.iam.gserviceaccount.com \
  --command=node --args=src/spending-guard.ts \
  --set-env-vars=BFF_SERVICE=projects/$P/locations/$L/services/bank-bff \
  --no-allow-unauthenticated --ingress=internal --max-instances=1 --memory=512Mi --cpu=1
gcloud run services add-iam-policy-binding bank-guarda --region=$L \
  --member=$(conta bank-aviso) --role=roles/run.invoker

GUARDA=$(gcloud run services describe bank-guarda --region=$L --format='value(status.url)')
gcloud pubsub subscriptions create orcamento-guarda --topic=orcamento --push-endpoint=$GUARDA/ \
  --push-auth-service-account=bank-aviso@$P.iam.gserviceaccount.com --push-auth-token-audience=$GUARDA \
  --ack-deadline=60 --min-retry-delay=60s --max-retry-delay=600s --expiration-period=never
```

### 5. Bank-API e Bank-BFF

Primeiro a Bank-API e as tarefas, pelo [guia de lá](https://github.com/rodrigovart/Bank-API/blob/develop/docs/hospedagem.md). Depois:

```bash
API=$(gcloud run services describe bank-api --region=$L --format='value(status.url)')
gcloud run deploy bank-bff --region=$L --image=$IMAGEM \
  --service-account=bank-bff@$P.iam.gserviceaccount.com \
  --set-secrets=DATABASE_URL=bff-database-url:1,BANK_API_KEY=service-key:1 \
  --set-env-vars=BANK_API_URL=$API,BANK_API_IDENTITY=google,PROXY_HOPS=1 \
  --no-allow-unauthenticated --max-instances=1 --memory=512Mi --cpu=1

gcloud iam roles create fecharAcesso --project=$P --title="Fechar o acesso publico" --stage=GA \
  --permissions=run.services.getIamPolicy,run.services.setIamPolicy
gcloud run services add-iam-policy-binding bank-bff --region=$L \
  --member=$(conta bank-guarda) --role=projects/$P/roles/fecharAcesso
```

O BFF nasce fechado. Abrir é o último passo, depois da lista do fim desta página. Para abrir, ou reabrir depois que o guarda fechou:

```bash
gcloud run services add-iam-policy-binding bank-bff --region=$L --member=allUsers --role=roles/run.invoker
```

Para fechar à mão:

```bash
gcloud run services remove-iam-policy-binding bank-bff --region=$L --member=allUsers --role=roles/run.invoker
```

Para mandar ao guarda um aviso de teste, abaixo do orçamento. Com `costAmount` acima de `budgetAmount`, ele fecha o BFF de verdade:

```bash
gcloud pubsub topics publish orcamento --message='{"costAmount":0.01,"budgetAmount":20.0,"currencyCode":"BRL"}'
```

## Logs, painel e alerta de erro

Os logs dos servidores e das tarefas ficam 30 dias no Google. O [painel.json](painel.json) mostra chamadas, tempo de resposta, tarefas, memória, erros e o que cada servidor recebeu e respondeu.

- **O corpo das chamadas vem desligado.** Ligado, ele põe saldo e lançamento no log, legíveis para quem entrar na conta do Google. Para ligar, use o comando abaixo. Para parar, o mesmo com `false`: o que já foi registrado some em 30 dias.
- A chave do aparelho e o código de pareamento nunca entram, e um CPF no nome de um lançamento aparece como `[oculto]`.
- O Cloud Run corta cada linha de log em 100 KB. Corpo grande, como o do Extrato, sai em partes: `part` e `parts` dizem a ordem, e `text`, juntado, é o corpo inteiro.

```bash
for s in bank-api bank-bff; do
  gcloud run services update $s --region=$L --update-env-vars=LOG_BODIES=true
done
```

Para criar o painel e o alerta, rode na pasta `docs`. O alerta usa o canal de e-mail criado no [guia da Bank-API](https://github.com/rodrigovart/Bank-API/blob/develop/docs/hospedagem.md#6-alertas):

```bash
gcloud monitoring dashboards create --config-from-file=painel.json

cat > erro.json <<JSON
{
  "displayName": "Bank: servidor com erro", "combiner": "OR", "notificationChannels": ["$CANAL"],
  "conditions": [{
    "displayName": "Resposta 5xx ou erro no log",
    "conditionMatchedLog": {
      "filter": "resource.type=\\"cloud_run_revision\\" AND (severity>=ERROR OR jsonPayload.level>=50 OR httpRequest.status>=500)"
    }
  }],
  "alertStrategy": { "notificationRateLimit": { "period": "3600s" }, "autoClose": "86400s" }
}
JSON
gcloud monitoring policies create --policy-from-file=erro.json
```

## Parear o iPhone

O código sai de um comando, e não de uma rota. Rode no seu computador com o endereço do banco publicado em um arquivo que o git ignora:

```bash
node --env-file=.env.producao src/commands/pair.ts
```

## Antes de abrir para a internet

Refaça a lista ao criar o ambiente do zero, ou ao mudar o que fica na frente do BFF.

- [x] Chamar a Bank-API de fora, sem identidade, e receber 403
- [x] Chamar o guarda de fora e receber 404, porque ele só aceita chamadas de dentro do Google
- [x] Mandar um aviso de teste abaixo do orçamento e ver o guarda responder 204
- [x] Mandar um aviso de teste acima do orçamento e ver o BFF fechar. Depois, reabrir
- [x] Fazer uma rajada de um aparelho e ver 429, com outra rede ainda atendida
- [x] Conferir no log que o endereço de quem chama é o real
- [x] Rodar a sincronização e o backup pelo agendador
- [x] Restaurar um backup com dados em um banco vazio
- [x] Ver o BFF buscar dados na Bank-API com um aparelho pareado
