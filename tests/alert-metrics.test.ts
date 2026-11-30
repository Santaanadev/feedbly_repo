import { describe, expect, it } from "vitest";
import { deveAlertar, montarItemAlerta, montarMensagemAlerta, textoSlack } from "../src/lib/alert";
import { calcularMetricas } from "../src/lib/metrics";
import { gerarIdFeedback, partesDoId } from "../src/lib/keys";
import type { FeedbackItem } from "../src/lib/types";

const DIA = 24 * 3600 * 1000;
const AGORA = Date.parse("2026-09-17T12:00:00Z");

function fb(parcial: Partial<FeedbackItem>): FeedbackItem {
  return {
    PK: "EMPRESA#e1",
    SK: "FEEDBACK#x",
    tipo: "feedback",
    id: "1",
    empresaId: "e1",
    conteudo: "texto",
    status: "processado",
    criadoEm: new Date(AGORA - DIA).toISOString(),
    sentimento: "positivo",
    tema: "entrega",
    urgencia: 2,
    ...parcial,
  };
}

describe("alertas", () => {
  it("alerta quando a urgência atinge o limiar", () => {
    expect(deveAlertar(8, 8)).toBe(true);
    expect(deveAlertar(9, 8)).toBe(true);
    expect(deveAlertar(7, 8)).toBe(false);
  });
  it("monta mensagem com trecho truncado, item de alerta e texto do Slack", () => {
    const longo = fb({ id: "1795000000000-abcd1234", conteudo: "a".repeat(300) });
    const m = montarMensagemAlerta(longo, { sentimento: "negativo", tema: "entrega", urgencia: 9 });
    expect(m.trecho.length).toBe(140);
    const item = montarItemAlerta(m, AGORA, "ab12cd34");
    expect(item.PK).toBe("EMPRESA#e1");
    expect(item.SK).toBe(`ALERTA#${AGORA}#ab12cd34`);
    expect(textoSlack(m)).toContain("urgência 9/10");
  });
});

describe("chaves", () => {
  it("gera e interpreta o ID público", () => {
    const { id, epoch, curto } = gerarIdFeedback(AGORA, "1a2b3c4d-0000-0000-0000-000000000000");
    expect(id).toBe(`${epoch}-${curto}`);
    expect(partesDoId(id)).toEqual({ epoch, curto });
    expect(partesDoId("invalido")).toBeNull();
  });
});

describe("calcularMetricas", () => {
  it("conta sentimentos, ranqueia temas e ignora feedbacks ainda não classificados", () => {
    const itens = [
      fb({ tema: "entrega", sentimento: "negativo", urgencia: 9 }),
      fb({ tema: "entrega", sentimento: "negativo", urgencia: 7 }),
      fb({ tema: "preço", sentimento: "neutro", urgencia: 4 }),
      fb({ tema: undefined, sentimento: undefined, urgencia: undefined, status: "novo" }),
    ];
    const m = calcularMetricas(itens, AGORA);
    expect(m.total).toBe(3);
    expect(m.porSentimento).toEqual({ positivo: 0, neutro: 1, negativo: 2 });
    expect(m.temasTop[0]).toEqual({ tema: "entrega", total: 2 });
    expect(m.urgenciaMedia).toBe(6.7);
  });
  it("calcula a tendência semanal em percentual", () => {
    const itens = [
      fb({ sentimento: "negativo", criadoEm: new Date(AGORA - 2 * DIA).toISOString() }),
      fb({ sentimento: "positivo", criadoEm: new Date(AGORA - 3 * DIA).toISOString() }),
      fb({ sentimento: "positivo", criadoEm: new Date(AGORA - 10 * DIA).toISOString() }),
    ];
    const m = calcularMetricas(itens, AGORA);
    const ultima = m.tendenciaSemanal[3]!;
    expect(ultima).toMatchObject({ semana: 4, positivo: 50, negativo: 50, total: 2 });
    expect(m.tendenciaSemanal[2]).toMatchObject({ positivo: 100, total: 1 });
    expect(m.tendenciaSemanal[0]!.total).toBe(0);
  });
  it("retorna zeros sem dados", () => {
    const m = calcularMetricas([], AGORA);
    expect(m.total).toBe(0);
    expect(m.urgenciaMedia).toBeNull();
  });
});
