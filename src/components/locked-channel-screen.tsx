import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { ChatScreen } from '@/components/chat-screen';
import { useBack } from '@/hooks/use-back';
import { useBlocked } from '@/hooks/use-blocked';
import { markChannelRead } from '@/hooks/use-channel-chat';
import { fetchGuestChannel, type GuestChannelMessageWithSender } from '@/hooks/use-guest-data';
import { useSubscription } from '@/hooks/use-subscription';
import { displayName } from '@/lib/display-name';

const VISIBLE_MS = 7 * 24 * 60 * 60 * 1000;

export function LockedChannelScreen() {
  const { t } = useTranslation();
  const goBack = useBack('/(mechanic)/conversations');
  const { requireSubscription } = useSubscription();
  const [messages, setMessages] = useState<GuestChannelMessageWithSender[]>([]);
  const [loading, setLoading] = useState(true);
  const { blockedIds } = useBlocked();
  const visible = useMemo(
    () => messages.filter((m) => !blockedIds.has(m.sender_id)),
    [messages, blockedIds],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      fetchGuestChannel(new Date(Date.now() - VISIBLE_MS).toISOString()).then(({ data, error }) => {
        if (!active) return;
        if (!error || error === 'unavailable') setMessages(data?.messages ?? []);
        setLoading(false);
        const newest = data?.messages[data.messages.length - 1];
        if (data && !error) void markChannelRead(data.channel.id, newest?.created_at ?? null);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  return (
    <ChatScreen
      currentUserId=""
      title={t('channel.name.global')}
      subtitle={t('channel.subtitle')}
      messages={visible}
      loading={loading}
      onSend={async () => ({ ok: false, error: 'read_only' })}
      renderSenderName={(message) => displayName(message.sender, t)}
      renderSenderAvatarPath={(message) => message.sender.avatar_path}
      renderSenderRole={(message) => t(`auth.roleSelect.${message.sender.role}Title`)}
      onPressUser={() => requireSubscription('viewProfile')}
      onBack={goBack}
      readOnly={{
        label: t('subscription.channelReadOnly'),
        actionLabel: t('subscription.gate.open'),
        photoLabel: t('subscription.photoPlaceholder'),
        onPress: () => requireSubscription('message'),
      }}
    />
  );
}
