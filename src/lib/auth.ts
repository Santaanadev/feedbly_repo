import type { APIGatewayProxyEvent } from "aws-lambda";

/**
 * O empresaId do dashboard vem SEMPRE do claim do JWT validado pelo authorizer
 * do API Gateway (Cognito) - nunca de query string, path ou corpo.
 */
export function empresaIdDoJwt(event: APIGatewayProxyEvent): string | null {
  const claims = event.requestContext?.authorizer?.claims as Record<string, string> | undefined;
  const valor = claims?.["custom:empresaId"];
  return valor && valor.length > 0 ? valor : null;
}

/** ID da API Key (usage plan) que autenticou a chamada de ingestão. */
export function apiKeyIdDaRequisicao(event: APIGatewayProxyEvent): string | null {
  const id = event.requestContext?.identity?.apiKeyId;
  return id && id.length > 0 ? id : null;
}
