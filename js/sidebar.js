// Left sidebar: element palette, image library, pages manager.
import { on, emit } from './bus.js';
import * as state from './state.js';
import * as canvas from './canvas.js';
import { ELEMENT_TYPES } from './elements.js';
import { addImageFromFile, placementSize } from './assets.js';

let panels = {};

export function initSidebar() {
  panels = {
    elements: document.getElementById('panel-elements'),
    images: document.getElementById('panel-images'),
    pages: document.getElementById('panel-pages'),
  };

  const tabs = document.getElementById('sidebar-tabs');
  tabs.addEventListener('click', e => {
    const btn = e.target.closest('button[data-tab]');
    if (!btn) return;
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
    for (const [name, panel] of Object.entries(panels)) {
      panel.classList.toggle('active', name === btn.dataset.tab);
    }
  });

  renderElementsPanel();
  renderImagesPanel();
  renderPagesPanel();

  on('project-changed', renderImagesPanel);
  on('project-replaced', () => { renderImagesPanel(); renderPagesPanel(); });
  on('page-changed', renderPagesPanel);
  on('pages-ui-refresh', renderPagesPanel);

  // Image replace flow (from inspector button or double-clicking an image).
  const fileInput = document.getElementById('image-file-input');
  let replaceTargetId = null;
  on('image-replace-request', elementId => { replaceTargetId = elementId; fileInput.click(); });

  fileInput.addEventListener('change', async () => {
    const files = [...fileInput.files];
    fileInput.value = '';
    for (const file of files) {
      try {
        const { id, w, h } = await addImageFromFile(file);
        if (replaceTargetId) {
          const el = state.findElement(replaceTargetId);
          if (el) {
            state.pushSnapshot();
            state.mutate(() => { el.assetId = id; });
          }
          replaceTargetId = null;
        } else {
          const asset = state.getProject().assets[id];
          canvas.addImageElement(id, null, placementSize({ ...asset, w, h }));
        }
      } catch (err) {
        alert(err.message);
      }
    }
  });
}

export function requestImageUpload() {
  document.getElementById('image-file-input').click();
}

// ---------- elements palette ----------

function renderElementsPanel() {
  const panel = panels.elements;
  panel.innerHTML = '<p class="panel-hint">Click a tile to add it to your page, or drag it exactly where you want it.</p>';
  const grid = document.createElement('div');
  grid.className = 'element-grid';
  for (const t of ELEMENT_TYPES) {
    const tile = document.createElement('button');
    tile.className = 'element-tile';
    tile.draggable = true;
    tile.title = `Add a ${t.label.toLowerCase()}`;
    tile.innerHTML = `<span class="tile-icon">${t.icon}</span><span class="tile-label">${t.label}</span>`;
    tile.addEventListener('click', () => {
      if (t.type === 'image') requestImageUpload();
      else canvas.addElement(t.type);
    });
    tile.addEventListener('dragstart', e => {
      e.dataTransfer.setData('application/x-pc-element', t.type);
      e.dataTransfer.effectAllowed = 'copy';
    });
    grid.appendChild(tile);
  }
  panel.appendChild(grid);
}

// ---------- image library ----------

function renderImagesPanel() {
  const panel = panels.images;
  const assets = Object.entries(state.getProject().assets);
  panel.innerHTML = '';

  const upload = document.createElement('button');
  upload.className = 'upload-btn';
  upload.textContent = '⬆ Upload images';
  upload.title = 'Add pictures from your computer';
  upload.addEventListener('click', requestImageUpload);
  panel.appendChild(upload);

  const drop = document.createElement('div');
  drop.className = 'dropzone';
  drop.textContent = 'or drop image files here';
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', async e => {
    e.preventDefault();
    drop.classList.remove('over');
    for (const file of e.dataTransfer.files) {
      if (!file.type.startsWith('image/')) continue;
      try {
        const { id, w, h } = await addImageFromFile(file);
        canvas.addImageElement(id, null, placementSize({ w, h }));
      } catch (err) { alert(err.message); }
    }
  });
  panel.appendChild(drop);

  if (assets.length) {
    const hint = document.createElement('p');
    hint.className = 'panel-hint';
    hint.textContent = 'Click a picture to add it to the page.';
    panel.appendChild(hint);
  }
  const grid = document.createElement('div');
  grid.className = 'image-grid';
  for (const [id, asset] of assets) {
    const tile = document.createElement('button');
    tile.className = 'image-tile';
    tile.title = asset.name;
    tile.draggable = true;
    const img = document.createElement('img');
    img.src = asset.dataUrl;
    img.alt = asset.name;
    tile.appendChild(img);
    tile.addEventListener('click', () => canvas.addImageElement(id, null, placementSize(asset)));
    tile.addEventListener('dragstart', e => {
      e.dataTransfer.setData('application/x-pc-asset', id);
      e.dataTransfer.effectAllowed = 'copy';
    });
    grid.appendChild(tile);
  }
  panel.appendChild(grid);
}

