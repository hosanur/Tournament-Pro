import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import {
  disablePushNotifications,
  enablePushNotifications,
  isPushSubscribed,
  pushNotificationsAvailable,
} from '@/lib/push-notifications';
import { useToast } from '@/store/ToastProvider';

export function PushNotificationsButton() {
  const { notify } = useToast();
  const supported = pushNotificationsAvailable();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supported) return;
    void isPushSubscribed().then(setEnabled).catch(() => setEnabled(false));
  }, [supported]);

  const toggle = async () => {
    setBusy(true);
    try {
      if (enabled) {
        await disablePushNotifications();
        setEnabled(false);
        notify('Phone notifications turned off.');
      } else {
        await enablePushNotifications();
        setEnabled(true);
        notify('Phone notifications turned on.', 'success');
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not update notifications.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      className="icon-button"
      onClick={toggle}
      disabled={busy || !supported}
      aria-label={enabled ? 'Turn off phone notifications' : 'Turn on phone notifications'}
      title={supported
        ? enabled
          ? 'Phone notifications on'
          : 'Get phone notifications for tournaments and matches'
        : 'Phone notifications are not supported here'}
    >
      {enabled ? <Bell size={18} /> : <BellOff size={18} />}
    </button>
  );
}
