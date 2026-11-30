import type { FeedbackItem, Sentimento } from "./types";

const SEMANA_MS = 7 * 24 * 3600 * 1000;

export interface Metricas {
  total: number;
  porSentimento: Record<Sentimento, number>;
  temasTop: { tema: string; total: number }[];
  urgenciaMedia: number | null;
  /** Últimas 4 semanas (semana 1 = mais antiga). Percentuais sobre os feedbacks classificados da semana. */
  tendenciaSemanal: { semana: number; positivo: number; neutro: number; negativo: number; total: number }[];
}

/** Agregação pura (sem I/O) para o dashboard: contagens, ranking de temas e tendência. */
export function calcularMetricas(itens: FeedbackItem[], agora: number): Metricas {
  const classificados = itens.filter((i) => i.sentimento && i.tema && typeof i.urgencia === "number");
  const porSentimento: Record<Sentimento, number> = { positivo: 0, neutro: 0, negativo: 0 };
  const temas = new Map<string, number>();
  let somaUrgencia = 0;

  for (const i of classificados) {
    porSentimento[i.sentimento as Sentimento]++;
    temas.set(i.tema as string, (temas.get(i.tema as string) ?? 0) + 1);
    somaUrgencia += i.urgencia as number;
  }

  const semanas = [1, 2, 3, 4].map((semana) => {
    const fim = agora - (4 - semana) * SEMANA_MS;
    const inicio = fim - SEMANA_MS;
    const daSemana = classificados.filter((i) => {
      const t = Date.parse(i.criadoEm);
      return t > inicio && t <= fim;
    });
    const total = daSemana.length;
    const pct = (s: Sentimento) =>
      total === 0 ? 0 : Math.round((daSemana.filter((i) => i.sentimento === s).length / total) * 1000) / 10;
    return { semana, positivo: pct("positivo"), neutro: pct("neutro"), negativo: pct("negativo"), total };
  });

  return {
    total: classificados.length,
    porSentimento,
    temasTop: [...temas.entries()]
      .map(([tema, total]) => ({ tema, total }))
      .sort((a, b) => b.total - a.total || a.tema.localeCompare(b.tema))
      .slice(0, 10),
    urgenciaMedia: classificados.length ? Math.round((somaUrgencia / classificados.length) * 10) / 10 : null,
    tendenciaSemanal: semanas,
  };
}
