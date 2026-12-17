# GCD Electives

Graduate Communications Design courses open to graduate students across Pratt Institute.
Staging: https://admin-gcd.github.io/electives/ · Final address: electives.designfuture.space

## Updating the site

Everything is edited in the Google Sheet **"Electives site - course data"** (Pratt shared drive ▸ GCD Electives Webpage),
and published with **Electives ▸ Publish site** in the Sheet's menu. The site updates about two minutes later.

- **This semester** tab: one row per course on offer (number, section, title). Everything else comes from the
  **Courses** tab unless a column is filled in on This semester to override it for the semester.
- **Courses** tab: the master list of courses, with category, text, links and images folder.
- **Categories** tab: the categories in the order the site shows them.
- **Settings** tab: semester, contact email, intro and Questions text.
- **Images**: each course's images folder in Drive (GCD Electives Webpage ▸ Images), shown in file-name order
  (01, 02 …). JPG, PNG, HEIC, GIF and MP4 all work; GIFs and videos become silent looping videos.
  Name a file "03 by Jane Doe.jpg" to credit Jane Doe.

## How publishing works

1. The Sheet's script (`apps-script/Code.gs`, pasted into the Sheet under Extensions ▸ Apps Script) reads the Sheet,
   takes web-sized copies of new or changed images from Drive, and makes one commit to this repository:
   `data/courses.json`, `data/media.json` and the files under `media/`.
2. That commit starts the workflow in `.github/workflows/publish.yml`, which runs `scripts/process_media.py`
   (resizes photos, turns GIFs and videos into MP4 with a poster frame, picks each frame's background color)
   and `scripts/build.py` (writes the page), and deploys the result to GitHub Pages.
   Pages must be set to deploy from **GitHub Actions** (repository Settings ▸ Pages ▸ Source).

`assets/site.css` and `assets/site.js` hold the styles and behavior (course dock, galleries, animations).

## Access and keys

- The GitHub organization `admin-gcd` should always have at least two owners.
- The Sheet publishes with a fine-grained GitHub access key, stored in the Sheet's script (Electives ▸ Set GitHub key…).
  It is limited to this repository with **Contents: read and write**, and it expires. When publishing reports that the key
  stopped working, an organization owner makes a new one (GitHub ▸ Settings ▸ Developer settings ▸ Fine-grained tokens,
  resource owner `admin-gcd`, only this repository, Contents read and write) and pastes it with Set GitHub key….

## Working locally

`python3 scripts/process_media.py _site && python3 scripts/build.py _site/images/manifest.json _site/index.html && cp -r assets _site/`
builds the site into `_site/`. Until the first publish from the Sheet, the images in `images/` are used as placeholders.
