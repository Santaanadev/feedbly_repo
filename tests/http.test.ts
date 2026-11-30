import { describe, expect, it } from "vitest";
import { erro, ok } from "../src/lib/http";

describe("respostas HTTP", () => {
  it("inclui o cabeçalho de CORS em sucesso e em erro", () => {
    expect(ok(200, { a: 1 }).headers?.["Access-Control-Allow-Origin"]).toBe("*");
    expect(erro(400, "inválido").headers?.["Access-Control-Allow-Origin"]).toBe("*");
  });

  it("mantém o envelope padrão", () => {
    const corpo = JSON.parse(ok(202, { id: "x" }).body);
    expect(corpo).toEqual({ sucesso: true, dados: { id: "x" }, erro: null });
  });
});
