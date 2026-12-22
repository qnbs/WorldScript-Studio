// QNBS-v3 (#1474, #1475): one place that turns a failed speech start into a translated toast, for the text field microphones and the voice service.
import { appStoreRef } from '../../app/storeRef';
import { statusActions } from '../../features/status/statusSlice';
import { getStaticTranslation } from '../i18n/staticTranslate';

export type DictationProblem =
  | 'denied'
  | 'noMicrophone'
  | 'noSpeech'
  | 'network'
  | 'language'
  | 'recording'
  | 'unavailable'
  | 'localOnly'
  | 'failed';

/** Web Speech error codes and DOMException names that say what went wrong. */
const PROBLEM_BY_CODE = new Map<string, DictationProblem>([
  ['not-allowed', 'denied'],
  ['permission-denied', 'denied'],
  ['service-not-allowed', 'denied'],
  ['NotAllowedError', 'denied'],
  ['SecurityError', 'denied'],
  ['audio-capture', 'noMicrophone'],
  ['NotFoundError', 'noMicrophone'],
  ['no-speech', 'noSpeech'],
  ['network', 'network'],
  ['language-not-supported', 'language'],
  ['NotSupportedError', 'recording'],
]);

/** The problem behind a Web Speech error code or DOMException name. */
export function problemFromCode(code: string): DictationProblem {
  return PROBLEM_BY_CODE.get(code) ?? 'failed';
}

/** The problem behind a thrown error; an engine that wraps the original error passes it on as `cause`. */
export function problemFromError(error: unknown): DictationProblem {
  if (typeof error === 'string') return problemFromCode(error);
  if (typeof error !== 'object' || error === null) return 'failed';
  // Read by shape: a DOMException is not an `Error` instance in every environment.
  const { name, cause } = error as { name?: unknown; cause?: unknown };
  const own = problemFromCode(String(name));
  return own === 'failed' ? problemFromError(cause) : own;
}

/** Shows the translated reason once; a repeated problem adds nothing while its toast is still visible. */
export async function reportDictationProblem(problem: DictationProblem): Promise<void> {
  const title = await getStaticTranslation(`common.dictation.error.${problem}`);
  const store = appStoreRef.current;
  const id = `dictation-${problem}`;
  if (!store || store.getState().status?.notifications.some((n) => n.id === id)) return;
  const type = problem === 'localOnly' || problem === 'noSpeech' ? 'info' : 'error';
  store.dispatch(statusActions.addNotification({ id, type, title }));
}
