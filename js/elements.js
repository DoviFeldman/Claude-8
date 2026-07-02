// Element model + rendering. Both the editor canvas and the HTML/CSS exporter
// derive their output from elementStyleProps()/elementMarkup(), so what you
// see in the editor is exactly what gets exported.
import { newId, defaultGradient } from './state.js';
import { FONT_FALLBACKS } from './fonts.js';

export const ELEMENT_TYPES = [
  { type: 'heading',   label: 'Heading',   icon: '<span style="font:700 20px/1 Georgia">T</span>' },
  { type: 'paragraph', label: 'Text',      icon: '<span style="font:400 13px/1.1 sans-serif">Aa<br>aa</span>' },
  { type: 'button',    label: 'Button',    icon: '<span style="background:#111;color:#fff;border-radius:6px;font:600 10px/1 sans-serif;padding:5px 9px">Go</span>' },
  { type: 'rect',      label: 'Rectangle', icon: '<span style="display:inline-block;width:26px;height:18px;background:#6366f1;border-radius:3px"></span>' },
  { type: 'ellipse',   label: 'Circle',    icon: '<span style="display:inline-block;width:22px;height:22px;background:#f59e0b;border-radius:50%"></span>' },
  { type: 'triangle',  label: 'Triangle',  icon: '<svg width="24" height="22" viewBox="0 0 24 22"><polygon points="12,1 23,21 1,21" fill="#10b981"/></svg>' },
  { type: 'line',      label: 'Line',      icon: '<span style="display:inline-block;width:26px;height:3px;background:#111827;transform:rotate(-20deg)"></span>' },
  { type: 'divider',   label: 'Divider',   icon: '<span style="display:inline-block;width:26px;height:2px;background:#9ca3af"></span>' },
  { type: 'image',     label: 'Image',     icon: '<svg width="24" height="20" viewBox="0 0 24 20"><rect width="24" height="20" rx="2" fill="#e5e7eb"/><circle cx="7" cy="7" r="2.5" fill="#9ca3af"/><path d="M2 18l6-7 5 5 4-4 5 6z" fill="#9ca3af"/></svg>' },
];

const TEXT_TYPES = new Set(['heading', 'paragraph', 'button']);
export function isTextType(type) { return TEXT_TYPES.has(type); }
export function canHaveLink(type) { return TEXT_TYPES.has(type) || type === 'image'; }
export function hasFill(type) { return ['rect', 'ellipse', 'triangle', 'line', 'divider', 'button'].includes(type); }
export function hasBorder(type) { return ['rect', 'ellipse', 'triangle', 'button', 'image'].includes(type); }

function baseElement(type) {
  return {
    id: newId('el'),
    type,
    x: 100, y: 100, w: 300, h: 200,
    rotation: 0,
    opacity: 1,
    blendMode: 'normal',
    locked: false,
    fill: { kind: 'solid', color: '#6366f1', gradient: defaultGradient() },
    border: { width: 0, style: 'solid', color: '#111827', radius: 0 },
    shadow: { enabled: false, x: 0, y: 6, blur: 18, spread: 0, color: '#000000', alpha: 0.25 },
    text: {
      content: '', fontFamily: 'Inter', fontSize: 16, fontWeight: 400, fontStyle: 'normal',
      color: '#111827', align: 'left', lineHeight: 1.4, letterSpacing: 0,
      shadow: { enabled: false, x: 0, y: 2, blur: 4, color: '#000000', alpha: 0.35 },
    },
    link: { kind: 'none', pageId: null, url: '', newTab: false },
    assetId: null,
    objectFit: 'cover',
  };
}

