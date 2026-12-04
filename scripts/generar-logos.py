# Arma todos los logos e iconos de la app a partir de marca/logo-original.jpg
# (fondo blanco). Uso: python3 scripts/generar-logos.py marca/logo-original.jpg .
# Necesita Pillow y numpy. Si cambia el diseño del logo, revisar los recortes LOGO y EMB.
import sys, numpy as np
from PIL import Image
src, repo = sys.argv[1], sys.argv[2]
a = np.asarray(Image.open(src).convert('RGB')).astype(float)
# color-to-alpha (blanco -> transparente)
alpha = ((255 - a) / 255).max(axis=2)
alpha = np.clip((alpha - 0.07) / 0.93, 0, 1)
safe = np.where(alpha > 0, alpha, 1)[..., None]
col = np.clip((a - 255 * (1 - alpha[..., None])) / safe, 0, 255)
rgba = np.dstack([col, alpha * 255]).astype(np.uint8)
# version para fondo oscuro: azul marino -> blanco
r, g, b = a[..., 0], a[..., 1], a[..., 2]
navy = (r < 110) & (g < 120) & (b < 150) & (b - r < 110) & (alpha > 0)
from collections import deque
H, Wd = navy.shape; comp = np.zeros_like(navy); q = deque([(300, 520)]); comp[300, 520] = True
while q:
    y, x = q.popleft()
    for dy, dx in ((1,0),(-1,0),(0,1),(0,-1)):
        ny, nx = y+dy, x+dx
        if 0 <= ny < H and 0 <= nx < Wd and navy[ny, nx] and not comp[ny, nx]:
            comp[ny, nx] = True; q.append((ny, nx))
keep = np.zeros_like(navy); keep[600:] = True
navy = navy & (keep | comp)
dark = rgba.copy(); dark[navy, :3] = 255
full = Image.fromarray(rgba); fullw = Image.fromarray(dark)
def crop(im, box):
    c = im.crop(box); return c.crop(c.getbbox())
LOGO = (0, 0, 1600, 770)       # emblema + nombre
EMB = (430, 0, 1200, 600)      # solo emblema
def onbg(im, size, bg, margin):
    canvas = Image.new('RGBA', (size, size), bg)
    inner = size - 2 * margin
    e = im.copy(); e.thumbnail((inner, inner), Image.LANCZOS)
    canvas.alpha_composite(e, ((size - e.width) // 2, (size - e.height) // 2))
    return canvas
logo_c, logo_w = crop(full, LOGO), crop(fullw, LOGO)
emb_c, emb_w = crop(full, EMB), crop(fullw, EMB)
for im in (logo_c, logo_w): im.thumbnail((800, 800), Image.LANCZOS)
P = repo + '/'
logo_w.save(P + 'public/logo-blanco.png')
logo_c.save(P + 'public/logo-color.png')
logo_w.save(P + 'lib/pdf/logo.png')  # el encabezado del PDF es oscuro
for n in ['logo-icono.png', 'logo-color-compacto.png']:
    onbg(emb_c, 512, (0, 0, 0, 0), 0).save(P + 'public/' + n)
W = (255, 255, 255, 255)
onbg(emb_c, 192, W, 14).save(P + 'public/app-icono-192.png')
onbg(emb_c, 512, W, 36).save(P + 'public/app-icono-512.png')
onbg(emb_c, 512, W, 90).save(P + 'public/app-icono-maskable-512.png')
onbg(emb_c, 256, W, 18).save(P + 'app/icon.png')
onbg(logo_w, 512, (16, 18, 23, 255), 40).save(P + 'public/app-inicio-512.png')
print('ok', logo_c.size, emb_c.size)
