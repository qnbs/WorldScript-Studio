import type { TranslationError, Translator } from './i18n-translate-core.mjs';
export const DEFAULT_ENDPOINT: string;
export function protectText(text: string): string;
export function restoreText(html: string): string;
export function retryAfterMs(response: Response, now?: number): number | undefined;
export function httpsEndpoint(endpoint: string): string;
export function errorFromResponse(response: Response): Promise<TranslationError>;
export function createAzureTranslator(options: {
  key: string | undefined;
  region: string | undefined;
  endpoint?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Translator & { name: 'azure' };
export function azureTranslatorFromEnv(
  env?: Record<string, string | undefined>,
  fetchImpl?: typeof fetch,
): Translator & { name: 'azure' };
