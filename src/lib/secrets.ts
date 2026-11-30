import { GetSecretValueCommand } from "@aws-sdk/client-secrets-manager";
import { secrets } from "./aws";

const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { valor: string; expiraEm: number }>();

/** Lê um segredo do Secrets Manager com cache em memória (reduz chamadas e custo). */
export async function lerSegredo(id: string, agora = Date.now()): Promise<string> {
  const emCache = cache.get(id);
  if (emCache && emCache.expiraEm > agora) return emCache.valor;
  const r = await secrets.send(new GetSecretValueCommand({ SecretId: id }));
  if (!r.SecretString) throw new Error(`Segredo vazio: ${id}`);
  cache.set(id, { valor: r.SecretString, expiraEm: agora + TTL_MS });
  return r.SecretString;
}

export function limparCacheDeSegredos(): void {
  cache.clear();
}
