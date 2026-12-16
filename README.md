# GCD Electives

Graduate Communications Design courses open to graduate students across Pratt Institute.
Staging: https://admin-gcd.github.io/electives/ · Final address: electives.designfuture.space

## How it's built
- `data/courses.json` — this semester's courses (from the "Electives site - course data" Sheet).
- `images/<course>/01.jpg …` — gallery images, shown in file-name order. `images/manifest.json` lists them.
- `scripts/optimize_images.py` — resizes and compresses images for the web.
- `scripts/build.py` — writes `index.html` from the data and images.
- `assets/site.css`, `assets/site.js` — styles and behavior (course bar, arc menu, galleries).

To rebuild: `python3 scripts/build.py`, then commit `index.html`.
