import { type FC, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { isProjectOutdated, subscribeProjectOutdated } from '../../services/browserProjectBaseline';
import { Button } from './Button';
import { RecoveryNoticeFrame } from './RecoveryNoticeFrame';
import { UnstoredEditsNotice } from './UnstoredEditsNotice';

const OutdatedProjectNotice: FC<{ takeFocus: boolean }> = ({ takeFocus }) => {
  const { t } = useTranslation();
  const [message, setMessage] = useState('');
  const region = useRef<HTMLElement>(null);
  useEffect(() => {
    if (takeFocus) region.current?.focus();
  }, [takeFocus]);
  return (
    <RecoveryNoticeFrame
      ref={region}
      testId="outdated-project-notice"
      title={t('desktop.staleWriter.title')}
      description={t('desktop.staleWriter.description')}
      message={message}
      onMessage={setMessage}
      lastAction={
        <Button variant="secondary" onClick={() => window.location.reload()}>
          {t('error.startup.reload')}
        </Button>
      }
    />
  );
};

/** QNBS-v3 (#480): another tab saved a newer project, so saving again cannot help here; that notice comes first. */
export const RecoveryNotice: FC<{ otherwise?: ReactNode }> = ({
  otherwise = <UnstoredEditsNotice />,
}) => {
  const outdated = useSyncExternalStore(subscribeProjectOutdated, isProjectOutdated);
  const holder = useRef<HTMLDivElement>(null);
  const [hadFocus, setHadFocus] = useState(false);
  // The replaced notice takes the keyboard focus with it, so note it while that notice is still there.
  useEffect(
    () =>
      subscribeProjectOutdated(() =>
        setHadFocus(holder.current?.contains(document.activeElement) ?? false),
      ),
    [],
  );
  return (
    <div ref={holder} className="contents">
      {outdated ? <OutdatedProjectNotice takeFocus={hadFocus} /> : otherwise}
    </div>
  );
};
