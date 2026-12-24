import { type FC, useEffect, useRef, useSyncExternalStore } from 'react';
import { getUpdateReloadStatus, subscribeUpdateReload } from '../../app/updateReload';
import { OtherTabNotice } from './OtherTabNotice';
import { PWAUpdateToast } from './PWAComponents';
import { RecoveryNotice } from './RecoveryNotice';
import { UnstoredEditsNotice } from './UnstoredEditsNotice';

/** One message at a time: all sit in the same corner, and edits at risk come first (#518, #480). */
export const UpdateNotices: FC = () => {
  const status = useSyncExternalStore(subscribeUpdateReload, getUpdateReloadStatus);
  const editsAtRisk = status === 'blocked' || status === 'saving';
  const holder = useRef<HTMLDivElement>(null);
  const hadFocus = useRef(false);
  // The replaced message takes the keyboard focus with it, so note it while that message is still there.
  useEffect(
    () =>
      subscribeUpdateReload(() => {
        hadFocus.current = holder.current?.contains(document.activeElement) ?? false;
      }),
    [],
  );
  useEffect(() => {
    const lostFocus = hadFocus.current && !holder.current?.contains(document.activeElement);
    hadFocus.current = false;
    if (lostFocus) holder.current?.querySelector('button')?.focus();
  });
  return (
    <div ref={holder} className="contents">
      <RecoveryNotice
        otherwise={
          editsAtRisk ? <UnstoredEditsNotice /> : <PWAUpdateToast otherwise={<OtherTabNotice />} />
        }
      />
    </div>
  );
};
