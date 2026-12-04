// Cuanto cuesta cada llamada a la API de Claude. Precios en dolares por
// millon de tokens (tabla de Anthropic al 2026-10-06; si cambian, se
// actualizan aca y listo: el costo guardado de cada llamada ya quedo fijo).
export type ModeloAgente = "claude-sonnet-5-5" | "claude-haiku-5-5" | "claude-opus-5-5";

type Precios = { entrada: number; salida: number; escrituraCache: number; lecturaCache: number };

const PRECIOS: Record<ModeloAgente, Precios> = {
  // Sonnet 5.5: $2 / $10; cache 5 min: escribir $2,50, leer $0,20.
  "claude-sonnet-5-5": { entrada: 2, salida: 10, escrituraCache: 2.5, lecturaCache: 0.2 },
  // Haiku 5.5: $0,10 / $0,50 (prompts de hasta 100K tokens); cache ~1,25x / 0,1x.
  "claude-haiku-5-5": { entrada: 0.1, salida: 0.5, escrituraCache: 0.125, lecturaCache: 0.01 },
  // Opus 5.5: $4 / $20; cache leer $0,20.
  "claude-opus-5-5": { entrada: 4, salida: 20, escrituraCache: 5, lecturaCache: 0.2 },
};

export type UsoTokens = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

export function costoUsd(modelo: ModeloAgente, uso: UsoTokens): number {
  const p = PRECIOS[modelo];
  const mtok = 1_000_000;
  return (
    ((uso.input_tokens ?? 0) * p.entrada +
      (uso.output_tokens ?? 0) * p.salida +
      (uso.cache_creation_input_tokens ?? 0) * p.escrituraCache +
      (uso.cache_read_input_tokens ?? 0) * p.lecturaCache) /
    mtok
  );
}
