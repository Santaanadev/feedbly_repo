/**
 * Mede a qualidade da classificação da IA contra um conjunto rotulado manualmente.
 * Use sempre que o prompt (src/lib/sentiment.ts) for alterado:  GEMINI_API_KEY=... npm run eval:ia
 */
import { readFileSync } from "node:fs";
import { SentimentAnalyzer } from "../src/lib/sentiment";

interface Caso {
  texto: string;
  sentimento: string;
  temaEsperado: string[];
  urgenciaMinima: number;
}

const chave = process.env.GEMINI_API_KEY;
if (!chave) {
  console.error("Defina GEMINI_API_KEY para executar a avaliação.");
  process.exit(2);
}

const casos = JSON.parse(readFileSync("tests/ia/dataset.json", "utf8")) as Caso[];
const analyzer = new SentimentAnalyzer({
  apiKeyProvider: async () => chave,
  modelo: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
});

async function main() {
let acertosSentimento = 0;
let acertosTema = 0;
let acertosUrgencia = 0;
for (const c of casos) {
  const r = await analyzer.analisar(c.texto);
  const okS = r.sentimento === c.sentimento;
  const okT = c.temaEsperado.includes(r.tema);
  const okU = c.urgenciaMinima === 0 ? r.urgencia <= 3 : r.urgencia >= c.urgenciaMinima;
  acertosSentimento += okS ? 1 : 0;
  acertosTema += okT ? 1 : 0;
  acertosUrgencia += okU ? 1 : 0;
  console.log(`${okS && okT && okU ? "OK " : "XX "} ${JSON.stringify(r)} <- "${c.texto.slice(0, 60)}"`);
  await new Promise((resolve) => setTimeout(resolve, 4500)); // respeita a cota gratuita por minuto
}

const n = casos.length;
const pct = (x: number) => ((x / n) * 100).toFixed(0);
console.log(`\nSentimento ${pct(acertosSentimento)}% | Tema ${pct(acertosTema)}% | Urgência ${pct(acertosUrgencia)}%`);
if (acertosSentimento / n < 0.8) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
