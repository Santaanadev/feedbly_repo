export type Sentimento = "positivo" | "neutro" | "negativo";
export type StatusFeedback = "novo" | "processado" | "alertaEnviado";

export interface Classificacao {
  sentimento: Sentimento;
  tema: string;
  /** Pontuação de 0 (irrelevante) a 10 (crítico). */
  urgencia: number;
}

export interface FeedbackItem {
  PK: string;
  SK: string;
  tipo: "feedback";
  id: string;
  empresaId: string;
  conteudo: string;
  nota?: number;
  clienteId?: string;
  email?: string;
  sentimento?: Sentimento;
  tema?: string;
  urgencia?: number;
  status: StatusFeedback;
  criadoEm: string;
}

export interface AlertaItem {
  PK: string;
  SK: string;
  tipo: "alerta";
  id: string;
  empresaId: string;
  feedbackId: string;
  urgencia: number;
  tema: string;
  criadoEm: string;
  status: "publicado";
}

/** Mensagem trafegada na fila SQS entre a ingestão e a classificação. */
export interface FilaMensagem {
  empresaId: string;
  feedbackId: string;
}

/** Mensagem publicada no tópico SNS de alertas. */
export interface AlertaMensagem {
  empresaId: string;
  feedbackId: string;
  urgencia: number;
  tema: string;
  sentimento: Sentimento;
  trecho: string;
}
