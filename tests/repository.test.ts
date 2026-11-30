import { DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { doc } from "../src/lib/aws";
import { LIMIAR_URGENCIA_PADRAO, FeedbackRepository } from "../src/lib/repository";
import { montarItemAlerta } from "../src/lib/alert";

const ddb = mockClient(DynamoDBDocumentClient);
const repo = new FeedbackRepository(doc, "Feedbly-test");
const ID = "1795000000000-abcd1234";
const itemFeedback = (n: number) => ({ PK: "EMPRESA#e1", SK: `FEEDBACK#${n}#abcd1234`, id: String(n), status: "novo" });

beforeEach(() => ddb.reset());

describe("FeedbackRepository", () => {
  it("usa o limiar padrão quando a empresa não configurou um", async () => {
    ddb.on(GetCommand).resolves({});
    expect(await repo.getLimiarUrgencia("e1")).toBe(LIMIAR_URGENCIA_PADRAO);
    ddb.on(GetCommand).resolves({ Item: { limiarUrgencia: 6 } });
    expect(await repo.getLimiarUrgencia("e1")).toBe(6);
  });

  it("atualizarClassificacao só sai do status 'novo' (idempotência) e trata a condição falha", async () => {
    ddb.on(UpdateCommand).resolves({});
    const c = { sentimento: "negativo" as const, tema: "entrega", urgencia: 9 };
    expect(await repo.atualizarClassificacao("e1", ID, c)).toBe(true);
    const input = ddb.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input.ConditionExpression).toBe("#st = :esperado");
    expect(input.Key).toEqual({ PK: "EMPRESA#e1", SK: "FEEDBACK#1795000000000#abcd1234" });

    ddb.on(UpdateCommand).rejects(Object.assign(new Error("x"), { name: "ConditionalCheckFailedException" }));
    expect(await repo.atualizarClassificacao("e1", ID, c)).toBe(false);
    ddb.on(UpdateCommand).rejects(new Error("outro erro"));
    await expect(repo.atualizarClassificacao("e1", ID, c)).rejects.toThrow("outro erro");
    expect(await repo.atualizarClassificacao("e1", "invalido", c)).toBe(false);
  });

  it("registrarAlerta grava o alerta e marca o feedback na mesma transação", async () => {
    ddb.on(TransactWriteCommand).resolves({});
    const alerta = montarItemAlerta(
      { empresaId: "e1", feedbackId: ID, urgencia: 9, tema: "entrega", sentimento: "negativo", trecho: "x" },
      1_790_000_000_000,
      "ab12cd34",
    );
    await repo.registrarAlerta(alerta);
    const itens = ddb.commandCalls(TransactWriteCommand)[0]!.args[0].input.TransactItems!;
    expect(itens).toHaveLength(2);
    expect(itens[1]!.Update!.ExpressionAttributeValues![":s"]).toBe("alertaEnviado");
    await expect(repo.registrarAlerta({ ...alerta, feedbackId: "ruim" })).rejects.toThrow();
  });

  it("listarFeedbacks pagina até completar o limite com filtro e devolve cursor", async () => {
    ddb
      .on(QueryCommand)
      .resolvesOnce({ Items: [itemFeedback(3)], LastEvaluatedKey: { PK: "EMPRESA#e1", SK: "FEEDBACK#3#abcd1234" } })
      .resolvesOnce({ Items: [itemFeedback(2), itemFeedback(1)], LastEvaluatedKey: { PK: "EMPRESA#e1", SK: "FEEDBACK#1#abcd1234" } });
    const r = await repo.listarFeedbacks("e1", { sentimento: "negativo", tema: "Entrega", limite: 2 });
    expect(r.itens.map((i) => i.id)).toEqual(["3", "2"]);
    expect(r.proximoCursor).toBeTruthy();
    const q = ddb.commandCalls(QueryCommand)[0]!.args[0].input;
    expect(q.ExpressionAttributeValues![":tema"]).toBe("entrega");
    expect(q.ScanIndexForward).toBe(false);
  });

  it("listarFeedbacks aceita cursor válido, ignora cursor inválido e termina sem próxima página", async () => {
    ddb.on(QueryCommand).resolves({ Items: [itemFeedback(1)] });
    const cursor = Buffer.from(JSON.stringify({ PK: "EMPRESA#e1", SK: "FEEDBACK#5#abcd1234" })).toString("base64url");
    const r = await repo.listarFeedbacks("e1", { limite: 5, cursor });
    expect(r.proximoCursor).toBeNull();
    expect(ddb.commandCalls(QueryCommand)[0]!.args[0].input.ExclusiveStartKey).toEqual({ PK: "EMPRESA#e1", SK: "FEEDBACK#5#abcd1234" });
    await repo.listarFeedbacks("e1", { limite: 5, cursor: "%%%lixo" });
    expect(ddb.commandCalls(QueryCommand)[1]!.args[0].input.ExclusiveStartKey).toBeUndefined();
  });

  it("listarParaMetricas consulta só a janela de tempo pedida, em todas as páginas", async () => {
    ddb
      .on(QueryCommand)
      .resolvesOnce({ Items: [itemFeedback(1)], LastEvaluatedKey: { PK: "EMPRESA#e1", SK: "x" } })
      .resolvesOnce({ Items: [itemFeedback(2)] });
    const itens = await repo.listarParaMetricas("e1", 1_000);
    expect(itens).toHaveLength(2);
    const q = ddb.commandCalls(QueryCommand)[0]!.args[0].input;
    expect(q.ExpressionAttributeValues![":ini"]).toBe("FEEDBACK#0000000001000#");
    expect(q.ExpressionAttributeValues![":pk"]).toBe("EMPRESA#e1");
  });

  it("getFeedback devolve null para ID inválido sem consultar o banco", async () => {
    expect(await repo.getFeedback("e1", "ruim")).toBeNull();
    expect(ddb.commandCalls(GetCommand)).toHaveLength(0);
  });
});
