export interface TeamLogoPreset {
  id: string;
  label: string;
  src: string;
}

/** Ten ready-made crests for teams that do not have an uploaded logo. */
export const TEAM_LOGO_PRESETS: readonly TeamLogoPreset[] = [
  { id: 'red-star', label: 'Red Star', src: '/team-logos/crest-red-star.svg' },
  { id: 'blue-bolt', label: 'Blue Bolt', src: '/team-logos/crest-blue-bolt.svg' },
  { id: 'green-leaf', label: 'Green Leaf', src: '/team-logos/crest-green-leaf.svg' },
  { id: 'orange-claw', label: 'Orange Claw', src: '/team-logos/crest-orange-claw.svg' },
  { id: 'purple-crown', label: 'Purple Crown', src: '/team-logos/crest-purple-crown.svg' },
  { id: 'teal-anchor', label: 'Teal Anchor', src: '/team-logos/crest-teal-anchor.svg' },
  { id: 'gold-sun', label: 'Golden Sun', src: '/team-logos/crest-gold-sun.svg' },
  { id: 'maroon-wing', label: 'Maroon Wing', src: '/team-logos/crest-maroon-wing.svg' },
  { id: 'navy-mountain', label: 'Navy Mountain', src: '/team-logos/crest-navy-mountain.svg' },
  { id: 'crimson-flame', label: 'Crimson Flame', src: '/team-logos/crest-crimson-flame.svg' },
];

export function isPresetTeamLogo(url: string | null | undefined): boolean {
  return Boolean(url && TEAM_LOGO_PRESETS.some((preset) => preset.src === url));
}
