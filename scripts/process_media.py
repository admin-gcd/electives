"""Prepare course media for the web.

Reads data/media.json (written by the Sheet's "Publish site" button) and the files it
lists under media/, and writes web-ready files plus a manifest into an output folder:

  images/<slug>/01.jpg ...                 photos, max 2000x1200, JPEG q80
  images/<slug>/02.mp4 + 02.jpg            GIFs and videos, as silent looping MP4 + poster frame

Usage: python3 scripts/process_media.py <out_dir>
If data/media.json does not exist yet, the images already in the repo are copied as they are.
"""
import json, os, shutil, subprocess, sys
from PIL import Image, ImageOps

try:
    import pillow_heif  # iPhone photos (HEIC), if the library is installed
    pillow_heif.register_heif_opener()
except ImportError:
    pass

MAX_W, MAX_H = 2000, 1200          # gallery is 1000x600; 2x for sharp screens
VID_W, VID_H = 1600, 1200
PAGE_BG = (248, 248, 248)
VIDEO_EXT = {'.gif', '.mp4', '.mov', '.m4v', '.webm'}


def edge_color(im):
    """Median color of the outer border, used to fill the gallery frame around the image."""
    im = im.convert('RGB')
    w, h = im.size
    small = im.resize((max(1, w // 4), max(1, h // 4))) if min(w, h) > 400 else im
    sw, sh = small.size
    sb = max(1, int(min(sw, sh) * 0.02))
    px = []
    for box in [(0, 0, sw, sb), (0, sh - sb, sw, sh), (0, 0, sb, sh), (sw - sb, 0, sw, sh)]:
        b = small.crop(box).convert('RGB').tobytes()
        px += [b[k:k + 3] for k in range(0, len(b), 3)]
    med = [sorted(c[i] for c in px)[len(px) // 2] for i in range(3)]
    return '#%02x%02x%02x' % tuple(med)


def photo(src, dst):
    im = Image.open(src)
    im = ImageOps.exif_transpose(im)
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA')
        bg = Image.new('RGB', im.size, PAGE_BG)
        bg.paste(im, mask=im.split()[-1])
        im = bg
    else:
        im = im.convert('RGB')
    im.thumbnail((MAX_W, MAX_H), Image.LANCZOS)
    im.save(dst, 'JPEG', quality=80, optimize=True, progressive=True)
    return im.width, im.height, edge_color(im)


def video(src, dst_mp4, dst_poster):
    vf = (f"scale=w='min({VID_W},iw)':h='min({VID_H},ih)':force_original_aspect_ratio=decrease,"
          "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p")
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-an', '-vf', vf,
                    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-movflags', '+faststart', dst_mp4],
                   check=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', dst_mp4, '-frames:v', '1', '-q:v', '3', dst_poster],
                   check=True)
    im = Image.open(dst_poster)
    return im.width, im.height, edge_color(im)


def main(out):
    out_images = os.path.join(out, 'images')
    if os.path.exists(out_images):
        shutil.rmtree(out_images)

    if not os.path.exists('data/media.json'):
        shutil.copytree('images', out_images)          # first run: keep the placeholder images
        print('no data/media.json yet; copied images/ as they are')
        return

    media = json.load(open('data/media.json'))
    manifest, warnings = {}, []
    for slug, items in media.items():
        d = os.path.join(out_images, slug)
        os.makedirs(d, exist_ok=True)
        entries = []
        for item in items:
            src = item['path']
            if not os.path.exists(src):
                warnings.append(f'{slug}: missing {src} ({item.get("name")})')
                continue
            n = len(entries) + 1
            ext = os.path.splitext(src)[1].lower()
            try:
                if ext in VIDEO_EXT or item.get('kind') == 'video':
                    mp4, poster = f'{n:02d}.mp4', f'{n:02d}.jpg'
                    w, h, bg = video(src, os.path.join(d, mp4), os.path.join(d, poster))
                    entries.append({'kind': 'video', 'src': f'images/{slug}/{mp4}', 'poster': f'images/{slug}/{poster}',
                                    'w': w, 'h': h, 'bg': bg, 'credit': item.get('credit', '')})
                else:
                    jpg = f'{n:02d}.jpg'
                    w, h, bg = photo(src, os.path.join(d, jpg))
                    entries.append({'kind': 'image', 'src': f'images/{slug}/{jpg}',
                                    'w': w, 'h': h, 'bg': bg, 'credit': item.get('credit', '')})
            except Exception as ex:  # one bad file should not stop the site from building
                warnings.append(f'{slug}: could not use {item.get("name")} ({ex})')
        manifest[slug] = entries
    json.dump(manifest, open(os.path.join(out_images, 'manifest.json'), 'w'), indent=1)
    print(json.dumps({k: len(v) for k, v in manifest.items()}))
    for w in warnings:
        print('WARNING', w)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '_site')
