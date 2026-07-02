// Preview mode: renders the exact export output into an iframe, with a
// phone/desktop toggle and working page-to-page links.
import * as state from './state.js';
import { pageHtml, buildStylesheet, runtimeJs } from './export.js';

let modal = null;

export function openPreview() {
  const project = state.getProject();
  closePreview();

  modal = document.createElement('div');
  modal.className = 'preview-modal';
  modal.innerHTML = `
    <div class="preview-bar">
      <strong>Preview</strong>
      <span class="preview-hint">This is exactly what your exported website will look like.</span>
      <div class="segmented">
        <button data-device="desktop" class="active" title="How it looks on a computer">Desktop</button>
        <button data-device="phone" title="How it looks on a phone">Phone</button>
      </div>
      <button class="preview-close" title="Back to editing">✕ Close</button>
    </div>
    <div class="preview-body"><iframe title="Site preview"></iframe></div>`;
  document.getElementById('modal-root').appendChild(modal);

  const iframe = modal.querySelector('iframe');
  const body = modal.querySelector('.preview-body');

  modal.querySelector('.preview-close').addEventListener('click', closePreview);
  modal.querySelectorAll('[data-device]').forEach(btn => btn.addEventListener('click', () => {
    modal.querySelectorAll('[data-device]').forEach(b => b.classList.toggle('active', b === btn));
    body.classList.toggle('phone', btn.dataset.device === 'phone');
  }));

  const onMessage = e => {
    if (e.data && e.data.pcNavigate) showPage(e.data.pcNavigate);
  };
  window.addEventListener('message', onMessage);
  modal.dataset.listening = '1';
  modal.addEventListener('pc-close', () => window.removeEventListener('message', onMessage));

  function showPage(pageId) {
    const page = project.pages.find(p => p.id === pageId) || project.pages[0];
    iframe.srcdoc = previewHtml(project, page);
  }
  showPage(state.getActivePageId());
}

export function closePreview() {
  if (!modal) return;
  modal.dispatchEvent(new Event('pc-close'));
  modal.remove();
  modal = null;
}

function previewHtml(project, page) {
  const ctx = {
    mode: 'export',
    assets: project.assets,
    assetSrc: id => project.assets[id]?.dataUrl,
    pageHref: id => '#pc-page:' + id,
  };
  const navScript = `
document.addEventListener('click', function (e) {
  var a = e.target.closest && e.target.closest('a[href^="#pc-page:"]');
  if (!a) return;
  e.preventDefault();
  parent.postMessage({ pcNavigate: a.getAttribute('href').slice(9) }, '*');
});
`;
  return pageHtml(project, page, ctx, {
    inlineCss: buildStylesheet(project),
    inlineJs: runtimeJs() + navScript,
  });
}
