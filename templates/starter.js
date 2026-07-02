// First-launch starter site: a pretty 3-page portfolio the user edits rather
// than facing a blank canvas.
import { createProject, createPage } from '../js/state.js';
import { createElement } from '../js/elements.js';

function mk(type, props = {}) {
  const { text, fill, border, shadow, link, ...rest } = props;
  const el = createElement(type, rest);
  if (text) Object.assign(el.text, text);
  if (fill) Object.assign(el.fill, fill);
  if (border) Object.assign(el.border, border);
  if (shadow) Object.assign(el.shadow, shadow);
  if (link) Object.assign(el.link, link);
  return el;
}

const grad = (angle, from, to) => ({
  kind: 'gradient',
  gradient: { angle, stops: [{ color: from, at: 0 }, { color: to, at: 100 }] },
});

export function buildStarterProject() {
  const project = createProject();
  project.meta.title = 'My Website';

  const home = project.pages[0];
  home.name = 'Home';
  home.height = 1750;
  const about = createPage('About', 'about');
  about.height = 1250;
  const contact = createPage('Contact', 'contact');
  contact.height = 1000;
  project.pages.push(about, contact);

  const cardShadow = { enabled: true, x: 0, y: 10, blur: 30, spread: 0, color: '#312e81', alpha: 0.12 };

  home.elements.push(
    // Hero
    mk('rect', { x: 0, y: 0, w: 1200, h: 640, fill: grad(135, '#6366f1', '#ec4899') }),
    mk('ellipse', { x: 830, y: 90, w: 420, h: 420, fill: { kind: 'solid', color: '#ffffff' }, opacity: 0.14 }),
    mk('ellipse', { x: 700, y: 360, w: 200, h: 200, fill: { kind: 'solid', color: '#ffffff' }, opacity: 0.1 }),
    mk('heading', { x: 80, y: 170, w: 720, h: 160,
      text: { content: 'Hi, I’m Alex.\nWelcome to my corner of the web.', fontFamily: 'Poppins', fontSize: 52, fontWeight: 700, color: '#ffffff', lineHeight: 1.15 } }),
    mk('paragraph', { x: 80, y: 360, w: 540, h: 90,
      text: { content: 'I make things, share ideas, and this is where they all live. Double-click any text on this page to make it yours.', fontSize: 19, color: '#ffffff', lineHeight: 1.6 } }),
    mk('button', { x: 80, y: 480, w: 200, h: 56, fill: { kind: 'solid', color: '#ffffff' },
      border: { width: 0, style: 'solid', color: '#111827', radius: 28 },
      text: { content: 'About me', color: '#4338ca', fontSize: 17, fontWeight: 700, align: 'center' },
      link: { kind: 'page', pageId: about.id },
      shadow: { enabled: true, x: 0, y: 8, blur: 24, spread: 0, color: '#1e1b4b', alpha: 0.35 } }),
    mk('button', { x: 300, y: 480, w: 200, h: 56, fill: { kind: 'none' },
      border: { width: 2, style: 'solid', color: '#ffffff', radius: 28 },
      text: { content: 'Say hello', color: '#ffffff', fontSize: 17, fontWeight: 600, align: 'center' },
      link: { kind: 'page', pageId: contact.id } }),

    // "What I do" cards
    mk('heading', { x: 0, y: 740, w: 1200, h: 70,
      text: { content: 'What I do', fontFamily: 'Poppins', fontSize: 38, fontWeight: 700, align: 'center', color: '#111827' } }),
    ...[0, 1, 2].map(i => mk('rect', { x: 80 + i * 360, y: 860, w: 320, h: 340,
      fill: { kind: 'solid', color: '#ffffff' },
      border: { width: 0, style: 'solid', color: '#e5e7eb', radius: 18 }, shadow: cardShadow })),
    mk('ellipse', { x: 120, y: 900, w: 64, h: 64, fill: grad(135, '#6366f1', '#a5b4fc') }),
    mk('ellipse', { x: 480, y: 900, w: 64, h: 64, fill: grad(135, '#ec4899', '#f9a8d4') }),
    mk('ellipse', { x: 840, y: 900, w: 64, h: 64, fill: grad(135, '#f59e0b', '#fcd34d') }),
    ...['Design', 'Photography', 'Writing'].map((t, i) => mk('heading', { x: 120 + i * 360, y: 990, w: 240, h: 44,
      text: { content: t, fontFamily: 'Poppins', fontSize: 24, fontWeight: 600, color: '#111827' } })),
    ...[0, 1, 2].map(i => mk('paragraph', { x: 120 + i * 360, y: 1044, w: 240, h: 120,
      text: { content: 'Describe one of the things you love doing. Keep it short and friendly.', fontSize: 15, color: '#6b7280', lineHeight: 1.7 } })),

    // Footer
    mk('divider', { x: 80, y: 1560, w: 1040, h: 2, fill: { kind: 'solid', color: '#e5e7eb' } }),
    mk('paragraph', { x: 0, y: 1600, w: 1200, h: 40,
      text: { content: 'Made with PageCraft • Hosted on GitHub Pages', fontSize: 14, color: '#9ca3af', align: 'center' } }),
  );

  about.background = { kind: 'solid', color: '#fafaf9', gradient: home.background.gradient };
  about.elements.push(
    mk('rect', { x: 0, y: 0, w: 1200, h: 260, fill: grad(120, '#0ea5e9', '#6366f1') }),
    mk('heading', { x: 0, y: 100, w: 1200, h: 80,
      text: { content: 'About me', fontFamily: 'Poppins', fontSize: 44, fontWeight: 700, color: '#ffffff', align: 'center' } }),
    mk('ellipse', { x: 500, y: 330, w: 200, h: 200, fill: grad(135, '#fbbf24', '#f472b6'),
      border: { width: 6, style: 'solid', color: '#ffffff', radius: 0 },
      shadow: { enabled: true, x: 0, y: 12, blur: 30, spread: 0, color: '#0f172a', alpha: 0.18 } }),
    mk('heading', { x: 0, y: 580, w: 1200, h: 50,
      text: { content: 'A little bit about who I am', fontFamily: 'Poppins', fontSize: 28, fontWeight: 600, color: '#111827', align: 'center' } }),
    mk('paragraph', { x: 300, y: 660, w: 600, h: 170,
      text: { content: 'This is a great place to tell your story. Where are you from? What do you care about? What are you working on right now?\n\nDouble-click to edit — and replace the circle above with your photo by adding an image from the sidebar.', fontSize: 17, color: '#4b5563', lineHeight: 1.8, align: 'center' } }),
    mk('button', { x: 500, y: 900, w: 200, h: 54, fill: { kind: 'solid', color: '#111827' },
      border: { width: 0, style: 'solid', color: '#111827', radius: 27 },
      text: { content: 'Get in touch', color: '#ffffff', fontSize: 16, fontWeight: 600, align: 'center' },
      link: { kind: 'page', pageId: contact.id } }),
  );

  contact.background = { kind: 'solid', color: '#111827', gradient: home.background.gradient };
  contact.elements.push(
    mk('ellipse', { x: -160, y: -160, w: 480, h: 480, fill: grad(135, '#6366f1', '#ec4899'), opacity: 0.5 }),
    mk('ellipse', { x: 950, y: 650, w: 400, h: 400, fill: grad(315, '#0ea5e9', '#6366f1'), opacity: 0.4 }),
    mk('heading', { x: 0, y: 260, w: 1200, h: 80,
      text: { content: 'Let’s talk', fontFamily: 'Poppins', fontSize: 54, fontWeight: 700, color: '#ffffff', align: 'center' } }),
    mk('paragraph', { x: 350, y: 370, w: 500, h: 80,
      text: { content: 'The easiest way to reach me is by email. I’d love to hear from you.', fontSize: 18, color: '#d1d5db', align: 'center', lineHeight: 1.7 } }),
    mk('button', { x: 470, y: 490, w: 260, h: 58, fill: grad(90, '#6366f1', '#ec4899'),
      border: { width: 0, style: 'solid', color: '#111827', radius: 29 },
      text: { content: 'Email me', color: '#ffffff', fontSize: 17, fontWeight: 700, align: 'center' },
      link: { kind: 'url', url: 'mailto:hello@example.com' } }),
    mk('paragraph', { x: 0, y: 800, w: 1200, h: 40,
      text: { content: 'Change this button’s address in the Link section →', fontSize: 14, color: '#6b7280', align: 'center' } }),
  );

  return project;
}
