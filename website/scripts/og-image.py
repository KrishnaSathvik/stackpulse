"""Draw the link preview (1200x630) from the dark report picture. No browser needed.

usage: og-image.py <card-dark.png> <out.png>     needs weasyprint, pillow and pdftoppm
"""
import pathlib, subprocess, sys, tempfile
from PIL import Image
from weasyprint import HTML

card, out = map(pathlib.Path, sys.argv[1:3])
logo = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'logo-mark.png'
html = f"""<style>
@page {{ size: 1200px 630px; margin: 0 }}
body {{ margin: 0; width: 1200px; height: 630px; position: relative; overflow: hidden; color: #fff; font-family: Inter, sans-serif;
  background: radial-gradient(circle 760px at 82% 18%, #16264a 0%, #13203c 25%, #0f182a 50%, #0c1018 75%, #0a0a0a 100%) #0a0a0a }}
.copy {{ position: absolute; left: 70px; top: 84px; width: 560px }}
.brand {{ display: flex; align-items: center; gap: 16px; font-size: 30px; font-weight: 700 }}
.brand img {{ width: 60px; height: 60px }}
h1 {{ font-size: 60px; line-height: 1.08; letter-spacing: -2.4px; font-weight: 800; margin: 52px 0 24px }}
h1 span {{ color: #60a5fa }}
p {{ font-size: 25px; line-height: 1.45; color: #a3a3a3; margin: 0 0 36px }}
.cmd {{ display: inline-block; font: 500 25px 'JetBrains Mono', 'DejaVu Sans Mono', monospace; background: #171717; border: 1px solid #333; border-radius: 14px; padding: 15px 24px }}
.cmd b {{ color: #60a5fa; font-weight: 500 }}
.shot {{ position: absolute; left: 676px; top: 72px; width: 580px; height: 640px; overflow: hidden; border: 1px solid #333; border-radius: 22px }}
.shot img {{ width: 580px; display: block }}
</style>
<div class="shot"><img src="{card.resolve().as_uri()}"></div>
<div class="copy"><div class="brand"><img src="{logo.as_uri()}">StackPulse</div>
<h1>Your AI coding tools.<br><span>One&nbsp;clear picture.</span></h1>
<p>See your sessions, tokens and cost across 13&nbsp;AI coding tools.</p>
<div class="cmd"><b>$</b> npx stackpulse</div></div>"""
with tempfile.TemporaryDirectory() as d:
    HTML(string=html).write_pdf(f'{d}/o.pdf')
    subprocess.run(['pdftoppm', '-r', '96', '-png', '-singlefile', f'{d}/o.pdf', f'{d}/o'], check=True)
    Image.open(f'{d}/o.png').convert('RGB').resize((1200, 630), Image.LANCZOS).save(out, optimize=True)
