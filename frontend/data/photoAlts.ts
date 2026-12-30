/**
 * What each gallery photo shows, read aloud by screen readers. Keyed by the
 * photo's name in the bucket. A photo with no entry gets its name in plain
 * words, so a new photo works without one, but a real description is better.
 */
const LEGENDS = "at Buddy Guy's Legends";

const PHOTO_ALTS: Record<string, string> = {
  'on-stage-with-buddy-guy': 'Chris on stage with Buddy Guy',
  'buddy-guys-jazz-bass-01': `Chris playing a Jazz Bass ${LEGENDS}`,
  'buddy-guys-with-guitarist': `Chris and a guitarist playing ${LEGENDS}`,
  'bw-buddy-guys-01': `Chris ${LEGENDS}, in black and white`,
  'buddy-guys-white-pbass-smiling': `Chris smiling with a white P Bass ${LEGENDS}`,
  'buddy-guys-full-band-stage': `The full band on stage ${LEGENDS}`,
  'buddy-guys-jazz-bass-profile': `Chris in profile with a Jazz Bass ${LEGENDS}`,
  'buddy-guys-jazz-bass-logo': `Chris playing a Jazz Bass by the logo ${LEGENDS}`,
  'buddy-guys-white-pbass-03': `Chris playing a white P Bass ${LEGENDS}`,
  'buddy-guys-wide-stage': `Wide view of the stage ${LEGENDS}`,
  'blues-fest-green-shirt-sunglasses': 'Chris in a green shirt and sunglasses at a blues festival',
  'big-stage-blue-pbass': 'Chris playing a P Bass on a big stage in blue light',
  'bw-big-stage-full-band': 'The full band on a big stage, in black and white',
  'big-stage-wide-blue': 'Wide view of a big stage in blue light',
  'bw-big-stage-band-lights': 'The band under the lights on a big stage, in black and white',
  'bw-brick-wall-pbass-crowd': 'Chris playing a P Bass for a crowd by a brick wall, in black and white',
  'bw-big-stage-guitar-and-bass': 'Guitar and bass players on a big stage, in black and white',
  'home-studio-headphones-seated': 'Chris seated in a home studio with headphones on',
  'bw-stained-glass-smiling': 'Chris smiling by stained glass, in black and white',
  'magenta-light-profile': 'Chris in profile in magenta light',
  'wdcb-radio-session': 'Chris at a WDCB radio session',
  'blue-stage-lights-pbass-profile': 'Chris in profile with a P Bass under blue stage lights',
  'salmon-shirt-red-stage': 'Chris in a salmon shirt on a red-lit stage',
  'cocktails-neon-full-band': 'The full band playing by a neon cocktails sign',
  'bw-smiling-jazz-bass': 'Chris smiling with a Jazz Bass, in black and white',
  'sean-mckee-band-stage': 'The Sean McKee Band on stage',
  'blues-fest-sunglasses-natural-bass': 'Chris in sunglasses with a natural-finish bass at a blues festival',
  'home-studio-tracking-blue': 'Chris recording in a home studio in blue light',
  'outdoor-stage-sunglasses': 'Chris in sunglasses on an outdoor stage',
  'pbass-hands-closeup-blue': 'Close-up of hands on a P Bass in blue light',
  'orange-shirt-looking-up': 'Chris in an orange shirt, looking up',
  'purple-curtain-venue': 'Chris at a venue with a purple curtain',
  'bw-stained-glass-pbass': 'Chris playing a P Bass by stained glass, in black and white',
  'cocktails-neon-bass-and-guitar': 'Bass and guitar players by a neon cocktails sign',
  'blue-purple-smiling': 'Chris smiling in blue and purple light',
  'bw-stage-lights-pbass': 'Chris playing a P Bass under stage lights, in black and white',
  'salmon-shirt-purple-stage': 'Chris in a salmon shirt on a purple-lit stage',
  'rehearsal-with-drummer': 'Chris rehearsing with a drummer',
  'band-portrait-with-guitars': 'Band portrait with guitars',
  'blue-stage-bass-with-drummer': 'Chris and a drummer on a blue-lit stage',
  'small-venue-band-string-lights': 'The band at a small venue with string lights',
  'bw-arm-raised': 'Chris with an arm raised, in black and white',
  'red-stage-lights-bass': 'Chris playing bass under red stage lights',
  'orange-shirt-pink-wash': 'Chris in an orange shirt in pink light',
  'bw-jazz-bass-tank-top': 'Chris in a tank top with a Jazz Bass, in black and white',
  'purple-stage-light-bass': 'Chris playing bass in purple stage light',
  'bw-stage-with-drums': 'Chris on stage with the drums behind, in black and white',
};

export function photoAlt(name: string): string {
  return PHOTO_ALTS[name] ?? `Photo: ${name.replace(/^bw-/, '').replace(/-\d+$/, '').replace(/-/g, ' ')}`;
}
