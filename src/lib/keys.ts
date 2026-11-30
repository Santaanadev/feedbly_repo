/** Montagem das chaves da tabela única (single-table design). */
export const pkEmpresa = (empresaId: string) => `EMPRESA#${empresaId}`;
export const pkApiKey = (apiKeyId: string) => `APIKEY#${apiKeyId}`;
export const skMetadata = "METADATA";
export const skFeedback = (epoch: string, curto: string) => `FEEDBACK#${epoch}#${curto}`;
export const skAlerta = (epoch: string, curto: string) => `ALERTA#${epoch}#${curto}`;
export const skIdempotencia = (chave: string) => `IDEMP#${chave}`;

/** ID público do feedback: "<epoch-ms com 13 dígitos>-<8 hex>". Ordenável por data. */
export const ID_FEEDBACK_REGEX = /^\d{13}-[a-f0-9]{8}$/;

export function gerarIdFeedback(agora: number, aleatorio: string): { id: string; epoch: string; curto: string } {
  const epoch = String(agora).padStart(13, "0");
  const curto = aleatorio.replace(/-/g, "").slice(0, 8).toLowerCase();
  return { id: `${epoch}-${curto}`, epoch, curto };
}

export function partesDoId(id: string): { epoch: string; curto: string } | null {
  if (!ID_FEEDBACK_REGEX.test(id)) return null;
  const [epoch, curto] = id.split("-") as [string, string];
  return { epoch, curto };
}
