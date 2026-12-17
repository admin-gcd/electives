"""Build the page from data/courses.json and an image manifest.
Run from the repo root:
  python3 scripts/build.py                          -> index.html, using images/manifest.json
  python3 scripts/build.py _site/images/manifest.json _site/index.html   (what the GitHub build does)"""
import json, re, sys
from html import escape as e

MANIFEST = sys.argv[1] if len(sys.argv) > 1 else 'images/manifest.json'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'index.html'
data = json.load(open('data/courses.json'))
images = json.load(open(MANIFEST))

INTRO = data.get('intro') or ('The Graduate Communications Design department opens its courses to graduate students across Pratt. '
                              'Each semester, studios and electives from the MFA in Communications Design and the MS in Packaging, '
                              'Identities and Systems Design welcome students from every school of the Institute.')
QUESTIONS = data.get('questions') or 'Ask us about prerequisites, sections or how to register from another program.'
PAUSE = ('<svg class="i-pause" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="2" y="1" width="3.5" height="12" rx="1" fill="currentColor"/>'
         '<rect x="8.5" y="1" width="3.5" height="12" rx="1" fill="currentColor"/></svg>'
         '<svg class="i-play" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5v11l9.5-5.5z" fill="currentColor"/></svg>')

ICON_EXT = ('<svg class="icon-ext" width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">'
            '<circle cx="13" cy="13" r="13" fill="#D9D9D9"/>'
            '<path d="M8.82881 19.0283L7.77881 17.9783L16.4788 9.27832H11.5288V7.77832H19.0288V15.2783H17.5288V10.3283L8.82881 19.0283Z" fill="#383838"/></svg>')
ARROW_L = ('<svg width="20" height="15" viewBox="0 0 20 15" aria-hidden="true"><path d="M19 7.5H1.5M7.5 1.5l-6 6 6 6" fill="none" '
           'stroke="#383838" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>')
ARROW_R = ('<svg width="20" height="15" viewBox="0 0 20 15" aria-hidden="true"><path d="M1 7.5h17.5M12.5 1.5l6 6-6 6" fill="none" '
           'stroke="#383838" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>')
CHEVRON = ('<svg class="chev" width="16" height="10" viewBox="0 0 16 10" aria-hidden="true"><path d="M1.5 1.5l6.5 6.5 6.5-6.5" fill="none" '
           'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>')


