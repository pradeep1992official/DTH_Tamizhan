"""Generate install icons from the approved DTH Tamizhan satellite-dish logo.

Run with Pillow. The customer icon preserves the existing logo; the technician
icon uses the same logo with a contrasting simple tool badge.
"""
from pathlib import Path
from PIL import Image, ImageDraw

output = Path(__file__).resolve().parents[1] / 'public'
master = Image.open(output / 'dth-tamizhan-logo.png').convert('RGBA')
customer = Image.new('RGB', (1024, 1024), 'white')
customer.paste(master, (0, 0), master)
technician = Image.new('RGB', (1024, 1024), '#64182F')
# Keep the brand and work badge inside the maskable icon safe area.
brand = customer.resize((660, 660), Image.Resampling.LANCZOS)
mask = Image.new('L', brand.size, 0)
ImageDraw.Draw(mask).ellipse((0, 0, 659, 659), fill=255)
technician.paste(brand, (182, 182), mask)
draw = ImageDraw.Draw(technician)
draw.ellipse((598, 590, 820, 812), fill='#64182F', outline='white', width=14)
# A simple white wrench silhouette, recognizable at homescreen sizes.
draw.line((655, 755, 752, 658), fill='white', width=30)
draw.ellipse((714, 614, 800, 700), fill='white')
draw.polygon([(750, 614), (800, 614), (800, 664), (764, 664), (750, 650)], fill='#64182F')
draw.ellipse((635, 735, 675, 775), fill='white')

for name, size in [('favicon.png', 32), ('apple-touch-icon.png', 180), ('icon-192.png', 192), ('icon-512.png', 512)]:
    customer.resize((size, size), Image.Resampling.LANCZOS).save(output / name, optimize=True)
customer.save(output / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
for size in (180, 192, 512):
    technician.resize((size, size), Image.Resampling.LANCZOS).save(output / f'technician-icon-{size}.png', optimize=True)
