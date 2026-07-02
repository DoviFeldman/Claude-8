// Right-hand properties panel. Shows contextual sections for the selection,
// or page/site settings when nothing is selected.
import { on, emit } from './bus.js';
import * as state from './state.js';
import * as canvas from './canvas.js';
import { hasFill, hasBorder, isTextType, canHaveLink } from './elements.js';
import { GOOGLE_FONTS, ensureFontLoaded } from './fonts.js';

const BLEND_MODES = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten',
  'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion',
  'hue', 'saturation', 'color', 'luminosity'];

let root;
let renderQueued = false;

export function initInspector() {
  root = document.getElementById('inspector');
  on('selection-changed', render);
  on('project-replaced', render);
  on('page-changed', render);
  on('project-changed', () => {
    // Live-refresh while dragging on the canvas, but never yank focus away
    // from an input the user is typing in.
    if (root.contains(document.activeElement)) return;
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; render(); });
  });
  render();
}

// ---------- tiny DOM helpers ----------

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'checked' || k === 'disabled' || k === 'selected') node[k] = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) {
    if (c == null) continue;
    node.append(c);
  }
  return node;
}

function section(title, ...children) {
  return h('section', { class: 'insp-section' }, h('h3', {}, title), ...children);
}

function row(label, ...controls) {
  return h('div', { class: 'insp-row' },
    label ? h('label', {}, label) : null,
    h('div', { class: 'insp-controls' }, ...controls));
}

// ---------- edit plumbing ----------

// One undo step per slider drag / typing burst: snapshot on first input,
// gesture ends on 'change'.
function apply(fn) {
  state.pushSnapshotOnce();
  state.mutate(() => canvas.selectedElements().forEach(fn));
}

function applyPage(fn) {
  state.pushSnapshotOnce();
  state.mutate(() => fn(state.getActivePage()));
}

function endGesture() { state.endGesture(); }

function num(value, { min, max, step = 1, width } = {}, oninput) {
  const input = h('input', {
    type: 'number', value: Math.round(value * 100) / 100,
    ...(min !== undefined && { min }), ...(max !== undefined && { max }), step,
    oninput: () => { const v = parseFloat(input.value); if (!Number.isNaN(v)) oninput(v); },
    onchange: endGesture,
  });
  if (width) input.style.width = width;
  return input;
}

function range(value, min, max, step, oninput) {
  return h('input', {
    type: 'range', value, min, max, step,
    oninput: e => oninput(parseFloat(e.target.value)),
    onchange: endGesture,
  });
}

function color(value, oninput) {
  return h('input', {
    type: 'color', value,
    oninput: e => oninput(e.target.value),
    onchange: endGesture,
  });
}

function select(options, value, oninput) {
  const sel = h('select', { onchange: () => { oninput(sel.value); endGesture(); } },
    ...options.map(o => {
      const [val, label] = Array.isArray(o) ? o : [o, o];
      return h('option', { value: val, selected: val === value }, label);
    }));
  return sel;
}

function checkbox(label, value, oninput) {
  const input = h('input', {
    type: 'checkbox', checked: value,
    onchange: () => { oninput(input.checked); endGesture(); },
  });
  return h('label', { class: 'insp-check' }, input, label);
}

function segmented(options, value, onpick) {
  return h('div', { class: 'segmented' }, ...options.map(([val, label, title]) =>
    h('button', {
      class: val === value ? 'active' : '', title: title || label,
      onclick: () => { onpick(val); endGesture(); },
    }, label)));
}

function button(label, onclick, cls = '') {
  return h('button', { class: 'insp-btn ' + cls, onclick }, label);
}

// ---------- render ----------

function render() {
  const els = canvas.selectedElements();
  root.textContent = '';
  if (els.length === 0) root.append(...pageSettings());
  else if (els.length > 1) root.append(...multiSettings(els));
  else root.append(...elementSettings(els[0]));
}

