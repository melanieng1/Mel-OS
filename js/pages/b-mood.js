// Mood stickers for the Journal (and anything else that shows a mood).
// Melanie's sticker set lives in assets/moods/<page>-<nn>.webp: 6 pages of 10, picked on the Journal's ring.
// Every entry still has one of 5 mood levels (awful → amazing) for stats, Year in Pixels, Wrapped and Cycle;
// a sticker sets the level from its page. Entries without a sticker show their level's default sticker.
// Note: the sticker art comes from another app's sticker pack. Fine inside this private app; keep it off
// anything public (share links never show moods).
import { raw, esc } from '../ui.js';
import { MOODS } from '../schema.js';

/** Calm 5-step mood palette (design system: lilac-grey → sky → sage → apricot → rose). */
export const MOOD_COLORS = {
  awful: '#A9A6CF',
  meh: '#A8CBEE',
  okay: '#B5DDCF',
  good: '#F3D2AE',
  amazing: '#EFC0D2',
};
export const MOOD_LABEL = Object.fromEntries(MOODS);
export const MOOD_SCORE = { awful: 1, meh: 2, okay: 3, good: 4, amazing: 5 };

/** The picker's pages, in order. `mood` is the level a sticker on that page gives the entry. */
export const STICKER_PAGES = [
  { key: 'happy', label: 'Happy', mood: 'amazing', names: ['Heart hug', 'Peace sign', 'Heart eyes', 'Giggly hearts', 'Big laugh', 'Belly laugh', 'Cackle', 'Cheeky grin', 'Sparkly', 'Starry eyes'] },
  { key: 'good', label: 'Good', mood: 'good', names: ['Bright eyed', 'Tongue out', 'Dazzled', 'Squished', 'Laughing', 'Beaming', 'Content', 'Smitten', 'Cosy smile', 'Pleased'] },
  { key: 'playful', label: 'In between', mood: 'okay', names: ['Puzzled', 'Scrunched', 'Studying', 'Sly', 'Gaming', 'Headphones on', 'Wide eyed', 'Lovestruck', 'Puppy eyes', 'Bashful'] },
  { key: 'tired', label: 'Tired', mood: 'meh', names: ['Flat', 'Worried', 'Sweating', 'Dozing', 'Fast asleep', 'Teddy nap', 'Blanket and tea', 'Side eye', 'Zoned out', 'Doomscrolling'] },
  { key: 'sad', label: 'Sad', mood: 'awful', names: ['Teary scroll', 'Sobbing', 'Festive', 'Welling up', 'Broke', 'Fuming', 'Crying', 'Weepy', 'Wobbly', 'Heartbroken'] },
  { key: 'angry', label: 'Stressed', mood: 'awful', names: ['Furious', 'Weepy', 'Teary', 'Unimpressed', 'Done', 'Sick', 'Deflated', 'Nervous', 'Shocked', 'Sceptical'] },
];
/** A few stickers sit on a page that doesn't match them. */
const MOOD_OVERRIDE = { 'sad-03': 'good', 'playful-08': 'good', 'playful-02': 'good' };

export const STICKERS = STICKER_PAGES.flatMap((p) => p.names.map((name, i) => {
  const id = `${p.key}-${String(i + 1).padStart(2, '0')}`;
  return { id, name, page: p.key, mood: MOOD_OVERRIDE[id] || p.mood };
}));
const BY_ID = Object.fromEntries(STICKERS.map((s) => [s.id, s]));
export const stickerInfo = (id) => BY_ID[id] || null;
/** The sticker shown for a level when an entry has none of its own. */
export const DEFAULT_STICKER = { amazing: 'happy-03', good: 'good-07', okay: 'playful-07', meh: 'tired-01', awful: 'sad-04' };
export const stickerUrl = (id) => `assets/moods/${id}.webp`;

/** moodSticker(mood, size, sticker?) → <img> of the entry's sticker, or the level's default. */
export function moodSticker(mood, size = 32, sticker = null) {
  const s = BY_ID[sticker] || BY_ID[DEFAULT_STICKER[mood]];
  if (!s) return raw(`<span class="mood-sticker mood-none" style="width:${size}px;height:${size}px"></span>`);
  const label = sticker && BY_ID[sticker] ? s.name : MOOD_LABEL[mood] || s.name;
  return raw(`<img class="mood-sticker" src="${stickerUrl(s.id)}" width="${size}" height="${size}" alt="${esc(label)}" title="${esc(label)}" loading="lazy" decoding="async" draggable="false">`);
}
/** Sticker for a journal entry row ({ mood, sticker }). */
export const entrySticker = (e, size = 32) => moodSticker(e?.mood, size, e?.sticker);

/** Weather for a journal day (Lucide icons). */
export const WEATHER = [
  ['sun', 'Sunny'], ['cloud-sun', 'Partly sunny'], ['cloud', 'Cloudy'], ['cloudy', 'Overcast'],
  ['cloud-drizzle', 'Drizzle'], ['cloud-rain', 'Rain'], ['cloud-rain-wind', 'Downpour'], ['cloud-lightning', 'Thunder'],
  ['cloud-sun-rain', 'Sun and showers'], ['cloud-hail', 'Hail'], ['cloud-snow', 'Snow'], ['snowflake', 'Freezing'],
  ['cloud-fog', 'Fog'], ['haze', 'Haze'], ['wind', 'Windy'], ['rainbow', 'Rainbow'],
];
export const WEATHER_LABEL = Object.fromEntries(WEATHER);
