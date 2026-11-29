import type { Announcement, SiteContent } from '@/types';

/** Public content falls back to sensible defaults while rows load. */
export function contentValue(rows: SiteContent[], key: string, fallback = ''): string {
  return rows.find((row) => row.key === key && row.isPublic)?.value || fallback;
}

export function sortAnnouncements(rows: Announcement[]): Announcement[] {
  return [...rows].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}