const TYPE_DEFAULTS = {
  heading:   el => { el.w = 480; el.h = 70;  el.fill.kind = 'none'; Object.assign(el.text, { content: 'Add a heading', fontSize: 44, fontWeight: 700 }); },
  paragraph: el => { el.w = 420; el.h = 110; el.fill.kind = 'none'; Object.assign(el.text, { content: 'Add a little bit of body text. Double-click any text to edit it.', fontSize: 17 }); },
  button:    el => { el.w = 180; el.h = 52; el.fill.color = '#111827'; el.border.radius = 8;
                     Object.assign(el.text, { content: 'Click me', color: '#ffffff', fontWeight: 600, align: 'center' }); },
  rect:      el => {},
  ellipse:   el => { el.w = 220; el.h = 220; el.fill.color = '#f59e0b'; },
  triangle:  el => { el.w = 240; el.h = 200; el.fill.color = '#10b981'; },
  line:      el => { el.w = 320; el.h = 4; el.fill.color = '#111827'; },
  divider:   el => { el.x = 40; el.w = 1120; el.h = 2; el.fill.color = '#d1d5db'; },
  image:     el => { el.w = 420; el.h = 300; el.fill.kind = 'none'; },
};

export function createElement(type, overrides = {}) {
  const el = baseElement(type);
  TYPE_DEFAULTS[type]?.(el);
  return Object.assign(el, overrides);
}

// ---------- CSS pieces ----------

export function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return alpha >= 1 ? hex : `rgba(${r}, ${g}, ${b}, ${+alpha.toFixed(3)})`;
}

export function fillCss(fill) {
  if (!fill || fill.kind === 'none') return 'transparent';
  if (fill.kind === 'gradient') {
    const stops = fill.gradient.stops.map(s => `${s.color} ${s.at}%`).join(', ');
    return `linear-gradient(${fill.gradient.angle}deg, ${stops})`;
  }
  return fill.color;
}

function boxShadowCss(s) {
  return `${s.x}px ${s.y}px ${s.blur}px ${s.spread}px ${rgba(s.color, s.alpha)}`;
}

function textShadowCss(s) {
  return `${s.x}px ${s.y}px ${s.blur}px ${rgba(s.color, s.alpha)}`;
}

export function fontStack(family) {
  return `'${family}', ${FONT_FALLBACKS[family] || 'sans-serif'}`;
}

// Map of CSS property -> value for one element. zIndex is the element's index
// in the page array (array order = stacking order).
export function elementStyleProps(el, zIndex) {
  const p = {
    position: 'absolute',
    left: el.x + 'px',
    top: el.y + 'px',
    width: el.w + 'px',
    height: el.h + 'px',
    'z-index': String(zIndex + 1),
  };
  if (el.rotation) p.transform = `rotate(${el.rotation}deg)`;
  if (el.opacity < 1) p.opacity = String(el.opacity);
  if (el.blendMode !== 'normal') p['mix-blend-mode'] = el.blendMode;
  if (el.shadow.enabled) p['box-shadow'] = boxShadowCss(el.shadow);

  const svgShape = el.type === 'triangle';
  if (hasFill(el.type) && !svgShape) p.background = fillCss(el.fill);
  if (hasBorder(el.type) && !svgShape) {
    if (el.border.width > 0) p.border = `${el.border.width}px ${el.border.style} ${el.border.color}`;
    if (el.border.radius > 0) p['border-radius'] = el.border.radius + 'px';
    p['box-sizing'] = 'border-box';
  }
  if (el.type === 'ellipse') p['border-radius'] = '50%';

  if (isTextType(el.type)) {
    const t = el.text;
    p.margin = '0';
    p.font = `${t.fontStyle === 'italic' ? 'italic ' : ''}${t.fontWeight} ${t.fontSize}px/${t.lineHeight} ${fontStack(t.fontFamily)}`;
    p.color = t.color;
    p['text-align'] = t.align;
    if (t.letterSpacing) p['letter-spacing'] = t.letterSpacing + 'px';
    if (t.shadow.enabled) p['text-shadow'] = textShadowCss(t.shadow);
    p['white-space'] = 'pre-wrap';
    p['overflow-wrap'] = 'break-word';
    if (el.type === 'button') {
      p.display = 'flex';
      p['align-items'] = 'center';
      p['justify-content'] = { left: 'flex-start', center: 'center', right: 'flex-end' }[t.align] || 'center';
      p['text-decoration'] = 'none';
    }
  }
  if (el.type === 'image') {
    p.overflow = 'hidden';
  }
  return p;
}

