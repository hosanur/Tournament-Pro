import { useEffect, useRef, useState } from 'react';
import { Megaphone, X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useAnnouncements } from '@/hooks/useDomainData';
import { sortAnnouncements } from '@/lib/content';
import { formatDateTime } from '@/lib/format';
import type { Announcement } from '@/types';
import styles from '@/styles/site-notice.module.css';

const POPUP_KEY = 'tournament-pro:notice:popup:';
const TOAST_KEY = 'tournament-pro:notice:toast:';

function remember(key: string) {
  try {
    sessionStorage.setItem(key, '1');
  } catch {
    // Private browsing can block storage; the notice still works for this page.
  }
}

function wasRemembered(key: string) {
  try {
    return sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/** Shows the newest site-wide announcement once per session, then keeps a compact card bottom-right. */
export function SiteNoticeNotifications() {
  const { data: announcements } = useAnnouncements();
  const [popup, setPopup] = useState<Announcement | null>(null);
  const [toast, setToast] = useState<Announcement | null>(null);
  const pendingToast = useRef<Announcement | null>(null);
  const handledId = useRef<string | null>(null);

  useEffect(() => {
    const latest = sortAnnouncements(
      announcements.filter((announcement) => announcement.published && !announcement.tournamentId),
    )[0];
    if (!latest || latest.id === handledId.current) return;
    handledId.current = latest.id;

    if (!wasRemembered(POPUP_KEY + latest.id)) {
      remember(POPUP_KEY + latest.id);
      pendingToast.current = latest;
      setPopup(latest);
      return;
    }

    pendingToast.current = null;
    if (!wasRemembered(TOAST_KEY + latest.id)) setToast(latest);
  }, [announcements]);

  const closePopup = () => {
    setPopup(null);
    const next = pendingToast.current;
    pendingToast.current = null;
    if (next && !wasRemembered(TOAST_KEY + next.id)) setToast(next);
  };

  const dismissToast = () => {
    if (toast) remember(TOAST_KEY + toast.id);
    setToast(null);
  };

  return (
    <>
      <Modal
        open={Boolean(popup)}
        onClose={closePopup}
        title={popup?.title ?? ''}
        description="Latest site notice"
        footer={<button type="button" className="btn btn-primary" onClick={closePopup}>Got it</button>}
      >
        <div className="stack" style={{ gap: 12 }}>
          <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{popup?.body}</p>
          {popup && <span className="faint" style={{ fontSize: '0.75rem' }}>{formatDateTime(popup.createdAt)}</span>}
        </div>
      </Modal>

      {toast && (
        <div className={styles.stack} aria-live="polite" aria-label="Site notices">
          <div className={styles.card} role="status">
            <span className={styles.icon}><Megaphone size={19} /></span>
            <div className={styles.body}>
              <div className={styles.head}>
                <strong className={styles.title}>{toast.title}</strong>
                <span className={styles.time}>{formatDateTime(toast.createdAt)}</span>
              </div>
              <p className={styles.text}>{toast.body}</p>
            </div>
            <button type="button" className={styles.close} onClick={dismissToast} aria-label="Dismiss notice">
              <X size={15} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
