import { describe, expect, it, vi } from "vitest";
import { criarHandler, processar, type Dependencias } from "../src/handlers/classify";
import type { FeedbackItem } from "../src/lib/types";

const feedback = (parcial: Partial<FeedbackItem> = {}): FeedbackItem => ({
  PK: "EMPRESA#e1",
  SK: "FEEDBACK#1#aaaa1111",
  tipo: "feedback",
  id: "0000000000001-aaaa1111",
  empresaId: "e1",
  conteudo: "Se não resolver, vou cancelar.",
  status: "novo",
  criadoEm: "2026-09-17T12:00:00.000Z",
  ...parcial,
});

function deps(over: Partial<Dependencias> = {}, urgencia = 9): Dependencias {
  return {
    repo: {
      getFeedback: vi.fn(async () => feedback()),
      atualizarClassificacao: vi.fn(async () => true),
      getLimiarUrgencia: vi.fn(async () => 8),
      registrarAlerta: vi.fn(async () => undefined),
    },
    analisar: vi.fn(async () => ({ sentimento: "negativo" as const, tema: "entrega", urgencia })),
    publicarAlerta: vi.fn(async () => undefined),
    agora: () => 1_790_000_000_000,
    ...over,
  };
}
const msg = { empresaId: "e1", feedbackId: "0000000000001-aaaa1111" };

describe("processar (classificação)", () => {
  it("classifica, grava e publica alerta quando a urgência passa do limiar", async () => {
    const d = deps();
    expect(await processar(msg, d)).toBe("processado");
    expect(d.repo.atualizarClassificacao).toHaveBeenCalledWith("e1", msg.feedbackId, {
      sentimento: "negativo",
      tema: "entrega",
      urgencia: 9,
    });
    expect(d.publicarAlerta).toHaveBeenCalledTimes(1);
    expect(d.repo.registrarAlerta).toHaveBeenCalledTimes(1);
  });

  it("não alerta quando a urgência fica abaixo do limiar", async () => {
    const d = deps({}, 3);
    expect(await processar(msg, d)).toBe("processado");
    expect(d.publicarAlerta).not.toHaveBeenCalled();
  });

  it("é idempotente: ignora feedback já processado, sem chamar a IA", async () => {
    const d = deps();
    d.repo.getFeedback = vi.fn(async () => feedback({ status: "processado" }));
    expect(await processar(msg, d)).toBe("ignorado");
    expect(d.analisar).not.toHaveBeenCalled();
  });

  it("ignora quando outra execução já gravou o resultado (condição falhou)", async () => {
    const d = deps();
    d.repo.atualizarClassificacao = vi.fn(async () => false);
    expect(await processar(msg, d)).toBe("ignorado");
    expect(d.publicarAlerta).not.toHaveBeenCalled();
  });

  it("descarta mensagem de feedback inexistente e rejeita mensagem malformada", async () => {
    const d = deps();
    d.repo.getFeedback = vi.fn(async () => null);
    expect(await processar(msg, d)).toBe("ignorado");
    await expect(processar({ lixo: true }, d)).rejects.toThrow();
  });
});

describe("handler SQS", () => {
  const evento = (...ids: string[]) =>
    ({ Records: ids.map((messageId) => ({ messageId, body: JSON.stringify(msg) })) }) as never;

  it("devolve apenas as mensagens que falharam (retry e depois DLQ)", async () => {
    const d = deps();
    d.analisar = vi
      .fn()
      .mockResolvedValueOnce({ sentimento: "positivo", tema: "entrega", urgencia: 1 })
      .mockRejectedValueOnce(new Error("Gemini HTTP 429"));
    const r = await criarHandler(() => d)(evento("m1", "m2"));
    expect(r.batchItemFailures).toEqual([{ itemIdentifier: "m2" }]);
  });
});