def slugify(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def label(c):
    prefix, num = c['number'].split(' ', 1)
    if c['section']:
        num = f"{num}-{c['section']}"
    return prefix, num


arcs = [a for a in data['arcs'] if any(c['arc'] == a for c in data['courses'])]
by_arc = {a: [c for c in data['courses'] if c['arc'] == a] for a in arcs}


def dock_list():
    cols = []
    for a in arcs:
        items = ''.join(
            f'<li><a href="#{c["slug"]}">{e(c["title"])}</a></li>'
            for c in by_arc[a])
        cols.append(
            f'<div class="dock-arc"><button class="dock-arc-head" type="button" aria-expanded="false">'
            f'<span>{e(a)}</span>{CHEVRON}</button><ul>{items}</ul></div>')
    return '<div class="dock-grid">' + ''.join(cols) + '</div>'


def gallery(c):
    imgs = images.get(c['slug'], [])
    if not imgs:
        return ''
    def slide(n, i):
        alt = e(("Student work by " + i["credit"]) if i.get("credit") else "Student work from " + c["title"])
        bg = i.get("bg", "#eeeeee")
        if i.get('kind') == 'video':
            return (f'<figure class="slide is-video" style="background:{bg}">'
                    f'<video src="{i["src"]}" poster="{i["poster"]}" width="{i["w"]}" height="{i["h"]}" '
                    f'muted loop playsinline preload="none" aria-label="{alt} (animation)"></video>'
                    f'<button class="vid-toggle" type="button" aria-label="Pause animation">{PAUSE}</button></figure>')
        return (f'<figure class="slide" style="background:{bg}"><img src="{i["src"]}" width="{i["w"]}" height="{i["h"]}" '
                f'alt="{alt}" loading="{"eager" if n == 0 else "lazy"}" decoding="async"></figure>')
    slides = ''.join(slide(n, i) for n, i in enumerate(imgs))
    controls = ''
    if len(imgs) > 1:
        controls = (f'<button class="gal-btn prev" type="button" aria-label="Previous image" disabled>{ARROW_L}</button>'
                    f'<button class="gal-btn next" type="button" aria-label="Next image">{ARROW_R}</button>')
    return (f'<div class="gallery" role="region" aria-label="Student work, {e(c["title"])}">'
            f'<div class="gal-track" tabindex="0">{slides}</div>{controls}</div>')


def links(c):
    out = [f'<a class="ext" href="{e(c["catalog"])}" target="_blank" rel="noopener">Pratt Catalog{ICON_EXT}</a>']
    if c.get('website'):
        out.append(f'<a class="ext" href="{e(c["website"])}" target="_blank" rel="noopener">Course Website{ICON_EXT}</a>')
    if c.get('press'):
        out.append(f'<a class="ext" href="{e(c["press"])}" target="_blank" rel="noopener">Press{ICON_EXT}</a>')
    return '<div class="links">' + ''.join(out) + '</div>'


def course(c):
    p, n = label(c)
    desc = ''.join(f'<p class="desc">{e(x.strip())}</p>' for x in c['description'].split('\n\n') if x.strip())
    lead = f'<p class="lead">{e(c["lead"])}</p>' if c.get('lead') else ''
    return (f'<article class="course" id="{c["slug"]}">'
            f'<hr class="rule">'
            f'<p class="course-label"><span>{e(p)}</span> <span>{e(n)}</span></p>'
            f'<h3 class="course-title">{e(c["title"])}</h3>'
            f'{lead}{gallery(c)}{desc}{links(c)}</article>')


sections = ''.join(
    f'<section class="arc" id="arc-{slugify(a)}" data-arc="{e(a)}">'
    f'<h2 class="sr-only">{e(a)}</h2>{"".join(course(c) for c in by_arc[a])}</section>'
    for a in arcs)

# masthead: an overlapping collage drawn from every course folder, a few images from each in turn
def collage(seed):
    import random
    rnd = random.Random(seed)
    queues = [list(images[c['slug']]) for c in data['courses'] if images.get(c['slug'])]
    queues = [q for q in queues if q]
    pool = []
    while any(queues):
        for q in queues:
            if q:
                pool.append(q.pop(0))
    if not pool:
        return ''
    W, H = 1440, 420                       # design canvas, scaled to the page width
    # three loose rows; pieces within a row barely touch, rows overlap each other
    bands = {'top': -40.0, 'mid': 60.0, 'bottom': 140.0}
    pieces, n = [], 0
    while min(bands.values()) < W + 10:
        band = min(bands, key=bands.get)
        img = pool[n % len(pool)]; n += 1
        r = img['w'] / img['h']
        h = rnd.uniform(170, 250) if rnd.random() < 0.45 else rnd.uniform(120, 170)
        w = h * r
        if w > 330:
            w = 330; h = w / r
        x = bands[band]
        if band == 'top':
            y = rnd.uniform(-80, -10)
        elif band == 'mid':
            y = rnd.uniform(110, 190) - h / 2 + 40
        else:
            y = rnd.uniform(H - h - 10, H - h + 70)
        pieces.append((x, y, w, h, img))
        bands[band] = x + w + rnd.uniform(-10, 80)
    order = list(range(len(pieces))); rnd.shuffle(order)
    out = []
    for z, k in enumerate(order, 1):
        x, y, w, h, img = pieces[k]
        out.append((z, f'<img src="{img.get("poster") or img["src"]}" alt="" loading="eager" decoding="async" '
                       f'style="left:{x / W * 100:.2f}%;top:{y / H * 100:.2f}%;width:{w / W * 100:.2f}%;'
                       f'aspect-ratio:{img["w"]}/{img["h"]};z-index:{z}">'))
    return ''.join(html for _, html in out)


mast_html = collage(data['semester'])

import hashlib
def ver(path):  # changes whenever the file changes, so browsers never mix old and new files
    return hashlib.sha1(open(path, 'rb').read()).hexdigest()[:8]
CSS_V, JS_V = ver('assets/site.css'), ver('assets/site.js')

email = data['email']
page = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GCD Electives · {e(data["semester"])} · Pratt Institute</title>
<meta name="description" content="Graduate Communications Design courses open to graduate students across Pratt Institute, {e(data["semester"])}.">
<meta name="robots" content="noindex">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inclusive+Sans:wght@400;700&display=swap" rel="stylesheet">
<link href="https://api.fontshare.com/v2/css?f[]=general-sans@400,600,700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="assets/site.css?v={CSS_V}">
</head>
<body>
<header class="masthead" aria-hidden="true"><div class="mast-canvas">{mast_html}</div></header>

<div class="dock-float is-hidden" id="dock-float">
  <div class="float-shell">
    <button class="float-head" id="float-head" type="button" aria-expanded="false" aria-controls="float-body">
      <span class="float-labels"><span class="float-label" id="float-label">{e(arcs[0])}</span><span class="float-alt" aria-hidden="true">Continue browsing</span></span>{CHEVRON}
    </button>
    <div class="float-body" id="float-body" inert><div class="float-inner">{dock_list()}</div></div>
  </div>
</div>
<div class="dock-scrim" id="dock-scrim"></div>

<main class="page">
  <section class="intro">
    <h1 class="page-title">GCD Electives</h1>
    <p class="intro-text">{e(INTRO)}</p>
  </section>

  <nav class="dock" id="dock" aria-label="Courses by category">{dock_list()}</nav>

  <section class="semester">
    <h2 class="semester-title">{e(data["semester"])}</h2>
    <h3 class="questions-title">Questions?</h3>
    <div class="questions">
      <p>{e(QUESTIONS)}</p>
      <a class="pill" href="mailto:{e(email)}">drop us a note</a>
    </div>
  </section>

  {sections}

  <footer class="footer">
    <hr class="rule">
    <p>Graduate Communications Design, Pratt Institute · <a href="mailto:{e(email)}">{e(email)}</a> · <a href="https://designfuture.space/">designfuture.space</a></p>
    <p class="fine">Images show student work from the department's courses.</p>
  </footer>
</main>
<script src="assets/site.js?v={JS_V}" defer></script>
</body>
</html>
'''
open(OUT, 'w').write(page)
print(OUT, len(page), 'bytes;', len(data['courses']), 'courses in', len(arcs), 'categories')
