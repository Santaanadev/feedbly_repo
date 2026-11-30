import type { APIGatewayProxyEvent } from "aws-lambda";

export function eventoApi(parcial: Partial<APIGatewayProxyEvent> & { apiKeyId?: string; empresaId?: string }): APIGatewayProxyEvent {
  const { apiKeyId, empresaId, ...resto } = parcial;
  return {
    body: null,
    headers: {},
    multiValueHeaders: {},
    httpMethod: "GET",
    isBase64Encoded: false,
    path: "/",
    pathParameters: null,
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    resource: "/",
    requestContext: {
      identity: { apiKeyId: apiKeyId ?? null },
      authorizer: empresaId ? { claims: { "custom:empresaId": empresaId } } : undefined,
    } as unknown as APIGatewayProxyEvent["requestContext"],
    ...resto,
  } as APIGatewayProxyEvent;
}

export function respostaGemini(texto: string) {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: texto }] } }] }), { status: 200 });
}
