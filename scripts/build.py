"""Build index.html from data/courses.json and images/manifest.json.
Run from the repo root: python3 scripts/build.py"""
import json, re
from html import escape as e

data = json.load(open('data/courses.json'))
images = json.load(open('images/manifest.json'))

ICON_EXT = ('<svg class="icon-ext" width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">'
            '<circle cx="13" cy="13" r="13" fill="#D9D9D9"/>'
            '<path d="M8.82881 19.0283L7.77881 17.9783L16.4788 9.27832H11.5288V7.77832H19.0288V15.2783H17.5288V10.3283L8.82881 19.0283Z" fill="#383838"/></svg>')
ARROW_L = ('<svg width="20" height="15" viewBox="0 0 20 15" aria-hidden="true"><path d="M19 7.5H1.5M7.5 1.5l-6 6 6 6" fill="none" '
           'stroke="#383838" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>')
ARROW_R = ('<svg width="20" height="15" viewBox="0 0 20 15" aria-hidden="true"><path d="M1 7.5h17.5M12.5 1.5l6 6-6 6" fill="none" '
           'stroke="#383838" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>')
CHEVRON = ('<svg class="chev" width="16" height="10" viewBox="0 0 16 10" aria-hidden="true"><path d="M1.5 1.5l6.5 6.5 6.5-6.5" fill="none" '
           'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>')
ARROW_DOWN = '<span class="dock-go" aria-hidden="true">↓</span>'


def slugify(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def label(c):
    prefix, num = c['number'].split(' ', 1)
    if c['section']:
        num = f"{num}-{c['section']}"
    return prefix, num


arcs = [a for a in data['arcs'] if any(c['arc'] == a for c in data['courses'])]
by_arc = {a: [c for c in data['courses'] if c['arc'] == a] for a in arcs}


def dock_list(ids=True):
    cols = []
    for a in arcs:
        items = ''.join(
            f'<li><a href="#{c["slug"]}"><span class="dock-name">{e(c["title"])}</span>{ARROW_DOWN}</a></li>'
            for c in by_arc[a])
        cols.append(
            f'<div class="dock-arc"><button class="dock-arc-head" type="button" aria-expanded="false">'
            f'<span>{e(a)}</span>{CHEVRON}</button><ul>{items}</ul></div>')
    return '<div class="dock-grid">' + ''.join(cols) + '</div>'


def gallery(c):
    imgs = images.get(c['slug'], [])
    if not imgs:
        return ''
    slides = ''.join(
        f'<figure class="slide"><img src="{i["src"]}" width="{i["w"]}" height="{i["h"]}" '
        f'alt="{e(("Student work by " + i["credit"]) if i["credit"] else "Student work from " + c["title"])}" '
        f'loading="{"eager" if n == 0 else "lazy"}" decoding="async"></figure>'
        for n, i in enumerate(imgs))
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
    return (f'<article class="course" id="{c["slug"]}">'
            f'<hr class="rule">'
            f'<p class="course-label"><span>{e(p)}</span> <span>{e(n)}</span></p>'
            f'<h3 class="course-title">{e(c["title"])}</h3>'
            f'<p class="lead">{e(c["lead"])}</p>'
            f'{gallery(c)}{desc}{links(c)}</article>')


sections = ''.join(
    f'<section class="arc" id="arc-{slugify(a)}" data-arc="{e(a)}">'
    f'<h2 class="arc-title">{e(a)}</h2>{"".join(course(c) for c in by_arc[a])}</section>'
    for a in arcs)

# masthead: a strip of student work drawn from this semester's galleries
mast = []
for c in data['courses']:
    for i in images.get(c['slug'], [])[:2]:
        mast.append(i)
mast = mast[:8]
mast_html = ''.join(f'<img src="{i["src"]}" alt="" loading="eager" style="--r:{i["w"] / i["h"]:.3f}">' for i in mast)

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
<link rel="stylesheet" href="assets/site.css">
</head>
<body>
<header class="masthead" aria-hidden="true"><div class="mast-strip">{mast_html}</div></header>

<div class="dock-bar" id="dock-bar" hidden>
  <button class="dock-bar-btn" type="button" aria-expanded="false" aria-controls="dock-panel">
    <span class="dock-bar-label" id="dock-bar-label">{e(arcs[0])}</span>{CHEVRON}
  </button>
  <div class="dock-panel" id="dock-panel" hidden>{dock_list()}</div>
</div>
<div class="dock-scrim" id="dock-scrim" hidden></div>

<main class="page">
  <section class="intro">
    <h1 class="page-title">GCD Electives</h1>
    <p class="intro-text">The Graduate Communications Design department opens its courses to graduate students across Pratt. Each semester, studios and electives from the MFA in Communications Design and the MS in Packaging, Identities and Systems Design welcome students from every school of the Institute.</p>
  </section>

  <nav class="dock" id="dock" aria-label="Courses by arc">{dock_list()}</nav>

  <section class="semester">
    <h2 class="semester-title">{e(data["semester"])}</h2>
    <h3 class="questions-title">Questions?</h3>
    <div class="questions">
      <p>Ask us about prerequisites, sections or how to register from another program.</p>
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
<script src="assets/site.js" defer></script>
</body>
</html>
'''
open('index.html', 'w').write(page)
print('index.html', len(page), 'bytes;', len(data['courses']), 'courses in', len(arcs), 'arcs')
