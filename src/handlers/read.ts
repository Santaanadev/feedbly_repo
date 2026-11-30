import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { empresaIdDoJwt } from "../lib/auth";
import { doc, env } from "../lib/aws";
import { erro, ok } from "../lib/http";
import { ID_FEEDBACK_REGEX } from "../lib/keys";
import { calcularMetricas } from "../lib/metrics";
import { FeedbackRepository } from "../lib/repository";
import type { Sentimento } from "../lib/types";

const SENTIMENTOS: Sentimento[] = ["positivo", "neutro", "negativo"];
const TRINTA_DIAS_MS = 30 * 24 * 3600 * 1000;

/**
 * Leituras do dashboard (autenticadas por Cognito):
 *   GET /api/v1/feedbacks, GET /api/v1/feedbacks/{id}, GET /api/v1/metrics.
 * O tenant vem do claim do JWT; a consulta só enxerga a partição EMPRESA#<id>.
 */
export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  try {
    const empresaId = empresaIdDoJwt(event);
    if (!empresaId) return erro(401, "Token sem empresa associada");
    const repo = new FeedbackRepository(doc, env("TABLE_NAME"));

    switch (event.resource) {
      case "/api/v1/feedbacks": {
        const q = event.queryStringParameters ?? {};
        if (q.sentimento && !SENTIMENTOS.includes(q.sentimento as Sentimento)) {
          return erro(400, "Filtro inválido", [{ campo: "sentimento", mensagem: "use positivo, neutro ou negativo" }]);
        }
        const limite = Math.min(Math.max(Number.parseInt(q.limite ?? "20", 10) || 20, 1), 100);
        const r = await repo.listarFeedbacks(empresaId, {
          sentimento: q.sentimento as Sentimento | undefined,
          tema: q.tema,
          limite,
          cursor: q.cursor,
        });
        return ok(200, { itens: r.itens.map(publico), proximoCursor: r.proximoCursor });
      }
      case "/api/v1/feedbacks/{id}": {
        const id = event.pathParameters?.id ?? "";
        if (!ID_FEEDBACK_REGEX.test(id)) return erro(400, "ID de feedback inválido");
        const item = await repo.getFeedback(empresaId, id);
        return item ? ok(200, publico(item)) : erro(404, "Feedback não encontrado");
      }
      case "/api/v1/metrics": {
        const agora = Date.now();
        const itens = await repo.listarParaMetricas(empresaId, agora - TRINTA_DIAS_MS);
        return ok(200, calcularMetricas(itens, agora));
      }
      default:
        return erro(404, "Rota não encontrada");
    }
  } catch (e) {
    console.error("Falha na leitura", e);
    return erro(500, "Erro interno ao consultar os dados");
  }
};

/** Remove atributos internos de chave antes de devolver ao cliente. */
function publico(item: import("../lib/types").FeedbackItem) {
  const copia: Record<string, unknown> = { ...item };
  delete copia.PK;
  delete copia.SK;
  delete copia.tipo;
  return copia;
}
