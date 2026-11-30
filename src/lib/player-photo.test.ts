import { describe, expect, it } from 'vitest';
import { resolvePlayerPhotoUrl } from './player-photo';

describe('resolvePlayerPhotoUrl', () => {
  it('returns no image for an empty value', () => {
    expect(resolvePlayerPhotoUrl('   ')).toEqual({ kind: 'empty', url: null });
  });

  it('keeps a direct image link unchanged', () => {
    const url = 'https://cdn.example.com/players/photo.jpg';
    expect(resolvePlayerPhotoUrl(url)).toEqual({ kind: 'direct', url });
  });

  it('uses the Graph picture endpoint for numeric Facebook IDs', () => {
    const fromQuery = resolvePlayerPhotoUrl('https://www.facebook.com/profile.php?id=1234567890');
    expect(fromQuery.kind).toBe('facebook');
    expect(fromQuery.url).toBe('https://graph.facebook.com/1234567890/picture?type=large');

    const fromPath = resolvePlayerPhotoUrl('https://m.facebook.com/1234567890/');
    expect(fromPath.url).toBe('https://graph.facebook.com/1234567890/picture?type=large');

    expect(resolvePlayerPhotoUrl('https://fb.me/1234567890').url).toBe(
      'https://graph.facebook.com/1234567890/picture?type=large',
    );
    expect(resolvePlayerPhotoUrl('https://www.facebook.com/profile.php?id=4').url).toBe(
      'https://graph.facebook.com/4/picture?type=large',
    );
  });

  it('explains that Facebook profile and photo links are not images', () => {
    const profile = resolvePlayerPhotoUrl('https://www.facebook.com/john.doe');
    expect(profile.kind).toBe('facebook');
    expect(profile.url).toBeNull();
    expect(profile.message).toContain('not an image');

    const photo = resolvePlayerPhotoUrl('https://www.facebook.com/photo/?fbid=1697829281764121');
    expect(photo.kind).toBe('facebook');
    expect(photo.url).toBeNull();
  });

  it('rejects non-URL and non-http values', () => {
    expect(resolvePlayerPhotoUrl('facebook.com/john').kind).toBe('invalid');
    expect(resolvePlayerPhotoUrl('javascript:alert(1)').kind).toBe('invalid');
  });
});
