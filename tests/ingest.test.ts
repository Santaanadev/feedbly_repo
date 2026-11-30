import { DynamoDBDocumentClient, GetCommand, PutCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { handler } from "../src/handlers/ingest";
import { eventoApi } from "./helpers";

const ddb = mockClient(DynamoDBDocumentClient);
const sqs = mockClient(SQSClient);

const comChave = (body: unknown) =>
  eventoApi({ httpMethod: "POST", apiKeyId: "key-1", body: typeof body === "string" ? body : JSON.stringify(body) });

beforeEach(() => {
  ddb.reset();
  sqs.reset();
  ddb.on(GetCommand, { Key: { PK: "APIKEY#key-1", SK: "METADATA" } }).resolves({ Item: { empresaId: "emp-1" } });
  ddb.on(PutCommand).resolves({});
  ddb.on(TransactWriteCommand).resolves({});
  sqs.on(SendMessageCommand).resolves({});
});

describe("POST /feedbacks (ingestão)", () => {
  it("401 sem API Key", async () => {
    const r = await handler(eventoApi({ httpMethod: "POST", body: "{}" }));
    expect(r.statusCode).toBe(401);
  });

  it("403 quando a API Key não está vinculada a uma empresa", async () => {
    ddb.on(GetCommand).resolves({});
    const r = await handler(comChave({ conteudo: "oi" }));
    expect(r.statusCode).toBe(403);
  });

  it("400 para JSON inválido e para payload fora do esquema (sem tocar fila nem banco)", async () => {
    expect((await handler(comChave("{nao-json"))).statusCode).toBe(400);
    const r = await handler(comChave({ conteudo: "" }));
    expect(r.statusCode).toBe(400);
    expect(JSON.parse(r.body).erro.detalhes[0].campo).toBe("conteudo");
    expect(sqs.commandCalls(SendMessageCommand)).toHaveLength(0);
    expect(ddb.commandCalls(PutCommand)).toHaveLength(0);
  });

  it("202: grava com status novo, usa o tenant da API Key e publica na fila", async () => {
    const r = await handler(comChave({ conteudo: "Entrega atrasada" }));
    expect(r.statusCode).toBe(202);
    const corpo = JSON.parse(r.body);
    expect(corpo).toMatchObject({ sucesso: true, dados: { status: "novo", duplicado: false } });

    const put = ddb.commandCalls(PutCommand)[0]!.args[0].input;
    expect(put.Item).toMatchObject({ PK: "EMPRESA#emp-1", status: "novo", conteudo: "Entrega atrasada" });
    const msg = JSON.parse(sqs.commandCalls(SendMessageCommand)[0]!.args[0].input.MessageBody!);
    expect(msg).toEqual({ empresaId: "emp-1", feedbackId: corpo.dados.id });
  });

  it("rejeita empresaId enviado no corpo (o tenant nunca vem do cliente)", async () => {
    const r = await handler(comChave({ conteudo: "oi", empresaId: "outra" }));
    expect(r.statusCode).toBe(400);
  });

  it("idempotência: reenvio de feedback ainda 'novo' devolve o original e republica na fila", async () => {
    const original = { PK: "EMPRESA#emp-1", SK: "FEEDBACK#1#aaaa1111", id: "0000000000001-aaaa1111", status: "novo" };
    ddb.on(TransactWriteCommand).rejects(Object.assign(new Error("cancelada"), { name: "TransactionCanceledException" }));
    ddb.on(GetCommand, { Key: { PK: "EMPRESA#emp-1", SK: "IDEMP#chave-12345" } }).resolves({ Item: { feedbackSK: original.SK } });
    ddb.on(GetCommand, { Key: { PK: original.PK, SK: original.SK } }).resolves({ Item: original });

    const r = await handler(comChave({ conteudo: "oi", idempotencyKey: "chave-12345" }));
    expect(r.statusCode).toBe(202);
    expect(JSON.parse(r.body).dados).toMatchObject({ id: original.id, duplicado: true });
    expect(sqs.commandCalls(SendMessageCommand)).toHaveLength(1);
  });

  it("idempotência: reenvio de feedback já processado não republica", async () => {
    const original = { PK: "EMPRESA#emp-1", SK: "FEEDBACK#1#aaaa1111", id: "0000000000001-aaaa1111", status: "processado" };
    ddb.on(TransactWriteCommand).rejects(Object.assign(new Error("cancelada"), { name: "TransactionCanceledException" }));
    ddb.on(GetCommand, { Key: { PK: "EMPRESA#emp-1", SK: "IDEMP#chave-12345" } }).resolves({ Item: { feedbackSK: original.SK } });
    ddb.on(GetCommand, { Key: { PK: original.PK, SK: original.SK } }).resolves({ Item: original });

    const r = await handler(comChave({ conteudo: "oi", idempotencyKey: "chave-12345" }));
    expect(r.statusCode).toBe(202);
    expect(sqs.commandCalls(SendMessageCommand)).toHaveLength(0);
  });

  it("500 com mensagem genérica quando o banco falha (sem vazar detalhes)", async () => {
    ddb.on(PutCommand).rejects(new Error("segredo interno"));
    const r = await handler(comChave({ conteudo: "oi" }));
    expect(r.statusCode).toBe(500);
    expect(r.body).not.toContain("segredo interno");
  });
});
