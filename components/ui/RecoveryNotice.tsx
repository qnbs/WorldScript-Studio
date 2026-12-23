import { type FC, useSyncExternalStore } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { isProjectOutdated, subscribeProjectOutdated } from '../../services/browserProjectBaseline';
import { Button } from './Button';
import { RecoveryNoticeFrame } from './RecoveryNoticeFrame';
import { UnstoredEditsNotice } from './UnstoredEditsNotice';

/** QNBS-v3 (#480): another tab saved a newer project, so saving again cannot help here; that notice comes first. */
export const RecoveryNotice: FC = () => {
  const outdated = useSyncExternalStore(subscribeProjectOutdated, isProjectOutdated);
  const { t } = useTranslation();
  if (!outdated) return <UnstoredEditsNotice />;
  return (
    <RecoveryNoticeFrame
      testId="outdated-project-notice"
      title={t('desktop.staleWriter.title')}
      description={t('desktop.staleWriter.description')}
      action={<Button onClick={() => window.location.reload()}>{t('error.startup.reload')}</Button>}
    />
  );
};
