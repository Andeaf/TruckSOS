import { useTranslation } from 'react-i18next';

import { MarketFormScreen } from '@/components/market-form-screen';
import { SubscriptionLockedView } from '@/components/subscription-locked-view';
import { useBack } from '@/hooks/use-back';
import { useSubscription } from '@/hooks/use-subscription';

export default function MechanicMarketEditScreen() {
  const { t } = useTranslation();
  const goBack = useBack('/(mechanic)/market');
  const { locked } = useSubscription();
  if (locked) {
    return <SubscriptionLockedView title={t('market.detailTitle')} reason="marketPublish" onBack={goBack} />;
  }
  return <MarketFormScreen role="mechanic" />;
}
