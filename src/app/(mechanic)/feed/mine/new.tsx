import { useTranslation } from 'react-i18next';

import { AnnouncementFormScreen } from '@/components/announcement-form-screen';
import { SubscriptionLockedView } from '@/components/subscription-locked-view';
import { useBack } from '@/hooks/use-back';
import { useSubscription } from '@/hooks/use-subscription';

export default function MechanicNewAnnouncementScreen() {
  const { t } = useTranslation();
  const goBack = useBack('/(mechanic)/feed');
  const { locked } = useSubscription();
  if (locked) {
    return <SubscriptionLockedView title={t('a11y.newAnnouncement')} reason="publish" onBack={goBack} />;
  }
  return <AnnouncementFormScreen role="mechanic" />;
}
