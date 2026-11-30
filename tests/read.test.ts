import { DynamoDBDocumentClient, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { handler } from "../src/handlers/read";
import { eventoApi } from "./helpers";

const ddb = mockClient(DynamoDBDocumentClient);
const ID = "1795000000000-abcd1234";
const item = {
  PK: "EMPRESA#emp-1",
  SK: "FEEDBACK#1795000000000#abcd1234",
  tipo: "feedback",
  id: ID,
  empresaId: "emp-1",
  conteudo: "oi",
  status: "processado",
  criadoEm: "2026-09-17T12:00:00.000Z",
  sentimento: "positivo",
  tema: "atendimento",
  urgencia: 1,
};

beforeEach(() => ddb.reset());

describe("leituras do dashboard", () => {
  it("401 sem claim de empresa no token", async () => {
    const r = await handler(eventoApi({ resource: "/api/v1/feedbacks" }));
    expect(r.statusCode).toBe(401);
  });

  it("lista só a partição do tenant do JWT, ignorando empresaId da query string", async () => {
    ddb.on(QueryCommand).resolves({ Items: [item] });
    const r = await handler(
      eventoApi({
        resource: "/api/v1/feedbacks",
        empresaId: "emp-1",
        queryStringParameters: { empresaId: "emp-OUTRA", sentimento: "positivo" },
      }),
    );
    expect(r.statusCode).toBe(200);
    const q = ddb.commandCalls(QueryCommand)[0]!.args[0].input;
    expect(q.ExpressionAttributeValues![":pk"]).toBe("EMPRESA#emp-1");
    expect(q.FilterExpression).toContain("sentimento");
    const dados = JSON.parse(r.body).dados;
    expect(dados.itens[0]).not.toHaveProperty("PK"); // chaves internas não vazam
    expect(dados.itens[0].id).toBe(ID);
  });

  it("400 para filtro de sentimento inválido", async () => {
    const r = await handler(
      eventoApi({ resource: "/api/v1/feedbacks", empresaId: "emp-1", queryStringParameters: { sentimento: "raiva" } }),
    );
    expect(r.statusCode).toBe(400);
  });

  it("detalhe: 400 para ID inválido, 404 quando não existe, 200 quando existe", async () => {
    const base = { resource: "/api/v1/feedbacks/{id}", empresaId: "emp-1" };
    expect((await handler(eventoApi({ ...base, pathParameters: { id: "x" } }))).statusCode).toBe(400);

    ddb.on(GetCommand).resolves({});
    expect((await handler(eventoApi({ ...base, pathParameters: { id: ID } }))).statusCode).toBe(404);

    ddb.on(GetCommand).resolves({ Item: item });
    const r = await handler(eventoApi({ ...base, pathParameters: { id: ID } }));
    expect(r.statusCode).toBe(200);
    expect(ddb.commandCalls(GetCommand)[1]!.args[0].input.Key).toEqual({ PK: "EMPRESA#emp-1", SK: item.SK });
  });

  it("métricas agregam os feedbacks da partição do tenant", async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ ...item, criadoEm: new Date().toISOString() }] });
    const r = await handler(eventoApi({ resource: "/api/v1/metrics", empresaId: "emp-1" }));
    expect(r.statusCode).toBe(200);
    expect(JSON.parse(r.body).dados).toMatchObject({ total: 1, porSentimento: { positivo: 1 } });
  });

  it("500 sem vazar detalhes quando o banco falha", async () => {
    ddb.on(QueryCommand).rejects(new Error("detalhe interno"));
    const r = await handler(eventoApi({ resource: "/api/v1/feedbacks", empresaId: "emp-1" }));
    expect(r.statusCode).toBe(500);
    expect(r.body).not.toContain("detalhe interno");
  });
});
