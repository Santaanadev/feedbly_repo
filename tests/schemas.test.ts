import { describe, expect, it } from "vitest";
import { classificacaoSchema, ingestSchema } from "../src/lib/schemas";

describe("ingestSchema", () => {
  it("aceita um feedback válido e remove espaços", () => {
    const r = ingestSchema.parse({ conteudo: "  Ótimo atendimento  ", nota: 5 });
    expect(r.conteudo).toBe("Ótimo atendimento");
  });
  it("rejeita conteúdo vazio, acima de 2000 caracteres e campos extras", () => {
    expect(ingestSchema.safeParse({ conteudo: "   " }).success).toBe(false);
    expect(ingestSchema.safeParse({ conteudo: "a".repeat(2001) }).success).toBe(false);
    expect(ingestSchema.safeParse({ conteudo: "ok", empresaId: "outra" }).success).toBe(false);
  });
  it("rejeita nota fora de 1-5 e e-mail inválido", () => {
    expect(ingestSchema.safeParse({ conteudo: "ok", nota: 6 }).success).toBe(false);
    expect(ingestSchema.safeParse({ conteudo: "ok", email: "x" }).success).toBe(false);
  });
});

describe("classificacaoSchema", () => {
  it("normaliza o tema para minúsculas", () => {
    expect(classificacaoSchema.parse({ sentimento: "negativo", tema: "Entrega", urgencia: 9 }).tema).toBe("entrega");
  });
  it("rejeita urgência fora de 0-10 e sentimento desconhecido", () => {
    expect(classificacaoSchema.safeParse({ sentimento: "negativo", tema: "x", urgencia: 11 }).success).toBe(false);
    expect(classificacaoSchema.safeParse({ sentimento: "raiva", tema: "x", urgencia: 5 }).success).toBe(false);
    expect(classificacaoSchema.safeParse({ sentimento: "neutro", tema: "x", urgencia: 4.5 }).success).toBe(false);
  });
});
