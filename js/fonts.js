// Curated Google Fonts. Loaded lazily in the builder; the exporter emits one
// <link> tag covering only the families a site actually uses.

export const GOOGLE_FONTS = [
  'Inter', 'Poppins', 'Montserrat', 'Playfair Display', 'Lora', 'Merriweather',
  'Roboto', 'Open Sans', 'Raleway', 'Nunito', 'Oswald', 'Bebas Neue',
  'Dancing Script', 'Pacifico', 'Abril Fatface', 'Caveat',
];

export const FONT_FALLBACKS = {
  'Playfair Display': 'serif',
  'Lora': 'serif',
  'Merriweather': 'serif',
  'Abril Fatface': 'serif',
  'Dancing Script': 'cursive',
  'Pacifico': 'cursive',
  'Caveat': 'cursive',
  'Bebas Neue': 'sans-serif',
};

const WEIGHTS = 'ital,wght@0,400;0,500;0,600;0,700;0,800;1,400;1,700';

export function fontsUrl(families) {
  const params = families.map(f => `family=${f.replace(/ /g, '+')}:${WEIGHTS}`).join('&');
  return `https://fonts.googleapis.com/css2?${params}&display=swap`;
}

const loaded = new Set();

export function ensureFontLoaded(family) {
  if (loaded.has(family) || !GOOGLE_FONTS.includes(family)) return;
  loaded.add(family);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = fontsUrl([family]);
  document.head.appendChild(link);
}

// Families actually used by text elements across the whole project.
export function usedFamilies(project) {
  const used = new Set();
  for (const page of project.pages) {
    for (const el of page.elements) {
      if (el.text && el.text.content !== undefined && ['heading', 'paragraph', 'button'].includes(el.type)) {
        used.add(el.text.fontFamily);
      }
    }
  }
  return [...used].filter(f => GOOGLE_FONTS.includes(f));
}

export function fontsLinkTags(families) {
  if (!families.length) return '';
  return `<link rel="preconnect" href="https://fonts.googleapis.com">\n` +
    `  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n` +
    `  <link rel="stylesheet" href="${fontsUrl(families)}">`;
}
