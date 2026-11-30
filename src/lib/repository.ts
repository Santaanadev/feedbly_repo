import {
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
  type DynamoDBDocumentClient,
} from "@aws-sdk/lib-dynamodb";
import type { AlertaItem, Classificacao, FeedbackItem, Sentimento } from "./types";
import { partesDoId, pkApiKey, pkEmpresa, skFeedback, skIdempotencia, skMetadata } from "./keys";

export const LIMIAR_URGENCIA_PADRAO = 8;

export interface FiltrosListagem {
  sentimento?: Sentimento;
  tema?: string;
  limite: number;
  cursor?: string;
}

export interface ResultadoListagem {
  itens: FeedbackItem[];
  proximoCursor: string | null;
}

export class FeedbackRepository {
  constructor(
    private readonly doc: DynamoDBDocumentClient,
    private readonly tabela: string,
  ) {}

  /** Resolve a empresa dona de uma API Key. Mapeamento APIKEY#<id>/METADATA. */
  async getEmpresaIdPorApiKey(apiKeyId: string): Promise<string | null> {
    const r = await this.doc.send(
      new GetCommand({ TableName: this.tabela, Key: { PK: pkApiKey(apiKeyId), SK: skMetadata } }),
    );
    const empresaId = r.Item?.empresaId as string | undefined;
    return empresaId ?? null;
  }

  async getLimiarUrgencia(empresaId: string): Promise<number> {
    const r = await this.doc.send(
      new GetCommand({ TableName: this.tabela, Key: { PK: pkEmpresa(empresaId), SK: skMetadata } }),
    );
    const limiar = r.Item?.limiarUrgencia;
    return typeof limiar === "number" ? limiar : LIMIAR_URGENCIA_PADRAO;
  }