function elementSettings(el) {
  const sections = [];
  sections.push(section('Position & size',
    row('X', num(el.x, {}, v => apply(e => e.x = v))),
    row('Y', num(el.y, {}, v => apply(e => e.y = v))),
    row('Width', num(el.w, { min: 1 }, v => apply(e => e.w = v))),
    row('Height', num(el.h, { min: 1 }, v => apply(e => e.h = v))),
    row('Rotation', num(el.rotation, { min: -360, max: 360 }, v => apply(e => e.rotation = v))),
    row('Opacity', range(el.opacity, 0, 1, 0.01, v => apply(e => e.opacity = v))),
    row('Blend', select(BLEND_MODES, el.blendMode, v => apply(e => e.blendMode = v))),
  ));

  if (hasFill(el.type)) sections.push(fillSection('Fill', el.fill, apply, e => e.fill));
  if (hasBorder(el.type)) sections.push(section('Border',
    row('Width', num(el.border.width, { min: 0, max: 40 }, v => apply(e => e.border.width = v))),
    row('Style', select(['solid', 'dashed', 'dotted'], el.border.style, v => apply(e => e.border.style = v))),
    row('Color', color(el.border.color, v => apply(e => e.border.color = v))),
    el.type !== 'ellipse' && el.type !== 'triangle'
      ? row('Corners', num(el.border.radius, { min: 0, max: 300 }, v => apply(e => e.border.radius = v)))
      : null,
  ));

  sections.push(shadowSection('Shadow', el.shadow, apply, e => e.shadow, true));

  if (isTextType(el.type)) {
    const t = el.text;
    sections.push(section('Text',
      row('Font', select(GOOGLE_FONTS, t.fontFamily, v => { ensureFontLoaded(v); apply(e => e.text.fontFamily = v); })),
      row('Size', num(t.fontSize, { min: 8, max: 220 }, v => apply(e => e.text.fontSize = v))),
      row('Weight', select([['400', 'Regular'], ['500', 'Medium'], ['600', 'Semi-bold'], ['700', 'Bold'], ['800', 'Extra-bold']],
        String(t.fontWeight), v => apply(e => e.text.fontWeight = +v))),
      row('Style', segmented([['normal', 'Aa'], ['italic', 'Aa', 'Italic']], t.fontStyle, v => apply(e => e.text.fontStyle = v))),
      row('Color', color(t.color, v => apply(e => e.text.color = v))),
      row('Align', segmented([['left', '⇤'], ['center', '↔'], ['right', '⇥']], t.align, v => apply(e => e.text.align = v))),
      row('Line height', num(t.lineHeight, { min: 0.8, max: 3, step: 0.1 }, v => apply(e => e.text.lineHeight = v))),
      row('Letter spacing', num(t.letterSpacing, { min: -5, max: 30, step: 0.5 }, v => apply(e => e.text.letterSpacing = v))),
      shadowSection('Text shadow', t.shadow, apply, e => e.text.shadow, false),
    ));
  }

  if (el.type === 'image') {
    sections.push(section('Image',
      row('Crop', segmented([['cover', 'Fill', 'Crop to fill the frame'], ['contain', 'Fit', 'Show the whole image'], ['fill', 'Stretch']],
        el.objectFit, v => apply(e => e.objectFit = v))),
      row('', button('Replace image…', () => emit('image-replace-request', el.id))),
    ));
  }

  if (canHaveLink(el.type)) sections.push(linkSection(el));

  sections.push(section('Arrange',
    h('div', { class: 'btn-grid' },
      button('Bring forward', () => canvas.reorderSelection('forward')),
      button('Send backward', () => canvas.reorderSelection('backward')),
      button('To front', () => canvas.reorderSelection('front')),
      button('To back', () => canvas.reorderSelection('back')),
      button('Duplicate', () => canvas.duplicateSelection()),
      button(el.locked ? 'Unlock' : 'Lock', () => apply(e => e.locked = !e.locked)),
      button('Delete', () => canvas.deleteSelection(), 'danger'),
    )));
  return sections;
}

function fillSection(title, fill, applyFn, getFill) {
  const body = h('div');
  const renderBody = () => {
    body.textContent = '';
    if (fill.kind === 'solid') {
      body.append(row('Color', color(fill.color, v => applyFn(e => getFill(e).color = v))));
    } else if (fill.kind === 'gradient') {
      const g = fill.gradient;
      body.append(
        row('From', color(g.stops[0].color, v => applyFn(e => getFill(e).gradient.stops[0].color = v))),
        row('To', color(g.stops[g.stops.length - 1].color, v => applyFn(e => {
          const st = getFill(e).gradient.stops;
          st[st.length - 1].color = v;
        }))),
        row('Angle', range(g.angle, 0, 360, 1, v => applyFn(e => getFill(e).gradient.angle = v))),
      );
    }
  };
  renderBody();
  return section(title,
    row('', segmented([['solid', 'Color'], ['gradient', 'Gradient'], ['none', 'None']], fill.kind,
      v => { applyFn(e => getFill(e).kind = v); fill.kind = v; renderBody(); })),
    body);
}