// ---------- pages manager ----------

function renderPagesPanel() {
  const panel = panels.pages;
  const project = state.getProject();
  const activeId = state.getActivePageId();
  panel.innerHTML = '<p class="panel-hint">Every page becomes its own .html file. Your first page is the home page.</p>';

  const list = document.createElement('div');
  list.className = 'page-list';
  project.pages.forEach((page, i) => {
    const item = document.createElement('div');
    item.className = 'page-item' + (page.id === activeId ? ' active' : '');
    const name = document.createElement('button');
    name.className = 'page-name';
    name.textContent = page.name;
    name.title = i === 0 ? 'Home page (index.html)' : `${page.slug}.html`;
    name.addEventListener('click', () => state.setActivePage(page.id));
    item.appendChild(name);
    if (i === 0) {
      const badge = document.createElement('span');
      badge.className = 'page-badge';
      badge.textContent = 'home';
      item.appendChild(badge);
    }

    const actions = document.createElement('div');
    actions.className = 'page-actions';
    const mkBtn = (label, title, fn, disabled) => {
      const b = document.createElement('button');
      b.textContent = label; b.title = title; b.disabled = !!disabled;
      b.addEventListener('click', fn);
      actions.appendChild(b);
    };
    mkBtn('↑', 'Move up', () => movePage(i, -1), i === 0);
    mkBtn('↓', 'Move down', () => movePage(i, 1), i === project.pages.length - 1);
    mkBtn('⧉', 'Duplicate page', () => duplicatePage(page));
    mkBtn('✕', 'Delete page', () => deletePage(page), project.pages.length === 1);
    item.appendChild(actions);
    list.appendChild(item);
  });
  panel.appendChild(list);

  const add = document.createElement('button');
  add.className = 'upload-btn';
  add.textContent = '+ Add page';
  add.addEventListener('click', () => {
    const name = prompt('Name for the new page (e.g. About, Contact):', 'About');
    if (!name) return;
    state.pushSnapshot();
    const page = state.createPage(name.trim());
    ensureUniqueSlug(page);
    state.mutate(p => p.pages.push(page));
    state.setActivePage(page.id);
    renderPagesPanel();
  });
  panel.appendChild(add);

  const tip = document.createElement('p');
  tip.className = 'panel-hint';
  tip.textContent = 'Tip: select a button or text, then use the Link section to connect pages together.';
  panel.appendChild(tip);
}

function ensureUniqueSlug(page) {
  const taken = new Set(state.getProject().pages.map(p => p.slug));
  let slug = page.slug, n = 2;
  while (taken.has(slug) || slug === 'index') slug = page.slug + '-' + n++;
  page.slug = slug;
}

function movePage(i, delta) {
  state.pushSnapshot();
  state.mutate(p => {
    const [pg] = p.pages.splice(i, 1);
    p.pages.splice(i + delta, 0, pg);
  });
  renderPagesPanel();
  emit('pages-changed');
}

function duplicatePage(page) {
  state.pushSnapshot();
  const copy = structuredClone(page);
  copy.id = state.newId('pg');
  copy.name = page.name + ' copy';
  copy.slug = state.slugify(copy.name);
  copy.elements.forEach(el => el.id = state.newId('el'));
  ensureUniqueSlug(copy);
  state.mutate(p => p.pages.push(copy));
  state.setActivePage(copy.id);
}

function deletePage(page) {
  if (!confirm(`Delete the page “${page.name}” and everything on it?`)) return;
  state.pushSnapshot();
  state.mutate(p => { p.pages = p.pages.filter(pg => pg.id !== page.id); });
  state.setActivePage(state.getProject().pages[0].id);
  renderPagesPanel();
}
