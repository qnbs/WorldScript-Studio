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
export interface ParsedConf {
  server: Block;
  locations: Map<string, Block>;
}
export function parseNginxConf(text: string): ParsedConf;
export function expectedFor(blocks: ParsedConf, locationMatch: string | null): Block | null;
export function headerMatches(actual: string | null | undefined, expected: string): boolean;
export function regexLocationFor(blocks: ParsedConf, path: string): string | null;
export function firstScriptSrc(indexHtml: string): string | null;
export function firstScriptAsset(indexHtml: string): string | null;
export function describeHealth(health: string, healthJson: string): string;
export interface DocumentResponses {
  root: ProbeResponse;
  spa: ProbeResponse;
  sw: ProbeResponse;
  missing: ProbeResponse;
}
/** A found asset path comes with its response; without one, the asset response is not read. */
export function evaluateResponses(
  conf: string,
  responses: DocumentResponses & { asset: ProbeResponse },
  assetPath: string,
): string[];
export function evaluateResponses(
  conf: string,
  responses: DocumentResponses & { asset: ProbeResponse | null },
  assetPath: null,
): string[];
export function probeFindings(
  base: string,
  conf: string,
): Promise<{ assetPath: string | null; failures: string[] }>;
export function main(image?: string): Promise<number>;
