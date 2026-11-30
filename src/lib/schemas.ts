import { z } from "zod";

/** Payload enviado pelo widget (POST /api/v1/feedbacks). Campos extras são rejeitados. */
export const ingestSchema = z
  .object({
    conteudo: z.string().trim().min(1, "conteudo é obrigatório").max(2000, "conteudo excede 2000 caracteres"),
    nota: z.number().int().min(1).max(5).optional(),
    clienteId: z.string().trim().min(1).max(100).optional(),
    email: z.string().email().max(254).optional(),
    idempotencyKey: z.string().trim().min(8).max(100).optional(),
  })
  .strict();
export type IngestInput = z.infer<typeof ingestSchema>;

/** Resposta estruturada esperada da IA. */
export const classificacaoSchema = z.object({
  sentimento: z.enum(["positivo", "neutro", "negativo"]),
  tema: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .transform((t) => t.toLowerCase()),
  urgencia: z.number().int().min(0).max(10),
});

export const filaMensagemSchema = z.object({
  empresaId: z.string().min(1),
  feedbackId: z.string().min(1),
});

export const alertaMensagemSchema = z.object({
  empresaId: z.string().min(1),
  feedbackId: z.string().min(1),
  urgencia: z.number(),
  tema: z.string(),
  sentimento: z.enum(["positivo", "neutro", "negativo"]),
  trecho: z.string(),
});
