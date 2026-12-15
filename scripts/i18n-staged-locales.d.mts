export interface StagedLocaleResult {
  code: string;
  modules: string[];
  total: number;
  errors: string[];
}
export function getStagedLocales(localesDir?: string): string[];
export function validateStagedModule(
  code: string,
  moduleName: string,
  refData: Record<string, unknown>,
  stagedData: unknown,
): string[];
export function validateStagedLocale(code: string, localesDir?: string): StagedLocaleResult;
export function validateStagedLocales(localesDir?: string): StagedLocaleResult[];
