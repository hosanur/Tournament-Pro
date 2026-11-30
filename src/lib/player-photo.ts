export type PlayerPhotoKind = 'empty' | 'direct' | 'facebook' | 'invalid';

export interface PlayerPhotoSource {
  kind: PlayerPhotoKind;
  /** A URL an <img> can actually render, when one is available. */
  url: string | null;
  /** Why a Facebook/invalid link cannot be used as an image directly. */
  message?: string;
}

const FACEBOOK_HOSTS = new Set([
  'facebook.com',
  'm.facebook.com',
  'mbasic.facebook.com',
  'fb.me',
]);

const NUMERIC_ID = /^\d{1,25}$/;

function facebookId(url: URL): string | null {
  const fromQuery = url.searchParams.get('id');
  if (fromQuery && NUMERIC_ID.test(fromQuery)) return fromQuery;
  const firstSegment = url.pathname.split('/').filter(Boolean)[0] ?? '';
  return NUMERIC_ID.test(firstSegment) ? firstSegment : null;
}

/**
 * Turns a pasted photo value into something an <img> can load.
 * A Facebook profile page is HTML, so only numeric IDs can be resolved to the
 * public Graph picture endpoint without an access token.
 */
export function resolvePlayerPhotoUrl(value: string | null | undefined): PlayerPhotoSource {
  const raw = (value ?? '').trim();
  if (!raw) return { kind: 'empty', url: null };

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return {
      kind: 'invalid',
      url: null,
      message: 'Enter a full http(s) image URL, a Facebook profile link, or upload a photo.',
    };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { kind: 'invalid', url: null, message: 'Only http(s) image links are supported.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (FACEBOOK_HOSTS.has(host)) {
    const id = facebookId(parsed);
    if (id) {
      return {
        kind: 'facebook',
        url: `https://graph.facebook.com/${id}/picture?type=large`,
        message: 'Facebook profile photo linked.',
      };
    }
    return {
      kind: 'facebook',
      url: null,
      message:
        'A Facebook link is a webpage, not an image. Upload a photo, paste a direct image URL, or use a profile link with a numeric ID (facebook.com/profile.php?id=…).',
    };
  }

  return { kind: 'direct', url: raw };
}
