import { describe, expect, it } from 'vitest';
import { buildTeamPlayers, validateGuestRegistration, type GuestRegistrationValues } from './guest-registration';

const validValues: GuestRegistrationValues = {
  phone: '01712345678',
  teamName: 'Banglar Bagh',
  playerNames: [' Captain One ', 'Player Two', ''],
  playerDetails: 'Friendly match squad',
  paymentMethod: 'bKash',
  transactionId: 'TRX12345',
  screenshot: {} as File,
};

describe('buildTeamPlayers', () => {
  it('marks the first entered player as captain and skips empty boxes', () => {
    expect(buildTeamPlayers(['', '  Rakib  ', 'Sumon  Khan', '   '])).toEqual([
      { name: 'Rakib', isCaptain: true },
      { name: 'Sumon Khan', isCaptain: false },
    ]);
  });
});

describe('validateGuestRegistration', () => {
  it('accepts an unfilled later player box', () => {
    expect(validateGuestRegistration(validValues, 11)).toBeNull();
  });

  it('rejects more players than the tournament allows', () => {
    expect(validateGuestRegistration({ ...validValues, playerNames: ['Captain One', 'Player Two', 'Player Three'] }, 2)).toContain('at most 2 players');
  });

  it('requires a captain name in the first player box', () => {
    expect(validateGuestRegistration({ ...validValues, playerNames: ['', 'Player Two'] }, 11)).toContain('captain');
  });
});
