import type { APIGatewayProxyResult } from "aws-lambda";

// CORS: o widget roda no site do cliente (outra origem). A autenticação usa cabeçalhos, não cookies.
const headers = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" };

export interface DetalheErro {
  campo?: string;
  mensagem: string;
}

/** Envelope padrão: { sucesso, dados, erro }. */
export function ok(statusCode: number, dados: unknown): APIGatewayProxyResult {
  return { statusCode, headers, body: JSON.stringify({ sucesso: true, dados, erro: null }) };
}

export function erro(statusCode: number, mensagem: string, detalhes?: DetalheErro[]): APIGatewayProxyResult {
  return {
    statusCode,
    headers,
    body: JSON.stringify({ sucesso: false, dados: null, erro: { mensagem, detalhes: detalhes ?? [] } }),
  };
}
