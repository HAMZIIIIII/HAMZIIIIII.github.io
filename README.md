# Ahmed Mansour · growth engine

Live: https://hamziiiiii.github.io (Arabic: /ar/). Static files, no build step. Serve the folder over HTTP to preview (the portrait particles need it; `file://` blocks reading the photo's pixels).

## Files

| Path | What |
|---|---|
| `index.html`, `ar/index.html` | The two language versions. Copy lives here; the engine reads labels from the `#i18n` block |
| `engine.js` | The WebGL scene (points and lines, no libraries), scroll camera, sound, loader |
| `site.css` | Brand tokens from `content_hq/brand.md`, mobile first |
| `work/clinicflow/`, `ar/work/clinicflow/` | Case study pages (plain HTML, for search and AI answers) |
| `assets/ahmed.webp` | Cutout portrait. The hero particles are sampled from it |
| `assets/oya.webp` | ownyourautomation.com capture for the Attention stage (doctor and clinic names hidden) |
| `cv/ahmed-mansour-cv.pdf`, `og.jpg` | Rendered from `OAIS/scrollcraft/builds/ahmed-site/src` by `tools/render.mjs` |
| `robots.txt`, `sitemap.xml`, `llms.txt` | Search and AI crawlers |

## When facts change

- ClinicFlow figures appear in both `index.html` files (cards, FAQ, JSON-LD), both case pages, `llms.txt` and the CV source. `REPLIES` in `engine.js` is the number of dots in the sphere: keep it equal to the published reply count.
- Re-render the CV and share image from the build folder: `node tools/render.mjs`.
- Bump `dateModified` (JSON-LD), `lastmod` (sitemap) and the "Updated" line.
