import { describe, expect, it } from 'vitest';
import { defaultLandingRoute, hasPermission, isStaff, PERMISSION_LABELS } from './permissions';
import type { AppUser, Permission } from '@/types';

function user(role: AppUser['role'], overrides: AppUser['permissionOverrides'] = {}, status: AppUser['status'] = 'active') {
  return { role, permissionOverrides: overrides, status };
}

describe('role permission matrix', () => {
  it('gives super admins every permission', () => {
    for (const permission of Object.keys(PERMISSION_LABELS) as Permission[]) {
      expect(hasPermission(user('super_admin'), permission), permission).toBe(true);
    }
  });

  it('keeps super admin control even with an explicit deny override', () => {
    expect(hasPermission(user('super_admin', { 'content.manage': false }), 'content.manage')).toBe(true);
    expect(hasPermission(user('super_admin', { 'users.manage': false }), 'users.manage')).toBe(true);
  });

  it('never gives public viewers admin access', () => {
    expect(hasPermission(user('public_viewer'), 'admin.access')).toBe(false);
    expect(hasPermission(user('public_viewer'), 'tournaments.view')).toBe(true);
    expect(isStaff(user('public_viewer'))).toBe(false);
  });

  it('applies explicit grants and denies over role defaults', () => {
    expect(hasPermission(user('match_operator', { 'fixtures.manage': true }), 'fixtures.manage')).toBe(true);
    expect(hasPermission(user('tournament_admin', { 'tournaments.delete': false }), 'tournaments.delete')).toBe(false);
  });

  it('denies all permissions to suspended and pending accounts', () => {
    expect(hasPermission(user('super_admin', {}, 'suspended'), 'admin.access')).toBe(false);
    expect(hasPermission(user('super_admin', {}, 'pending'), 'admin.access')).toBe(false);
  });

  it('routes staff to the console, viewers home and pending accounts to the approval page', () => {
    expect(defaultLandingRoute(user('fixture_manager'))).toBe('/admin');
    expect(defaultLandingRoute(user('public_viewer'))).toBe('/');
    expect(defaultLandingRoute(user('super_admin', {}, 'pending'))).toBe('/pending');
    expect(defaultLandingRoute(user('public_viewer', {}, 'pending'))).toBe('/pending');
    expect(defaultLandingRoute(null)).toBe('/');
  });
});
