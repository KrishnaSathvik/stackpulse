#!/usr/bin/env python3
"""Draws every report picture on the site and in the README from the real HTML reports,
without a browser (WeasyPrint and pdftoppm). The layout is the one the PDF uses.

    python3 scripts/render-reports.py <dir with <theme>/card.html> <website shots dir> <repo assets dir>

  card-<theme>      the full report above its footer (themes section)   2x
  theme-<theme>     the top of the report, for the theme thumbnails     2x
  tokens-<l|d>      token composition close-up (docs)                   3x
  tokens-m-<l|d>    the same at phone width                             3x
  card-dark.png     the dark report, for the README                     2x

Also rewrites src/data/shot-sizes.json. Needs the Inter font, WeasyPrint 70, Pillow and poppler.
"""
import json, pathlib, re, subprocess, sys, tempfile
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
from weasyprint import CSS, HTML

cards, shots, assets = map(pathlib.Path, sys.argv[1:4])
THEMES = ['dark', 'light', 'cosmic', 'forge', 'arctic', 'verdant', 'neon']


def boxes(box, out):
    """First box of each class, in CSS pixels."""
    el = getattr(box, 'element', None)
    if el is not None and not isinstance(el, str):
        for c in (el.get('class') or '').split():
            if c not in out and box.element_tag == el.tag:
                out[c] = (box.border_box_x(), box.border_box_y(), box.border_width(), box.border_height())
    for child in getattr(box, 'children', []):
        boxes(child, out)
    return out


def draw(theme, width, scale):
    html = (cards / theme / 'card.html').read_text()
    html = html.replace('<html lang="en">', '<html lang="en" class="pdf">').replace('html.pdf .card{width:960px;', f'html.pdf .card{{width:{width}px;').replace('.card{width:960px;border:0', f'.card{{width:{width}px;border:0')
    # Container queries are not supported here, so apply the ones that match this width.
    html = re.sub(r'@container \(max-width:(\d+)px\)', lambda m: '@media ' + ('all' if width <= int(m[1]) else 'not all'), html)
    page = lambda h: CSS(string=f'@page{{size:{width}px {h}px;margin:0}}')
    where = boxes(HTML(string=html).render(stylesheets=[page(9000)]).pages[0]._page_box, {})
    height = round(where['footer'][1] + where['footer'][3])
    with tempfile.TemporaryDirectory() as tmp:
        HTML(string=html).write_pdf(f'{tmp}/a.pdf', stylesheets=[page(height)])
        subprocess.run(['pdftoppm', '-r', str(96 * scale), '-png', '-singlefile', f'{tmp}/a.pdf', f'{tmp}/a'], check=True)
        image = Image.open(f'{tmp}/a.png').convert('RGB')
    return image, where


def crop(image, scale, x, y, w, h):
    return image.crop(tuple(round(v * scale) for v in (x, y, x + w, y + h)))


def save(image, name):
    image.save(shots / f'{name}.webp', quality=84, method=6)
    return name, list(image.size)


def theme_shots(theme):
    done = []
    image, at = draw(theme, 960, 2)
    foot = at['footer'][1]
    full = crop(image, 2, 0, 0, 960, foot)
    done += [save(full, f'card-{theme}'), save(crop(image, 2, 0, 0, 960, 683), f'theme-{theme}')]
    if theme == 'dark':
        full.save(assets / 'card-dark.png', optimize=True)
    if theme in ('dark', 'light'):
        image, at = draw(theme, 960, 3)
        done.append(save(crop(image, 3, *at['tok-section']), f'tokens-{theme}'))
        image, at = draw(theme, 380, 3)
        x, y, w, _ = at['tok-section']
        legend = at['tok-legend']
        done.append(save(crop(image, 3, x, y, w, legend[1] + legend[3] + 12 - y), f'tokens-m-{theme}'))
    return done


if __name__ == '__main__':
    with ProcessPoolExecutor() as pool:
        made = dict(s for group in pool.map(theme_shots, THEMES) for s in group)
    recap = shots / 'recap-dark.webp'
    made['recap-dark'] = list(Image.open(recap).size)
    sizes = pathlib.Path(__file__).parent.parent / 'src/data/shot-sizes.json'
    sizes.write_text(json.dumps(dict(sorted(made.items())), indent=2) + '\n')
    print(made)
