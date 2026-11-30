import { describe, expect, it, vi } from "vitest";
import {
  IaIndisponivelError,
  IaRespostaInvalidaError,
  INSTRUCAO_DO_SISTEMA,
  SentimentAnalyzer,
} from "../src/lib/sentiment";
import { respostaGemini } from "./helpers";

const criar = (fetchImpl: typeof fetch) =>
  new SentimentAnalyzer({ apiKeyProvider: async () => "chave-de-teste", modelo: "gemini-test", fetchImpl });

describe("SentimentAnalyzer", () => {
  it("envia a chave por cabeçalho, isola instrução e texto e devolve a classificação validada", async () => {
    const fetchMock = vi.fn(async () => respostaGemini('{"sentimento":"negativo","tema":"Entrega","urgencia":9}'));
    const r = await criar(fetchMock as unknown as typeof fetch).analisar("vou cancelar!");
    expect(r).toEqual({ sentimento: "negativo", tema: "entrega", urgencia: 9 });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("models/gemini-test:generateContent");
    expect(url).not.toContain("chave-de-teste"); // a chave nunca vai na URL
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("chave-de-teste");
    const corpo = JSON.parse(init.body as string);
    expect(corpo.systemInstruction.parts[0].text).toBe(INSTRUCAO_DO_SISTEMA);
    expect(corpo.contents[0].parts[0].text).toContain("<feedback_do_cliente>");
    expect(corpo.contents[0].parts[0].text).toContain("vou cancelar!");
    expect(corpo.generationConfig.responseMimeType).toBe("application/json");
  });

  it("trata HTTP 429 e 5xx como falha transitória (retry)", async () => {
    const f = vi.fn(async () => new Response("", { status: 429 }));
    await expect(criar(f as unknown as typeof fetch).analisar("x")).rejects.toBeInstanceOf(IaIndisponivelError);
  });

  it("trata erro de rede como falha transitória", async () => {
    const f = vi.fn(async () => {
      throw new Error("timeout");
    });
    await expect(criar(f as unknown as typeof fetch).analisar("x")).rejects.toBeInstanceOf(IaIndisponivelError);
  });

  it("rejeita JSON inválido, resposta vazia e valores fora do esquema", async () => {
    for (const texto of ["isso não é json", '{"sentimento":"negativo","tema":"x","urgencia":99}']) {
      const f = vi.fn(async () => respostaGemini(texto));
      await expect(criar(f as unknown as typeof fetch).analisar("x")).rejects.toBeInstanceOf(IaRespostaInvalidaError);
    }
    const vazio = vi.fn(async () => new Response(JSON.stringify({ candidates: [] }), { status: 200 }));
    await expect(criar(vazio as unknown as typeof fetch).analisar("x")).rejects.toBeInstanceOf(IaRespostaInvalidaError);
  });
});
