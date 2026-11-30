import type { SNSEvent } from "aws-lambda";
import { textoSlack } from "../lib/alert";
import { env } from "../lib/aws";
import { alertaMensagemSchema } from "../lib/schemas";
import { lerSegredo } from "../lib/secrets";

/** Consome o tópico SNS de alertas e envia a mensagem ao webhook do Slack. */
export const handler = async (event: SNSEvent): Promise<void> => {
  const webhook = (await lerSegredo(env("SLACK_SECRET_ID"))).trim();
  for (const registro of event.Records) {
    const alerta = alertaMensagemSchema.parse(JSON.parse(registro.Sns.Message));
    const resposta = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: textoSlack(alerta) }),
      signal: AbortSignal.timeout(8000),
    });
    // Erro faz o Lambda assíncrono (SNS) tentar de novo.
    if (!resposta.ok) throw new Error(`Slack respondeu HTTP ${resposta.status}`);
  }
};
