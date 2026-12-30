import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { type BankData, BankDataError } from "../screens/bank-data.ts";
import { buildBudget, buildCategoryBudget } from "../screens/budget.ts";
import { buildEntryOptions, buildTransactionDetail } from "../screens/entry.ts";
import { buildBanks, buildHome } from "../screens/home.ts";
import { buildRecurringBills } from "../screens/recurring-bills.ts";
import { buildSearch, buildStatement } from "../screens/statement.ts";
import { buildYear } from "../screens/year.ts";
import { categoryId, input, month, searchText, uuid } from "./inputs.ts";
import {
  banksResponse,
  budgetResponse,
  categoriesResponse,
  categoryBudgetResponse,
  entryOptionsResponse,
  failures,
  homeResponse,
  protectedRoute,
  recurringBillsResponse,
  searchResponse,
  statementResponse,
  transactionDetailResponse,
  yearResponse,
} from "./schemas.ts";

type ById = { Params: { id: string } };
type Built<T> = { screen: T | null; failures: string[] };

export function screenRoutes(app: FastifyInstance, data: BankData, now: () => Date): void {
  const describe = (summary: string, response: object, more: object = {}) => ({
    schema: {
      ...protectedRoute,
      summary,
      response: { 200: response, 401: failures[401], 503: failures[503] },
      ...more,
    },
  });
  /** Com um parâmetro que pode vir errado ou apontar para o que não existe mais. */
  const describeOne = (summary: string, response: object, id: object) =>
    describe(summary, response, { params: input({ id }), response: { 200: response, ...failures } });

  app.get("/v1/home", describe("Início: o mês atual e os bancos", homeResponse), async (request, reply) => {
    const { screen, failures } = await buildHome(data, now());
    const isEmpty = screen.summary === null && screen.banks === null;
    return show(request, reply, { screen: isEmpty ? null : screen, failures });
  });

  app.get(
    "/v1/banks",
    describe("As contas e os cartões de cada banco", banksResponse),
    async (request, reply) => show(request, reply, await buildBanks(data, now())),
  );

  app.get<{ Querystring: { month: string } }>(
    "/v1/statement",
    describe("Extrato de um mês, por dia", statementResponse, {
      querystring: input({ month }),
      response: { 200: statementResponse, 400: failures[400], 401: failures[401], 503: failures[503] },
    }),
    async (request, reply) => show(request, reply, await buildStatement(data, request.query.month, now())),
  );

  // O que a pessoa procura diz muito sobre ela, e o endereço de uma chamada fica nos logs, aqui e na hospedagem.
  app.post<{ Body: { text: string } }>(
    "/v1/statement/search",
    {
      bodyLimit: 1024,
      ...describe(
        "Procura em todos os meses do Extrato. Só lê: é `POST` para o texto não ir no endereço",
        searchResponse,
        {
          body: input({ text: searchText }),
          response: { 200: searchResponse, 400: failures[400], 401: failures[401], 503: failures[503] },
        },
      ),
    },
    async (request, reply) => show(request, reply, await buildSearch(data, request.body.text)),
  );

  app.get("/v1/year", describe("Os últimos 12 meses", yearResponse), async (request, reply) =>
    show(request, reply, await buildYear(data, now())),
  );

  app.get("/v1/budget", describe("Orçamento do mês atual", budgetResponse), async (request, reply) =>
    show(request, reply, await buildBudget(data, now())),
  );

  app.get<ById>(
    "/v1/budget/categories/:id",
    describeOne("Uma categoria no orçamento do mês atual", categoryBudgetResponse, categoryId),
    (request, reply) =>
      whole(request, reply, buildCategoryBudget(data, request.params.id.toLowerCase(), now()), () =>
        reply.code(404).send({ error: "Essa categoria não existe mais." }),
      ),
  );

  app.get(
    "/v1/recurring-bills",
    describe("Contas fixas do mês atual", recurringBillsResponse),
    async (request, reply) => show(request, reply, await buildRecurringBills(data, now())),
  );

  app.get("/v1/categories", describe("Categorias e limites", categoriesResponse), (request, reply) =>
    whole(
      request,
      reply,
      data.categories().then((categories) => ({ categories })),
    ),
  );

  app.get(
    "/v1/entry-options",
    describe("O que um lançamento novo ou uma conta fixa deixam escolher", entryOptionsResponse),
    (request, reply) => whole(request, reply, buildEntryOptions(data)),
  );

  app.get<ById>(
    "/v1/transactions/:id",
    describeOne("Um lançamento e o que dá para mudar nele", transactionDetailResponse, uuid),
    (request, reply) =>
      whole(request, reply, buildTransactionDetail(data, request.params.id), () =>
        reply.code(404).send({ error: "Esse lançamento não existe mais." }),
      ),
  );
}

function show<T>(request: FastifyRequest, reply: FastifyReply, { screen, failures }: Built<T>) {
  if (failures.length > 0) request.log.warn({ failures }, "Tela incompleta");
  return screen ?? unavailable(reply);
}

/** Uma tela que não serve pela metade: se uma parte falha, nada aparece. */
async function whole<T>(
  request: FastifyRequest,
  reply: FastifyReply,
  screen: Promise<T | null>,
  notFound: () => FastifyReply = () => unavailable(reply),
) {
  try {
    return (await screen) ?? notFound();
  } catch (error) {
    if (!(error instanceof BankDataError)) throw error;
    return show(request, reply, { screen: null, failures: [error.message] });
  }
}

const unavailable = (reply: FastifyReply) =>
  reply.code(503).send({ error: "Não foi possível carregar seus dados agora." });
