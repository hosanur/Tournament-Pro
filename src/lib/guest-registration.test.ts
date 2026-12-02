import { describe, expect, it } from 'vitest';
import {
  buildTeamPlayers,
  MAX_TEAM_PLAYERS,
  normalizeTeamSize,
  teamPlayerLimit,
  validateGuestRegistration,
  type GuestRegistrationValues,
} from './guest-registration';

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

describe('team size limits', () => {
  it('treats 0 as no fixed limit with a 30-player ceiling', () => {
    expect(teamPlayerLimit(0)).toBe(MAX_TEAM_PLAYERS);
    expect(normalizeTeamSize(0)).toBe(0);
    expect(normalizeTeamSize(31)).toBe(MAX_TEAM_PLAYERS);
    expect(normalizeTeamSize(-3)).toBe(0);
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

  it('allows a registration with no player names when the team size is 0', () => {
    expect(validateGuestRegistration({ ...validValues, playerNames: [] }, 0)).toBeNull();
  });

  it('accepts optional players up to 30 when the team size is 0', () => {
    expect(validateGuestRegistration({ ...validValues, playerNames: ['Captain One', 'Player Two'] }, 0)).toBeNull();
    const tooMany = Array.from({ length: MAX_TEAM_PLAYERS + 1 }, (_, index) => `Player ${index + 1}`);
    expect(validateGuestRegistration({ ...validValues, playerNames: tooMany }, 0)).toContain('at most 30 players');
  });
});
