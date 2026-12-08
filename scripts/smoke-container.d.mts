export interface ProbeResponse {
  status: number;
  headers: { get(name: string): string | null };
  body: string;
}
export interface Block {
  headers: Map<string, string>;
  expires: string | null;
}
export const NGINX_FLOORS: Readonly<Record<string, string>>;
export const SPA_PROBE_PATH: string;
export const MISSING_ASSET_PATH: string;
export function parseNginxVersion(output: string): string | null;
export function compareVersions(left: string, right: string): -1 | 0 | 1;
export function nginxFloorFailure(version: string | null): string | null;
export function parseNginxConf(text: string): { server: Block; locations: Map<string, Block> };
export function expectedFor(
  blocks: { server: Block; locations: Map<string, Block> },
  locationMatch: string | null,
): Block | null;
export function headerMatches(actual: string | null | undefined, expected: string): boolean;
export function firstScriptSrc(indexHtml: string): string | null;
export function firstScriptAsset(indexHtml: string): string | null;
export function describeHealth(health: string, healthJson: string): string;
export function evaluateResponses(
  conf: string,
  responses: {
    root: ProbeResponse;
    spa: ProbeResponse;
    sw: ProbeResponse;
    asset: ProbeResponse | null;
    missing: ProbeResponse;
  },
  assetPath: string | null,
): string[];
export function main(image?: string): Promise<number>;
