// The site's two default faces are already loaded by the base template.
const standard = 'ital,wght@0,400;0,700;1,400;1,700';
const families = {
  'Alegreya': standard,
  'Barlow': standard,
  'Bebas Neue': '',
  'Cormorant Garamond': standard,
  'DM Sans': null,
  'Fira Sans': standard,
  'Inconsolata': 'wght@400;700',
  'Inter': standard,
  'Josefin Sans': standard,
  'Lato': standard,
  'Libre Baskerville': standard,
  'Lora': standard,
  'Merriweather': standard,
  'Montserrat': standard,
  'Mulish': standard,
  'Noto Sans': standard,
  'Noto Serif': standard,
  'Nunito': standard,
  'Nunito Sans': standard,
  'Open Sans': standard,
  'Oswald': 'wght@400;700',
  'Playfair Display': null,
  'Poppins': standard,
  'PT Sans': standard,
  'PT Serif': standard,
  'Quicksand': 'wght@400;700',
  'Raleway': standard,
  'Roboto': standard,
  'Roboto Condensed': standard,
  'Roboto Mono': standard,
  'Rubik': standard,
  'Source Sans 3': standard,
  'Space Mono': standard,
  'Ubuntu': standard,
  'Work Sans': standard,
};

export const editorialFonts = Object.keys(families);
export const editorialFontOptions = Object.fromEntries(editorialFonts.map(name => [name, name]));

const familyNames = editorialFonts.join('|');
export const editorialFontPattern = new RegExp(
  `^(?:(["']?)(?:${familyNames})\\1(?:\\s*,\\s*(?:serif|sans-serif|monospace))?|serif|sans-serif|monospace)$`, 'i',
);

export function normalizeEditorialFont(value) {
  const name = value?.split(',')[0].trim().replace(/^(["'])(.*)\1$/, '$2');
  return name && editorialFonts.find(family => family.toLowerCase() === name.toLowerCase()) || value;
}

const query = new URLSearchParams();
for (const name of [...editorialFonts].sort()) {
  const axes = families[name];
  if (axes !== null) query.append('family', axes ? `${name}:${axes}` : name);
}
query.set('display', 'swap');
export const editorialFontStylesheet = `https://fonts.googleapis.com/css2?${query}`;
