import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { mockClient } from "aws-sdk-client-mock";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handler } from "../src/handlers/notify";
import { limparCacheDeSegredos } from "../src/lib/secrets";

const sm = mockClient(SecretsManagerClient);
const alerta = { empresaId: "e1", feedbackId: "1", urgencia: 9, tema: "entrega", sentimento: "negativo", trecho: "vou cancelar" };
const evento = { Records: [{ Sns: { Message: JSON.stringify(alerta) } }] } as never;

beforeEach(() => {
  sm.reset();
  limparCacheDeSegredos();
  sm.on(GetSecretValueCommand).resolves({ SecretString: "https://hooks.slack.test/abc\n" });
});
afterEach(() => vi.unstubAllGlobals());

describe("notificação Slack", () => {
  it("envia o alerta ao webhook lido do Secrets Manager", async () => {
    const f = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", f);
    await handler(evento);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://hooks.slack.test/abc");
    expect(JSON.parse(init.body as string).text).toContain("urgência 9/10");
  });

  it("lança erro quando o Slack falha (SNS tenta de novo) e rejeita mensagem malformada", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    await expect(handler(evento)).rejects.toThrow("Slack respondeu HTTP 500");
    await expect(handler({ Records: [{ Sns: { Message: "{}" } }] } as never)).rejects.toThrow();
  });

  it("usa cache do segredo entre chamadas", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok", { status: 200 })));
    await handler(evento);
    await handler(evento);
    expect(sm.commandCalls(GetSecretValueCommand)).toHaveLength(1);
  });
});
