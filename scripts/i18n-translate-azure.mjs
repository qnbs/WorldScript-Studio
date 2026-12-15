#!/usr/bin/env node
/**
 * Azure AI Translator (Text Translation v3) adapter for the bulk locale translator.
 *
 * Credentials come only from the environment (AZURE_TRANSLATOR_KEY, AZURE_TRANSLATOR_REGION,
 * optional AZURE_TRANSLATOR_ENDPOINT); the key is sent as a request header and never appears in
 * errors or logs. Only public English UI strings from locales/en are sent.
 *
 * Text is sent as HTML: the source is escaped and each `{{placeholder}}` is wrapped in
 * `<span translate="no">`, which Azure leaves untranslated; the wrapper is removed afterwards and
 * the core validator rejects any result whose placeholders or markup did not survive.
 */
import { TranslationError } from './i18n-translate-core.mjs';

export const DEFAULT_ENDPOINT = 'https://api.cognitive.microsofttranslator.com';

// QNBS-v3: Azure needs script/region subtags where our locale code is bare (zh = Simplified, pt = Portugal).
const AZURE_LANGUAGE = { zh: 'zh-Hans', pt: 'pt-pt' };

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const UNESCAPES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

/** Escapes HTML and marks every `{{token}}` as not translatable. */
export function protectText(text) {
  return text
    .replace(/[&<>]/g, (c) => ESCAPES[c])
    .replace(/\{\{(\p{L}[\p{L}\p{N}]*)\}\}/gu, '<span translate="no">{{$1}}</span>');
}

/** Removes the placeholder wrappers and unescapes HTML entities. */
export function restoreText(html) {
  return html
    .replace(/<span translate="no">\s*(\{\{\p{L}[\p{L}\p{N}]*\}\})\s*<\/span>/gu, '$1')
    .replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => UNESCAPES[e]);
}

/** `Retry-After` as milliseconds; Azure may send delta-seconds or an HTTP date. */
export function retryAfterMs(response, now = Date.now()) {
  const value = response.headers.get('retry-after');
  if (!value) return undefined;
  // QNBS-v3: delta-seconds first; a digit run too long for a Number becomes Infinity (over the cap, so the run stops).
  if (/^\d+$/.test(value.trim())) {
    const seconds = Number(value.trim());
    return seconds > 0 ? seconds * 1000 : undefined;
  }
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

/** Only the status and a numeric Azure code are reported; provider message text never reaches logs. */
async function readError(response) {
  let code = '';
  try {
    const raw = String((await response.json())?.error?.code ?? '');
    if (/^\d{6}$/.test(raw)) code = raw;
  } catch {
    // A body that is not JSON carries no usable code.
  }
  return {
    code,
    message: code ? `HTTP ${response.status} (code ${code})` : `HTTP ${response.status}`,
  };
}

// QNBS-v3: Azure documents 403001 as free-tier quota exhausted; any other 403 is an authorization problem.
const QUOTA_CODE = '403001';

function retryableError(kind, response, message) {
  const ms = retryAfterMs(response);
  return new TranslationError(kind, message, ms === undefined ? {} : { retryAfterMs: ms });
}

const isRedirect = (status) => status >= 300 && status < 400;

const STATUS_KINDS = {
  401: () => 'auth',
  403: (code) => (code === QUOTA_CODE ? 'quota' : 'auth'),
};

// QNBS-v3: 408 (408001/408002: service initialising, request timeout) and 5xx are retried, honouring Retry-After.
const isTransientStatus = (status) => status === 408 || status >= 500;

/** Maps an Azure HTTP error to a TranslationError kind. */
export async function errorFromResponse(response) {
  const { status } = response;
  // QNBS-v3: a redirect means a misconfigured endpoint; it is never followed (the key) and stops the run.
  if (isRedirect(status))
    return new TranslationError('endpoint', `HTTP ${status}: redirect refused`);
  const { code, message } = await readError(response);
  if (status === 429) return retryableError('rate-limit', response, message);
  const kindOf = STATUS_KINDS[status];
  if (kindOf) return new TranslationError(kindOf(code), message);
  return isTransientStatus(status)
    ? retryableError('transient', response, message)
    : new TranslationError('request', message);
}

// QNBS-v3: one deadline covers the request and its body, so a silent provider cannot hold the run lock.
const REQUEST_TIMEOUT_MS = 30_000;

/** The key is only ever sent over HTTPS. */
export function httpsEndpoint(endpoint) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error('AZURE_TRANSLATOR_ENDPOINT is not a valid URL');
  }
  if (url.protocol !== 'https:') throw new Error('AZURE_TRANSLATOR_ENDPOINT must use https');
  return endpoint.replace(/\/$/, '');
}

const errorName = (error) => (error instanceof Error ? error.name : 'Error');

/** A key with whitespace or control characters would end up quoted in a fetch header error. */
function requireKey(key) {
  if (!key) throw new Error('AZURE_TRANSLATOR_KEY is not set');
  if (/[\s\p{Cc}]/u.test(key)) {
    throw new Error('AZURE_TRANSLATOR_KEY contains whitespace or control characters');
  }
}

async function send(fetchImpl, url, init) {
  try {
    return await fetchImpl(url, init);
  } catch (error) {
    // QNBS-v3: fetch errors can quote header values (the key), so only the error name is reported.
    throw new TranslationError('transient', `network error (${errorName(error)})`);
  }
}

/** A body that stops arriving is transient; a body that arrives but is not JSON is malformed. */
async function readJsonBody(response) {
  let text;
  try {
    text = await response.text();
  } catch (error) {
    throw new TranslationError('transient', `response body interrupted (${errorName(error)})`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new TranslationError('malformed', 'response is not JSON');
  }
}

function parseTranslations(body, count) {
  if (!Array.isArray(body) || body.length !== count) {
    throw new TranslationError('malformed', 'response is not one result per input text');
  }
  return body.map((item) => {
    const translations = item?.translations;
    const text = Array.isArray(translations) ? translations[0]?.text : undefined;
    if (typeof text !== 'string') throw new TranslationError('malformed', 'result without text');
    return restoreText(text);
  });
}

/** Creates the adapter. `fetchImpl` is injectable for tests. */
export function createAzureTranslator({
  key,
  region,
  endpoint = DEFAULT_ENDPOINT,
  fetchImpl = fetch,
  timeoutMs = REQUEST_TIMEOUT_MS,
}) {
  requireKey(key);
  if (!region) throw new Error('AZURE_TRANSLATOR_REGION is not set');
  const base = httpsEndpoint(endpoint);
  return {
    name: 'azure',
    async translateBatch(texts, targetLang) {
      const to = AZURE_LANGUAGE[targetLang] ?? targetLang;
      const url = `${base}/translate?api-version=3.0&from=en&to=${encodeURIComponent(to)}&textType=html`;
      const response = await send(fetchImpl, url, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': key,
          'Ocp-Apim-Subscription-Region': region,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify(texts.map((text) => ({ Text: protectText(text) }))),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'manual',
      });
      if (!response.ok) throw await errorFromResponse(response);
      return parseTranslations(await readJsonBody(response), texts.length);
    },
  };
}

/** Builds the adapter from environment variables (never from command-line arguments). */
export function azureTranslatorFromEnv(env = process.env, fetchImpl = fetch) {
  return createAzureTranslator({
    key: env.AZURE_TRANSLATOR_KEY,
    region: env.AZURE_TRANSLATOR_REGION,
    endpoint: env.AZURE_TRANSLATOR_ENDPOINT || DEFAULT_ENDPOINT,
    fetchImpl,
  });
}
