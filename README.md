# PageCraft — drag-and-drop website builder

Design a real website the way you'd design in Canva — drag things around, style them,
and press **Export**. You get plain HTML, CSS and JavaScript that works anywhere,
including free hosting on GitHub Pages.

No sign-up, no build tools, no lock-in. Your design is saved automatically in your
browser, and the exported website has **zero** dependency on this tool.

## Using the builder

**Easiest:** host this repository on GitHub Pages (see below) and open the URL.

**On your own computer:** the builder needs to be served over HTTP (browsers block
some features when opening the file directly). From this folder run:

```bash
python3 -m http.server 8080
```

then open <http://localhost:8080> in your browser.

### The basics

- **Add things** from the *Elements* tab on the left — click a tile, or drag it where you want it.
- **Move & resize** anything by dragging it or its corner handles. Magenta lines appear when things line up. The circle above a selected item rotates it.
- **Double-click text** to edit it. Double-click an image to swap the picture.
- **Style** the selected item with the panel on the right: colors, gradients, borders, shadows, blend modes, fonts, links…
- **Pages** tab: add pages (About, Contact, …), then select any button or text and use the **Link** section to connect them.
- **Undo** anything with `Ctrl+Z` (or `⌘Z`). Arrow keys nudge, `Ctrl+D` duplicates, `Delete` deletes.
- **Preview** shows exactly what visitors will see, including how it scales on a phone.
- **Save file / Open** downloads your whole project (including images) as one file you can back up or move to another computer. Autosave also keeps your work in this browser.

## Publishing your website (GitHub Pages, free)

1. In the builder, click **⬇ Export website**. A ZIP file downloads.
2. **Unzip it.** Inside are `index.html`, one `.html` file per page, `style.css`, `script.js` and your images in `assets/`.
3. On [github.com](https://github.com), click **＋ → New repository**. Name it anything
   (for a personal site, name it `yourusername.github.io`). Keep it **Public**.
4. On the new repository page choose **uploading an existing file**, drag in
   **everything from the unzipped folder** (not the folder itself), and press **Commit changes**.
5. Go to **Settings → Pages**, and under *Build and deployment* choose
   **Deploy from a branch**, branch `main`, folder `/ (root)`. Save.
6. Wait a minute, refresh the Pages settings page, and your site's address appears at the top.

To update your site later: make changes in the builder, export again, and upload the
new files over the old ones.

## What's in this repository

| Path | What it is |
|---|---|
| `index.html`, `css/`, `js/` | The builder itself — vanilla JS, no build step |
| `js/elements.js` | Single source of truth for rendering: the editor canvas and the exporter share it, so the export matches the design exactly |
| `js/export.js` | Turns your design into static HTML/CSS/JS and zips it |
| `templates/starter.js` | The 3-page starter site you see on first launch |
| `vendor/jszip.min.js` | [JSZip](https://stuk.github.io/jszip/) (MIT), the only third-party code |

Projects autosave to your browser's IndexedDB. Exported sites are fully static:
fixed 1200px design width, scaled down proportionally on smaller screens.
