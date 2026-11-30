import { randomUUID } from "node:crypto";
import { SendMessageCommand } from "@aws-sdk/client-sqs";
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { apiKeyIdDaRequisicao } from "../lib/auth";
import { doc, env, sqs } from "../lib/aws";
import { erro, ok } from "../lib/http";
import { gerarIdFeedback, pkEmpresa, skFeedback } from "../lib/keys";
import { FeedbackRepository } from "../lib/repository";
import { ingestSchema } from "../lib/schemas";
import type { FeedbackItem, FilaMensagem } from "../lib/types";

const repo = () => new FeedbackRepository(doc, env("TABLE_NAME"));

/**
 * POST /api/v1/feedbacks (autenticado por API Key).
 * Grava o feedback bruto (status "novo"), publica na fila SQS e responde 202 sem esperar a IA.
 */
export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  try {
    const apiKeyId = apiKeyIdDaRequisicao(event);
    if (!apiKeyId) return erro(401, "API Key ausente ou inválida");

    const r = repo();
    const empresaId = await r.getEmpresaIdPorApiKey(apiKeyId);
    if (!empresaId) return erro(403, "API Key não está vinculada a nenhuma empresa");

    let corpo: unknown;
    try {
      corpo = JSON.parse(event.body ?? "");
    } catch {
      return erro(400, "O corpo da requisição não é um JSON válido");
    }
    const validado = ingestSchema.safeParse(corpo);
    if (!validado.success) {
      return erro(
        400,
        "Payload inválido",
        validado.error.issues.map((i) => ({ campo: i.path.join("."), mensagem: i.message })),
      );
    }
    const dados = validado.data;

    const agora = Date.now();
    const { id, epoch, curto } = gerarIdFeedback(agora, randomUUID());
    const item: FeedbackItem = {
      PK: pkEmpresa(empresaId),
      SK: skFeedback(epoch, curto),
      tipo: "feedback",
      id,
      empresaId,
      conteudo: dados.conteudo,
      nota: dados.nota,
      clienteId: dados.clienteId,
      email: dados.email,
      status: "novo",
      criadoEm: new Date(agora).toISOString(),
    };

    const { criado, feedback } = await r.salvarFeedback(item, dados.idempotencyKey);

    // Reenvio de um feedback que nunca chegou a ser classificado: publica de novo (a classificação é idempotente).
    if (criado || feedback.status === "novo") {
      const mensagem: FilaMensagem = { empresaId, feedbackId: feedback.id };
      await sqs.send(new SendMessageCommand({ QueueUrl: env("QUEUE_URL"), MessageBody: JSON.stringify(mensagem) }));
    }

    return ok(202, { id: feedback.id, status: feedback.status, duplicado: !criado });
  } catch (e) {
    console.error("Falha na ingestão", e);
    return erro(500, "Erro interno ao registrar o feedback");
  }
};
