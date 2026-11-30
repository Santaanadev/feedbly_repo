import type { AlertaItem, AlertaMensagem, Classificacao, FeedbackItem } from "./types";
import { pkEmpresa, skAlerta } from "./keys";

/** Regra de alerta: urgência igual ou acima do limiar configurado pela empresa. */
export function deveAlertar(urgencia: number, limiar: number): boolean {
  return urgencia >= limiar;
}

export function montarMensagemAlerta(f: FeedbackItem, c: Classificacao): AlertaMensagem {
  return {
    empresaId: f.empresaId,
    feedbackId: f.id,
    urgencia: c.urgencia,
    tema: c.tema,
    sentimento: c.sentimento,
    trecho: f.conteudo.length > 140 ? `${f.conteudo.slice(0, 137)}...` : f.conteudo,
  };
}

export function montarItemAlerta(m: AlertaMensagem, agora: number, curto: string): AlertaItem {
  const epoch = String(agora).padStart(13, "0");
  return {
    PK: pkEmpresa(m.empresaId),
    SK: skAlerta(epoch, curto),
    tipo: "alerta",
    id: `${epoch}-${curto}`,
    empresaId: m.empresaId,
    feedbackId: m.feedbackId,
    urgencia: m.urgencia,
    tema: m.tema,
    criadoEm: new Date(agora).toISOString(),
    status: "publicado",
  };
}

export function textoSlack(m: AlertaMensagem): string {
  return [
    `:rotating_light: *Feedback crítico* (urgência ${m.urgencia}/10)`,
    `Tema: ${m.tema} | Sentimento: ${m.sentimento}`,
    `"${m.trecho}"`,
    `ID: ${m.feedbackId}`,
  ].join("\n");
}
