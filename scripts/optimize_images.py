"""Resize and compress course images for the web.
Usage: python3 optimize_images.py <mapping.json> <out_dir>
mapping.json: {"des-710b": ["/path/a.jpg", ...], ...}  (order = gallery order)
Writes <out_dir>/<slug>/01.jpg ... and <out_dir>/manifest.json with credits."""
import json, os, re, sys
from PIL import Image, ImageOps

MAX_H = 1200   # gallery is 600px tall; 2x for sharp screens
MAX_W = 2000

def credit(name):
    stem = os.path.splitext(os.path.basename(name))[0]
    tokens = re.split(r'[_\s]+', stem)
    out = []
    for t in tokens:
        if re.match(r'^\d', t) or t.lower() in {'thesis','tech','vislan','vis','lan','cross','trans','typograpgy','typography','ux','branding','translab','tesis','installation','img','copy','of'}:
            break
        if not re.match(r'^[A-Za-z][A-Za-z\-]+$', t):
            break
        out.append(t.capitalize())
    return ' '.join(out) if len(out) >= 2 else ''

def main(mapping_path, out_dir):
    mapping = json.load(open(mapping_path))
    manifest = {}
    for slug, files in mapping.items():
        d = os.path.join(out_dir, slug); os.makedirs(d, exist_ok=True)
        items = []
        for i, src in enumerate(files, 1):
            im = Image.open(src); im = ImageOps.exif_transpose(im)
            if im.mode in ('RGBA', 'LA', 'P'):
                bg = Image.new('RGB', im.size, (240, 240, 240))
                im = im.convert('RGBA'); bg.paste(im, mask=im.split()[-1]); im = bg
            else:
                im = im.convert('RGB')
            im.thumbnail((MAX_W, MAX_H), Image.LANCZOS)
            fn = f'{i:02d}.jpg'
            im.save(os.path.join(d, fn), 'JPEG', quality=80, optimize=True, progressive=True)
            items.append({'src': f'images/{slug}/{fn}', 'w': im.width, 'h': im.height, 'credit': credit(src)})
        manifest[slug] = items
    json.dump(manifest, open(os.path.join(out_dir, 'manifest.json'), 'w'), indent=1)
    print(json.dumps({k: len(v) for k, v in manifest.items()}))

if __name__ == '__main__':
    main(*sys.argv[1:])
