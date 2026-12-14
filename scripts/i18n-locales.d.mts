export const LOCALES_DIR: string;
export const REF_LANG: string;
export const HAND_TRANSLATED: Set<string>;
export function getLocales(localesDir?: string): string[];
export function getStagedLocales(localesDir?: string): string[];
export function getModules(localesDir?: string): string[];
export function getMtLocales(): string[];