function shadowSection(title, shadow, applyFn, getShadow, withSpread) {
  const body = h('div');
  const renderBody = () => {
    body.textContent = '';
    if (!shadow.enabled) return;
    body.append(
      row('Across', range(shadow.x, -60, 60, 1, v => applyFn(e => getShadow(e).x = v))),
      row('Down', range(shadow.y, -60, 60, 1, v => applyFn(e => getShadow(e).y = v))),
      row('Blur', range(shadow.blur, 0, 120, 1, v => applyFn(e => getShadow(e).blur = v))),
      withSpread ? row('Spread', range(shadow.spread, -40, 60, 1, v => applyFn(e => getShadow(e).spread = v))) : null,
      row('Color', color(shadow.color, v => applyFn(e => getShadow(e).color = v))),
      row('Strength', range(shadow.alpha, 0, 1, 0.01, v => applyFn(e => getShadow(e).alpha = v))),
    );
  };
  renderBody();
  return section(title,
    row('', checkbox('Show shadow', shadow.enabled,
      v => { applyFn(e => getShadow(e).enabled = v); shadow.enabled = v; renderBody(); })),
    body);
}

function linkSection(el) {
  const project = state.getProject();
  const body = h('div');
  const link = el.link;
  const renderBody = () => {
    body.textContent = '';
    if (link.kind === 'page') {
      body.append(row('Go to', select(
        project.pages.map(p => [p.id, p.name]),
        link.pageId || project.pages[0].id,
        v => apply(e => { e.link.pageId = v; }))));
      if (!link.pageId) apply(e => { e.link.pageId = project.pages[0].id; });
    } else if (link.kind === 'url') {
      body.append(
        row('Address', h('input', {
          type: 'text', value: link.url, placeholder: 'https://example.com',
          oninput: e => apply(x => x.link.url = e.target.value),
          onchange: endGesture,
        })),
        row('', checkbox('Open in a new tab', link.newTab, v => apply(e => e.link.newTab = v))),
      );
    }
  };
  renderBody();
  return section('Link',
    row('', segmented([['none', 'None'], ['page', 'Page'], ['url', 'Web address']], link.kind,
      v => { apply(e => e.link.kind = v); link.kind = v; renderBody(); })),
    body);
}

function multiSettings(els) {
  return [
    section(`${els.length} items selected`,
      h('p', { class: 'insp-hint' }, 'Drag to move them together, or use the arrange tools below.'),
      h('div', { class: 'btn-grid' },
        button('Bring forward', () => canvas.reorderSelection('forward')),
        button('Send backward', () => canvas.reorderSelection('backward')),
        button('Duplicate', () => canvas.duplicateSelection()),
        button('Delete', () => canvas.deleteSelection(), 'danger'),
      )),
  ];
}

function pageSettings() {
  const project = state.getProject();
  const page = state.getActivePage();
  const isFirst = project.pages[0].id === page.id;
  return [
    h('p', { class: 'insp-hint' }, 'Click anything on the page to style it. Nothing selected, so here are your page settings.'),
    section('Site',
      row('Site title', h('input', {
        type: 'text', value: project.meta.title,
        oninput: e => { state.pushSnapshotOnce(); state.mutate(p => p.meta.title = e.target.value); },
        onchange: endGesture,
      }))),
    section('This page',
      row('Name', h('input', {
        type: 'text', value: page.name,
        oninput: e => applyPage(pg => pg.name = e.target.value),
        onchange: () => { endGesture(); emit('pages-ui-refresh'); },
      })),
      row('File name', isFirst
        ? h('input', { type: 'text', value: 'index', disabled: true, title: 'Your first page is always the home page (index.html)' })
        : h('input', {
            type: 'text', value: page.slug,
            oninput: e => applyPage(pg => pg.slug = state.slugify(e.target.value)),
            onchange: endGesture,
          })),
      row('Page length', num(page.height, { min: 400, max: 20000, step: 50 }, v => applyPage(pg => pg.height = v))),
    ),
    fillSection('Page background', page.background, fn => applyPage(fn), pg => pg.background),
  ];
}
