"""Generate the DTH Tamizhan brand artwork from the owner-supplied logo.

Keep the cream background; use the original emblem at launcher/favicon sizes
where the wordmark would be illegible. The full logo remains the share image.
Run with Pillow. The technician version is deliberately distinct.
"""
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
output = root / 'public'
original = Image.open(root / 'scripts/assets/dth-tamizhan-brand.jpg').convert('RGB')
cream = '#fff9f0'
# Crop only the generous surrounding margin, retaining the exact artwork.
full = original.crop((300, 125, 980, 745))
mark = original.crop((340, 130, 895, 445))

def centered_art(art, size, max_width, max_height, offset=(0, 0), background=cream):
    canvas = Image.new('RGB', (size, size), background)
    image = art.copy()
    image.thumbnail((max_width, max_height), Image.Resampling.LANCZOS)
    canvas.paste(image, ((size-image.width)//2 + offset[0], (size-image.height)//2 + offset[1]))
    return canvas

# Real source artwork does not need to be extended or recoloured.
# Resize the crop to the requested width even when making a larger share image.
def fit(art, w, h):
    scale = min(w/art.width, h/art.height)
    return art.resize((round(art.width*scale), round(art.height*scale)), Image.Resampling.LANCZOS)

full_share = centered_art(fit(full, 902, 902), 1024, 902, 902)
full_share.quantize(colors=256, method=Image.Quantize.MEDIANCUT).save(output / 'dth-tamizhan-logo.png', optimize=True)
customer = centered_art(fit(mark, 760, 640), 1024, 760, 640)
# Responsive header/footer mark uses larger artwork in its compact square.
header = centered_art(fit(mark, 900, 850), 1024, 900, 850)
for n in (64,128):
    header.resize((n,n),Image.Resampling.LANCZOS).save(output/f'dth-tamizhan-logo-{n}.webp','WEBP',lossless=True,method=6)

# The technician emblem and small wrench badge both remain inside the maskable safe area.
technician = centered_art(fit(mark, 650, 420), 1024, 650, 420, offset=(0,-80))
draw = ImageDraw.Draw(technician)
draw.ellipse((570, 585, 785, 800), fill='#64182F', outline='white', width=12)
draw.line((625, 750, 724, 650), fill='white', width=30)
draw.ellipse((685, 614, 771, 700), fill='white')
draw.polygon([(721,614),(771,614),(771,664),(735,664),(721,650)], fill='#64182F')
draw.ellipse((605,730,645,770),fill='white')
for name, size in [('favicon.png', 32), ('apple-touch-icon.png', 180), ('icon-192.png',192),('icon-512.png',512)]:
    customer.resize((size,size),Image.Resampling.LANCZOS).save(output/name,optimize=True)
customer.save(output/'favicon.ico',sizes=[(16,16),(32,32),(48,48)])
for size in (180,192,512):
    technician.resize((size,size),Image.Resampling.LANCZOS).save(output/f'technician-icon-{size}.png',optimize=True)
