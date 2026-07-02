// Image handling: upload, downscale + re-encode, data URL <-> bytes.
import * as state from './state.js';

const MAX_DIM = 1600;

// Read a File, downscale to MAX_DIM and re-encode (JPEG for photos, PNG kept
// for transparency), store in project.assets. Resolves to the asset id.
export function addImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read ' + file.name));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(file.name + ' is not a supported image.'));
      img.onload = () => {
        try { resolve(storeImage(img, file)); } catch (err) { reject(err); }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function storeImage(img, file) {
  const scale = Math.min(1, MAX_DIM / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(img, 0, 0, w, h);
  const keepPng = file.type === 'image/png' || file.type === 'image/gif' || file.type === 'image/svg+xml';
  const dataUrl = keepPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.86);

  const id = state.newId('as');
  state.mutate(p => {
    p.assets[id] = { name: file.name, mime: keepPng ? 'image/png' : 'image/jpeg', dataUrl, w, h };
  });
  return { id, w, h };
}

// Natural size scaled to fit nicely on the canvas when first placed.
export function placementSize(asset) {
  const maxW = 520, maxH = 420;
  const s = Math.min(1, maxW / (asset.w || maxW), maxH / (asset.h || maxH));
  return { w: Math.round((asset.w || maxW) * s), h: Math.round((asset.h || maxH) * s) };
}

export function dataUrlToUint8Array(dataUrl) {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function assetExtension(asset) {
  return asset.mime === 'image/png' ? 'png' : 'jpg';
}
