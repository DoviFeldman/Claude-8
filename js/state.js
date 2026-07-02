// Project store: schema, mutations, snapshot undo/redo, IndexedDB autosave,
// project JSON import/export.
import { emit } from './bus.js';

export const CANVAS_WIDTH = 1200;

let project = null;
let activePageId = null;

const history = { past: [], future: [] };
const HISTORY_LIMIT = 100;
let gestureSnapshotTaken = false;

export function newId(prefix) {
  return prefix + '_' + Math.random().toString(36).slice(2, 8);
}

export function createProject() {
  return {
    version: 1,
    meta: { title: 'My Site' },
    settings: { canvasWidth: CANVAS_WIDTH },
    pages: [createPage('Home', 'index')],
    assets: {},
  };
}

export function createPage(name, slug) {
  return {
    id: newId('pg'),
    name,
    slug: slug || slugify(name),
    height: 1600,
    background: { kind: 'solid', color: '#ffffff', gradient: defaultGradient() },
    elements: [],
  };
}

export function defaultGradient() {
  return { angle: 135, stops: [{ color: '#6366f1', at: 0 }, { color: '#ec4899', at: 100 }] };
}

export function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'page';
}

// ---------- access ----------

export function getProject() { return project; }

export function setProject(p, { resetHistory = true } = {}) {
  project = p;
  if (resetHistory) { history.past = []; history.future = []; }
  if (!project.pages.some(pg => pg.id === activePageId)) activePageId = project.pages[0].id;
  emit('project-replaced');
  emit('project-changed');
  emit('history-changed');
  scheduleAutosave();
}

export function getActivePage() {
  return project.pages.find(p => p.id === activePageId) || project.pages[0];
}

export function getActivePageId() { return getActivePage().id; }

export function setActivePage(id) {
  if (id === activePageId) return;
  activePageId = id;
  emit('page-changed');
}

export function findElement(id) {
  for (const page of project.pages) {
    const el = page.elements.find(e => e.id === id);
    if (el) return el;
  }
  return null;
}

// ---------- mutation + undo/redo ----------

// All model changes go through mutate() so listeners and autosave stay in sync.
export function mutate(fn) {
  fn(project);
  emit('project-changed');
  scheduleAutosave();
}

function snapshot() {
  // Assets are append-only and can be huge (data URLs), so they are shared by
  // reference across history entries rather than cloned.
  return {
    meta: structuredClone(project.meta),
    settings: structuredClone(project.settings),
    pages: structuredClone(project.pages),
    activePageId,
  };
}

// Call at the START of a user gesture (pointer-down, first input event) so one
// gesture = one undo step.
export function pushSnapshot() {
  history.past.push(snapshot());
  if (history.past.length > HISTORY_LIMIT) history.past.shift();
  history.future = [];
  emit('history-changed');
}

// Inspector inputs fire many 'input' events per drag; take only one snapshot
// until endGesture() is called (on 'change').
export function pushSnapshotOnce() {
  if (gestureSnapshotTaken) return;
  gestureSnapshotTaken = true;
  pushSnapshot();
}

export function endGesture() { gestureSnapshotTaken = false; }

function applySnapshot(s) {
  project.meta = s.meta;
  project.settings = s.settings;
  project.pages = s.pages;
  activePageId = s.activePageId;
  emit('project-replaced');
  emit('project-changed');
  emit('history-changed');
  scheduleAutosave();
}

export function undo() {
  if (!history.past.length) return;
  history.future.push(snapshot());
  applySnapshot(history.past.pop());
}

export function redo() {
  if (!history.future.length) return;
  history.past.push(snapshot());
  applySnapshot(history.future.pop());
}

export function canUndo() { return history.past.length > 0; }
export function canRedo() { return history.future.length > 0; }

// ---------- persistence (IndexedDB) ----------

const DB_NAME = 'pagecraft';
const STORE = 'projects';
let db = null;
let autosaveTimer = null;
let savePending = false;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function initPersistence() {
  try {
    db = await openDb();
    return await idbGet('current');
  } catch (err) {
    console.warn('Autosave unavailable:', err);
    return null;
  }
}

function idbGet(key) {
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

function scheduleAutosave() {
  savePending = true;
  emit('save-state', 'pending');
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(saveNow, 800);
}

export async function saveNow() {
  if (!db || !project) return;
  try {
    await idbPut('current', structuredClone(project));
    savePending = false;
    emit('save-state', 'saved');
  } catch (err) {
    console.warn('Autosave failed:', err);
    emit('save-state', 'error');
  }
}

export function hasPendingSave() { return savePending; }

// ---------- project file import/export ----------

export function exportProjectJson() {
  return JSON.stringify(project, null, 2);
}

export function importProjectJson(text) {
  const p = JSON.parse(text);
  if (!p || p.version !== 1 || !Array.isArray(p.pages) || !p.pages.length) {
    throw new Error('Not a valid PageCraft project file.');
  }
  p.assets ||= {};
  setProject(p);
}
