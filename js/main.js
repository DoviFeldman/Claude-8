// Bootstrap: load the project, wire up the toolbar, keyboard shortcuts, and
// all the panels.
import { on } from './bus.js';
import * as state from './state.js';
import * as canvas from './canvas.js';
import { initInspector } from './inspector.js';
import { initSidebar } from './sidebar.js';
import { exportZip, downloadBlob } from './export.js';
import { openPreview } from './preview.js';
import { buildStarterProject } from '../templates/starter.js';

const $ = id => document.getElementById(id);

async function boot() {
  const saved = await state.initPersistence();
  state.setProject(saved || buildStarterProject());

  canvas.initCanvas();
  initSidebar();
  initInspector();
  wireToolbar();
  wireKeyboard();
  updatePageSwitcher();
  updateHistoryButtons();

  on('project-changed', updatePageSwitcher);
  on('project-replaced', updatePageSwitcher);
  on('page-changed', updatePageSwitcher);
  on('history-changed', updateHistoryButtons);
  on('zoom-changed', z => { $('zoom-level').textContent = Math.round(z * 100) + '%'; });
  on('save-state', s => {
    $('save-indicator').textContent = s === 'saved' ? 'Saved ✓' : s === 'pending' ? 'Saving…' : 'Autosave off';
  });

  window.addEventListener('beforeunload', e => {
    if (state.hasPendingSave()) { state.saveNow(); e.preventDefault(); }
  });

  // Debug/testing hook.
  window.__pc = {
    getProject: state.getProject,
    setProject: state.setProject,
    getSelection: canvas.getSelection,
    getZoom: canvas.getZoom,
  };
}

function wireToolbar() {
  $('btn-undo').addEventListener('click', () => state.undo());
  $('btn-redo').addEventListener('click', () => state.redo());
  $('btn-zoom-in').addEventListener('click', () => canvas.setZoom(canvas.getZoom() * 1.2));
  $('btn-zoom-out').addEventListener('click', () => canvas.setZoom(canvas.getZoom() / 1.2));
  $('btn-zoom-fit').addEventListener('click', () => canvas.zoomToFit());
  $('btn-preview').addEventListener('click', openPreview);

  $('page-switcher').addEventListener('change', e => state.setActivePage(e.target.value));

  $('btn-save').addEventListener('click', () => {
    const name = slugForFile(state.getProject().meta.title) + '.pagecraft.json';
    downloadBlob(new Blob([state.exportProjectJson()], { type: 'application/json' }), name);
  });

  $('btn-open').addEventListener('click', () => $('open-file-input').click());
  $('open-file-input').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      state.importProjectJson(await file.text());
    } catch (err) {
      alert('Could not open that file: ' + err.message);
    }
  });

  $('btn-new').addEventListener('click', () => {
    if (!confirm('Start a new blank site? Your current site stays saved only if you download it first (Save file).')) return;
    state.setProject(state.createProject());
  });

  $('btn-export').addEventListener('click', doExport);
}

async function doExport() {
  const btn = $('btn-export');
  btn.disabled = true;
  btn.textContent = 'Exporting…';
  try {
    const project = state.getProject();
    const blob = await exportZip(project);
    downloadBlob(blob, slugForFile(project.meta.title) + '.zip');
    showExportModal();
  } catch (err) {
    alert('Export failed: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = '&#11015; Export website';
  }
}

function slugForFile(title) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'my-site';
}

function showExportModal() {
  const modal = document.createElement('div');
  modal.className = 'export-modal';
  modal.innerHTML = `
    <div class="export-card">
      <h2>🎉 Your website is downloading</h2>
      <p>The ZIP file has everything your site needs — HTML, CSS, JavaScript and your images.</p>
      <ol>
        <li><strong>Unzip</strong> the downloaded file.</li>
        <li>On GitHub, create a repository (or open your Pages repo) and <strong>upload all the files</strong> from the unzipped folder.</li>
        <li>In the repository settings, turn on <strong>Pages</strong> → deploy from the main branch.</li>
      </ol>
      <p>A few moments later your site is live. The full walkthrough is in the README.</p>
      <button class="tb-btn tb-primary">Got it</button>
    </div>`;
  modal.addEventListener('click', e => {
    if (e.target === modal || e.target.tagName === 'BUTTON') modal.remove();
  });
  document.getElementById('modal-root').appendChild(modal);
}

function updatePageSwitcher() {
  const sel = $('page-switcher');
  const project = state.getProject();
  const activeId = state.getActivePageId();
  sel.textContent = '';
  for (const page of project.pages) {
    const opt = document.createElement('option');
    opt.value = page.id;
    opt.textContent = page.name;
    opt.selected = page.id === activeId;
    sel.appendChild(opt);
  }
}

function updateHistoryButtons() {
  $('btn-undo').disabled = !state.canUndo();
  $('btn-redo').disabled = !state.canRedo();
}

function wireKeyboard() {
  window.addEventListener('keydown', e => {
    const t = e.target;
    if (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;

    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.shiftKey ? state.redo() : state.undo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); state.redo(); return; }
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); canvas.duplicateSelection(); return; }
    if (mod && e.key === ']') { e.preventDefault(); canvas.reorderSelection(e.shiftKey ? 'front' : 'forward'); return; }
    if (mod && e.key === '[') { e.preventDefault(); canvas.reorderSelection(e.shiftKey ? 'back' : 'backward'); return; }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (canvas.getSelection().length) { e.preventDefault(); canvas.deleteSelection(); }
      return;
    }
    if (e.key === 'Escape') { canvas.setSelection([]); return; }

    const step = e.shiftKey ? 10 : 1;
    const nudges = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (nudges[e.key] && canvas.getSelection().length) {
      e.preventDefault();
      canvas.nudgeSelection(...nudges[e.key]);
    }
  });
  window.addEventListener('keyup', e => {
    if (e.key.startsWith('Arrow')) state.endGesture();
  });
}

boot();
