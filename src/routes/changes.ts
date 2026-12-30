import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  type BankChanges,
  BankDataError,
  type NewCategory,
  type NewRecurringBill,
  type NewTransaction,
  RefusedChange,
  type TransactionEdit,
} from "../screens/bank-data.ts";
import {
  billFields,
  categoryFields,
  categoryId,
  dismissalFields,
  editFields,
  input,
  paymentFields,
  transactionFields,
  uuid,
} from "./inputs.ts";
import { changeResponses, protectedRoute } from "./schemas.ts";

type ById = { Params: { id: string } };

/** O que a pessoa muda. Quem confere as regras é a Bank-API: aqui passa só o que tem o formato certo. */
export function changeRoutes(app: FastifyInstance, changes: BankChanges): void {
  const params = input({ id: uuid });
  const categoryParams = input({ id: categoryId });
  const describe = (summary: string, more: object) => ({
    // Nenhum destes pedidos chega perto disso.
    bodyLimit: 4096,
    schema: { ...protectedRoute, summary, response: changeResponses, ...more },
  });

  app.post<{ Body: NewCategory }>(
    "/v1/categories",
    describe("Cria uma categoria", { body: input({ id: uuid, ...categoryFields }) }),
    (request, reply) => save(request, reply, changes.addCategory(request.body)),
  );
  app.put<ById & { Body: Omit<NewCategory, "id"> }>(
    "/v1/categories/:id",
    describe("Muda uma categoria", { params: categoryParams, body: input(categoryFields) }),
    (request, reply) =>
      save(request, reply, changes.updateCategory({ ...request.body, id: request.params.id })),
  );
  app.delete<ById & { Querystring: { moveTo: string } }>(
    "/v1/categories/:id",
    describe("Apaga uma categoria e passa o que é dela para a categoria `moveTo`", {
      params: categoryParams,
      querystring: input({ moveTo: categoryId }),
    }),
    (request, reply) => save(request, reply, changes.deleteCategory(request.params.id, request.query.moveTo)),
  );

  app.post<{ Body: NewTransaction }>(
    "/v1/transactions",
    describe("Lança à mão", { body: input({ id: uuid, ...transactionFields }) }),
    (request, reply) => save(request, reply, changes.addTransaction(request.body)),
  );
  app.put<ById & { Body: TransactionEdit }>(
    "/v1/transactions/:id/choices",
    describe("Muda a categoria, se entra nas somas e a regra do lugar", { params, body: input(editFields) }),
    (request, reply) => save(request, reply, changes.updateTransaction(request.params.id, request.body)),
  );
  app.delete<ById>(
    "/v1/transactions/:id",
    describe("Apaga o que foi lançado à mão", { params }),
    (request, reply) => save(request, reply, changes.deleteTransaction(request.params.id)),
  );

  app.post<{ Body: NewRecurringBill }>(
    "/v1/recurring-bills",
    describe("Cria uma conta fixa", { body: input({ id: uuid, ...billFields }) }),
    (request, reply) => save(request, reply, changes.addRecurringBill(request.body)),
  );
  app.put<ById & { Body: Omit<NewRecurringBill, "id"> }>(
    "/v1/recurring-bills/:id",
    describe("Muda uma conta fixa", { params, body: input(billFields) }),
    (request, reply) =>
      save(request, reply, changes.updateRecurringBill({ ...request.body, id: request.params.id })),
  );
  app.delete<ById>(
    "/v1/recurring-bills/:id",
    describe("Apaga uma conta fixa. Os lançamentos continuam", { params }),
    (request, reply) => save(request, reply, changes.deleteRecurringBill(request.params.id)),
  );
  app.put<ById & { Body: { isPaid: boolean } }>(
    "/v1/recurring-bills/:id/payment",
    describe("Diz se a conta fixa está paga no mês atual", { params, body: input(paymentFields) }),
    (request, reply) => save(request, reply, changes.setPaid(request.params.id, request.body.isPaid)),
  );
  app.post<{ Body: { name: string } }>(
    "/v1/recurring-bills/suggestion/dismissal",
    describe("Não sugerir mais este nome", { body: input(dismissalFields) }),
    (request, reply) => save(request, reply, changes.dismissSuggestion(request.body.name)),
  );
}

async function save(request: FastifyRequest, reply: FastifyReply, change: Promise<void>) {
  try {
    await change;
    return reply.code(204).send();
  } catch (error) {
    if (error instanceof RefusedChange) return reply.code(error.status).send({ error: error.message });
    if (!(error instanceof BankDataError)) throw error;
    request.log.warn({ failures: [error.message] }, "Mudança não gravada");
    // Pode ter gravado sem a resposta chegar. Repetir não grava duas vezes: quem cria escolhe o `id`.
    // Apagar de novo o que já saiu responde 404.
    return reply.code(503).send({ error: "Não foi possível salvar agora. Tente de novo." });
  }
}