// ---------- markup ----------

// ctx: { mode: 'editor' | 'export', assetSrc(assetId), pageHref(pageId), assets }
export function elementTag(el, ctx) {
  if (el.type === 'heading') return 'h2';
  if (el.type === 'paragraph') return 'p';
  if (ctx.mode === 'export' && el.link.kind !== 'none') return 'a';
  return el.type === 'button' ? 'div' : 'div';
}

export function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function svgGradientDef(el) {
  const g = el.fill.gradient;
  // Convert a CSS gradient angle (0 = up, 90 = right) to an SVG vector.
  const rad = (g.angle - 90) * Math.PI / 180;
  const dx = Math.cos(rad) / 2, dy = Math.sin(rad) / 2;
  const stops = g.stops.map(s => `<stop offset="${s.at}%" stop-color="${s.color}"/>`).join('');
  return `<defs><linearGradient id="grad-${el.id}" x1="${0.5 - dx}" y1="${0.5 - dy}" x2="${0.5 + dx}" y2="${0.5 + dy}">${stops}</linearGradient></defs>`;
}

function triangleSvg(el) {
  const { w, h } = el;
  let fill = 'transparent', defs = '';
  if (el.fill.kind === 'solid') fill = el.fill.color;
  else if (el.fill.kind === 'gradient') { fill = `url(#grad-${el.id})`; defs = svgGradientDef(el); }
  const stroke = el.border.width > 0
    ? ` stroke="${el.border.color}" stroke-width="${el.border.width}" stroke-linejoin="round"`
    : '';
  const inset = el.border.width || 0;
  return `<svg width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block">${defs}` +
    `<polygon points="${w / 2},${inset} ${w - inset},${h - inset} ${inset},${h - inset}" fill="${fill}"${stroke}/></svg>`;
}

// Inner HTML for an element (same string in editor and export).
export function elementInnerHtml(el, ctx) {
  if (el.type === 'triangle') return triangleSvg(el);
  if (el.type === 'image') {
    const asset = el.assetId && ctx.assets[el.assetId];
    const src = asset ? ctx.assetSrc(el.assetId) : placeholderImage();
    const alt = asset ? escapeHtml(asset.name.replace(/\.[a-z0-9]+$/i, '')) : '';
    return `<img src="${src}" alt="${alt}" style="width:100%;height:100%;object-fit:${el.objectFit};display:block" draggable="false">`;
  }
  if (isTextType(el.type)) {
    const text = escapeHtml(el.text.content);
    return el.type === 'button' ? `<span>${text}</span>` : text;
  }
  return '';
}

function placeholderImage() {
  return 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="300"><rect width="420" height="300" fill="#e5e7eb"/>' +
    '<circle cx="150" cy="110" r="34" fill="#9ca3af"/><path d="M40 260l110-120 90 90 70-64 80 94z" fill="#9ca3af"/>' +
    '<text x="210" y="285" font-family="sans-serif" font-size="18" fill="#6b7280" text-anchor="middle">Double-click to choose an image</text></svg>'
  );
}

// Build the editor DOM node for an element.
export function renderElementNode(el, index, ctx) {
  const node = document.createElement(elementTag(el, ctx));
  node.dataset.id = el.id;
  node.classList.add('pc-el');
  applyStyleProps(node, el, index);
  node.innerHTML = elementInnerHtml(el, ctx);
  return node;
}

export function applyStyleProps(node, el, index) {
  node.removeAttribute('style');
  const props = elementStyleProps(el, index);
  for (const [k, v] of Object.entries(props)) node.style.setProperty(k, v);
}
