import { randomUUID } from "node:crypto";
import { PublishCommand } from "@aws-sdk/client-sns";
import type { SQSBatchResponse, SQSEvent } from "aws-lambda";
import { deveAlertar, montarItemAlerta, montarMensagemAlerta } from "../lib/alert";
import { doc, env, sns } from "../lib/aws";
import { FeedbackRepository } from "../lib/repository";
import { filaMensagemSchema } from "../lib/schemas";
import { lerSegredo } from "../lib/secrets";
import { SentimentAnalyzer } from "../lib/sentiment";
import type { AlertaMensagem, Classificacao } from "../lib/types";

export interface Dependencias {
  repo: Pick<
    FeedbackRepository,
    "getFeedback" | "atualizarClassificacao" | "getLimiarUrgencia" | "registrarAlerta"
  >;
  analisar: (texto: string) => Promise<Classificacao>;
  publicarAlerta: (m: AlertaMensagem) => Promise<void>;
  agora: () => number;
}

function dependenciasPadrao(): Dependencias {
  const analyzer = new SentimentAnalyzer({
    apiKeyProvider: () => lerSegredo(env("GEMINI_SECRET_ID")),
    modelo: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
  });
  return {
    repo: new FeedbackRepository(doc, env("TABLE_NAME")),
    analisar: (t) => analyzer.analisar(t),
    publicarAlerta: async (m) => {
      await sns.send(new PublishCommand({ TopicArn: env("TOPIC_ARN"), Message: JSON.stringify(m) }));
    },
    agora: () => Date.now(),
  };
}

/** Classifica um feedback (idempotente: só processa itens com status "novo"). */
export async function processar(corpo: unknown, deps: Dependencias): Promise<"processado" | "ignorado"> {
  const msg = filaMensagemSchema.parse(corpo);
  const feedback = await deps.repo.getFeedback(msg.empresaId, msg.feedbackId);
  if (!feedback) {
    console.warn("Feedback não encontrado; mensagem descartada", msg);
    return "ignorado";
  }
  if (feedback.status !== "novo") return "ignorado";

  const classificacao = await deps.analisar(feedback.conteudo);
  const gravou = await deps.repo.atualizarClassificacao(msg.empresaId, msg.feedbackId, classificacao);
  if (!gravou) return "ignorado"; // outra execução já processou

  const limiar = await deps.repo.getLimiarUrgencia(msg.empresaId);
  if (deveAlertar(classificacao.urgencia, limiar)) {
    const alerta = montarMensagemAlerta(feedback, classificacao);
    await deps.publicarAlerta(alerta);
    await deps.repo.registrarAlerta(montarItemAlerta(alerta, deps.agora(), randomUUID().slice(0, 8)));
  }
  return "processado";
}

/** Consumidor da fila SQS. Falhas parciais devolvem só as mensagens com erro (retry e depois DLQ). */
export const criarHandler =
  (deps: () => Dependencias = dependenciasPadrao) =>
  async (event: SQSEvent): Promise<SQSBatchResponse> => {
    const d = deps();
    const batchItemFailures: { itemIdentifier: string }[] = [];
    for (const registro of event.Records) {
      try {
        await processar(JSON.parse(registro.body), d);
      } catch (e) {
        console.error("Falha ao classificar", registro.messageId, (e as Error).message);
        batchItemFailures.push({ itemIdentifier: registro.messageId });
      }
    }
    return { batchItemFailures };
  };

export const handler = criarHandler();