  /**
   * Grava o feedback. Com idempotencyKey, usa uma transação (marcador IDEMP# + feedback):
   * um reenvio de rede devolve o feedback original em vez de duplicar.
   */
  async salvarFeedback(
    item: FeedbackItem,
    idempotencyKey?: string,
  ): Promise<{ criado: boolean; feedback: FeedbackItem }> {
    if (!idempotencyKey) {
      await this.doc.send(
        new PutCommand({
          TableName: this.tabela,
          Item: item,
          ConditionExpression: "attribute_not_exists(PK)",
        }),
      );
      return { criado: true, feedback: item };
    }

    const marcador = {
      PK: item.PK,
      SK: skIdempotencia(idempotencyKey),
      tipo: "idempotencia",
      feedbackSK: item.SK,
      ttl: Math.floor(Date.now() / 1000) + 24 * 3600,
    };
    try {
      await this.doc.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: this.tabela,
                Item: marcador,
                ConditionExpression: "attribute_not_exists(PK)",
              },
            },
            { Put: { TableName: this.tabela, Item: item } },
          ],
        }),
      );
      return { criado: true, feedback: item };
    } catch (e) {
      if ((e as { name?: string }).name !== "TransactionCanceledException") throw e;
      const existente = await this.doc.send(
        new GetCommand({ TableName: this.tabela, Key: { PK: item.PK, SK: marcador.SK } }),
      );
      const feedbackSK = existente.Item?.feedbackSK as string | undefined;
      if (!feedbackSK) throw e;
      const original = await this.doc.send(
        new GetCommand({ TableName: this.tabela, Key: { PK: item.PK, SK: feedbackSK } }),
      );
      if (!original.Item) throw e;
      return { criado: false, feedback: original.Item as FeedbackItem };
    }
  }

  async getFeedback(empresaId: string, id: string): Promise<FeedbackItem | null> {
    const partes = partesDoId(id);
    if (!partes) return null;
    const r = await this.doc.send(
      new GetCommand({
        TableName: this.tabela,
        Key: { PK: pkEmpresa(empresaId), SK: skFeedback(partes.epoch, partes.curto) },
      }),
    );
    return (r.Item as FeedbackItem | undefined) ?? null;
  }

  /** Grava o resultado da IA. A condição garante processamento idempotente (só sai de "novo"). */
  async atualizarClassificacao(empresaId: string, id: string, c: Classificacao): Promise<boolean> {
    const partes = partesDoId(id);
    if (!partes) return false;
    try {
      await this.doc.send(
        new UpdateCommand({
          TableName: this.tabela,
          Key: { PK: pkEmpresa(empresaId), SK: skFeedback(partes.epoch, partes.curto) },
          UpdateExpression: "SET sentimento = :s, tema = :t, urgencia = :u, #st = :novoStatus",
          ConditionExpression: "#st = :esperado",
          ExpressionAttributeNames: { "#st": "status" },
          ExpressionAttributeValues: {
            ":s": c.sentimento,
            ":t": c.tema,
            ":u": c.urgencia,
            ":novoStatus": "processado",
            ":esperado": "novo",
          },
        }),
      );
      return true;
    } catch (e) {
      if ((e as { name?: string }).name === "ConditionalCheckFailedException") return false;
      throw e;
    }
  }

  /** Registra o alerta e marca o feedback como "alertaEnviado" na mesma transação. */
  async registrarAlerta(alerta: AlertaItem): Promise<void> {
    const partes = partesDoId(alerta.feedbackId);
    if (!partes) throw new Error(`feedbackId inválido: ${alerta.feedbackId}`);
    await this.doc.send(
      new TransactWriteCommand({
        TransactItems: [
          { Put: { TableName: this.tabela, Item: alerta } },
          {
            Update: {
              TableName: this.tabela,
              Key: { PK: alerta.PK, SK: skFeedback(partes.epoch, partes.curto) },
              UpdateExpression: "SET #st = :s",
              ExpressionAttributeNames: { "#st": "status" },
              ExpressionAttributeValues: { ":s": "alertaEnviado" },
            },
          },
        ],
      }),
    );
  }

  /** Lista os feedbacks da partição do tenant, do mais recente para o mais antigo. */
  async listarFeedbacks(empresaId: string, f: FiltrosListagem): Promise<ResultadoListagem> {
    const filtros: string[] = [];
    const valores: Record<string, unknown> = { ":pk": pkEmpresa(empresaId), ":p": "FEEDBACK#" };
    if (f.sentimento) {
      filtros.push("sentimento = :sent");
      valores[":sent"] = f.sentimento;
    }
    if (f.tema) {
      filtros.push("tema = :tema");
      valores[":tema"] = f.tema.toLowerCase();
    }

    let chave: Record<string, unknown> | undefined = f.cursor ? decodificarCursor(f.cursor) : undefined;
    const itens: FeedbackItem[] = [];
    // O filtro é aplicado depois do Limit; por isso paginamos até completar a página (máx. 5 leituras).
    for (let pagina = 0; pagina < 5 && itens.length < f.limite; pagina++) {
      const r = await this.doc.send(
        new QueryCommand({
          TableName: this.tabela,
          KeyConditionExpression: "PK = :pk AND begins_with(SK, :p)",
          FilterExpression: filtros.length ? filtros.join(" AND ") : undefined,
          ExpressionAttributeValues: valores,
          ScanIndexForward: false,
          Limit: f.limite,
          ExclusiveStartKey: chave,
        }),
      );
      itens.push(...((r.Items ?? []) as FeedbackItem[]));
      chave = r.LastEvaluatedKey;
      if (!chave) break;
    }
    const pagina = itens.slice(0, f.limite);
    const ultimo = pagina[pagina.length - 1];
    const temMais = itens.length > f.limite || Boolean(chave);
    return {
      itens: pagina,
      proximoCursor: temMais && ultimo ? codificarCursor({ PK: ultimo.PK, SK: ultimo.SK }) : null,
    };
  }

  /** Feedbacks classificados desde um instante, para o cálculo de métricas (máx. 5.000 itens). */
  async listarParaMetricas(empresaId: string, desdeMs: number): Promise<FeedbackItem[]> {
    const inicio = skFeedback(String(desdeMs).padStart(13, "0"), "");
    const itens: FeedbackItem[] = [];
    let chave: Record<string, unknown> | undefined;
    do {
      const r = await this.doc.send(
        new QueryCommand({
          TableName: this.tabela,
          KeyConditionExpression: "PK = :pk AND SK BETWEEN :ini AND :fim",
          ExpressionAttributeValues: { ":pk": pkEmpresa(empresaId), ":ini": inicio, ":fim": "FEEDBACK#9999999999999~" },
          ExclusiveStartKey: chave,
        }),
      );
      itens.push(...((r.Items ?? []) as FeedbackItem[]));
      chave = r.LastEvaluatedKey;
    } while (chave && itens.length < 5000);
    return itens;
  }
}

function codificarCursor(chave: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(chave)).toString("base64url");
}

function decodificarCursor(cursor: string): Record<string, unknown> | undefined {
  try {
    return JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}
