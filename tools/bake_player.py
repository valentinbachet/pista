"""Peint une tenue de padel dans la texture d'un Superhero (Quaternius, CC0) : maillot flocqué au dos (nom + numéro),
short, chaussettes et chaussures blanches, cheveux. Même ourlet pour tous : au-dessus des fessiers derrière, dos droit.
usage : python3 bake_player.py dump.json texture.png sortie.jpg [--mesh NOM] [--scale s] [--shirt #hex] [--shorts #hex]
        [--hair #hex] [--beard #hex] [--beard-a 0.8] [--name NOM] [--num 7]
--scale : hauteur du modèle / 1,81 (Superhero_Male) ; les seuils de hauteur et de profondeur suivent."""
import json, sys, argparse, numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
ap = argparse.ArgumentParser(); ap.add_argument('dump'); ap.add_argument('tex'); ap.add_argument('out')
ap.add_argument('--mesh', default='Sphere.005_Retopology.004'); ap.add_argument('--scale', type=float, default=1.0)
ap.add_argument('--shirt', default='#2db36e'); ap.add_argument('--shorts', default='#1b2335'); ap.add_argument('--hair', default='#3b2a1f')
ap.add_argument('--beard', default=''); ap.add_argument('--beard-a', type=float, default=0.8)
ap.add_argument('--name', default='VALENTIN'); ap.add_argument('--num', default='7')
ARG = ap.parse_args(); dump, tex_in, out = ARG.dump, ARG.tex, ARG.out
hx = lambda h: tuple(int(h.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4))
d = json.load(open(dump)); b = d[ARG.mesh]
P = np.array(b['pos']).reshape(-1, 3); UV = np.array(b['uv']).reshape(-1, 2)
J = np.array(b['j']).reshape(-1, 4); Wt = np.array(b['w']).reshape(-1, 4); I = np.array(b['idx']).reshape(-1, 3)
names = d['joints']; dom = np.array([names[k] for k in J[np.arange(len(J)), Wt.argmax(1)]])
P = P / ARG.scale   # ramené à la taille du modèle masculin de référence : mêmes seuils
x, y, z = P[:, 0], P[:, 1], P[:, 2]
def hem(pz):
    """Ourlet du maillot : bas des hanches devant, au-dessus des fessiers derrière (le vert ne descend pas sur les fesses)."""
    t = min(1.0, max(0.0, (0.03 - pz) / 0.10)); return 0.99 + t * (1.105 - 0.99)
BELT = 0.028   # hauteur de la ceinture du short, visible sous l'ourlet
TORSO = {'spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'pelvis', 'upperarm_l', 'upperarm_r', 'neck_01'}
def classify(px, py, pz, j):
    """Région d'un point de la surface (pose de liaison, Y haut, personnage tourné vers +Z)."""
    ax = abs(px)
    if j == 'Head' or (j == 'neck_01' and py > 1.6):
        ear = ax > 0.078 and py < 1.745 and pz > -0.06
        if ARG.beard and not ear and py < 1.665 - 0.55 * max(0.0, pz - 0.02) and (pz > 0.0 or (ax > 0.06 and pz > -0.03)) and not (ax < 0.026 and 1.597 < py < 1.627 and pz > 0.075) \
           and not (py > 1.635 and pz > 0.06 and ax < 0.045):
            return 'beard'   # barbe : mâchoire, menton, favoris (lèvres et nez exclus)
        if not ear and ((py > 1.745 and pz < 0.07) or (py > 1.655 and pz < -0.035) or (py > 1.705 and pz < 0.0)): return 'hair'
        return 'skin'
    h = hem(pz)
    if (j in TORSO or (j in ('thigh_l', 'thigh_r') and py < 1.2)) and py > h and ax < 0.335:
        if j == 'neck_01' and (py > 1.535 or pz < -0.06): return 'skin'
        if j == 'neck_01' and py > 1.52 and pz > 0.0: return 'skin'     # col en V léger
        return 'shirt'
    if j in ('pelvis', 'thigh_l', 'thigh_r', 'spine_01') and 0.64 < py <= h and ax < 0.335:
        if py > h - BELT: return 'belt_line' if py < h - BELT + 0.006 else 'belt'
        return 'shorts'
    if j in ('foot_l', 'foot_r', 'ball_l', 'ball_r') and py < 0.115: return 'sole' if py < 0.022 else 'shoe'
    if j in ('calf_l', 'calf_r', 'foot_l', 'foot_r') and py < 0.19: return 'sock'
    return 'skin'
src = Image.open(tex_in).convert('RGB'); Wd, Hd = src.size
base = np.asarray(src).astype(np.float32) / 255
lum = np.asarray(src.convert('L').filter(ImageFilter.GaussianBlur(5))).astype(np.float32)[..., None] / 255; shade = np.clip(0.72 + 0.28 * lum / 0.55, 0.6, 1.15)
rng = np.random.default_rng(7)
noise = np.asarray(Image.fromarray((rng.random((Hd, Wd)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32)[..., None] / 255
COL = {'shirt': hx(ARG.shirt), 'shorts': hx(ARG.shorts), 'sock': (0xf2, 0xf2, 0xee), 'shoe': (0xf4, 0xf4, 0xf1),
       'sole': (0x30, 0x34, 0x3c), 'hair': hx(ARG.hair), 'beard': hx(ARG.beard) if ARG.beard else (0, 0, 0), 'belt': (0x10, 0x15, 0x22), 'belt_line': (0x9a, 0xa1, 0xab)}
masks = {k: np.zeros((Hd, Wd), np.float32) for k in COL}
# flocage : dessiné dans un plan vu de dos (1 px = 1 mm, x de -0,17 à 0,17 m, y de 1,10 à 1,50 m), puis reporté
# sur chaque texel du dos d'après sa position 3D (indépendant du découpage UV, qui diffère d'un modèle à l'autre)
DX0, DY1, DW, DH = -0.17, 1.50, 340, 400
decal = Image.new('L', (DW, DH), 0); ddr = ImageDraw.Draw(decal)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def dtext(t, yc, h):
    f = ImageFont.truetype(FONT, max(8, int(h * 1000))); ddr.text((DW / 2, (DY1 - yc) * 1000), t, font=f, fill=255, anchor='mm')
dtext(ARG.name, 1.405, 0.052 * min(1, 8 / max(8, len(ARG.name)))); dtext(ARG.num, 1.28, 0.15)
DEC = np.asarray(decal.filter(ImageFilter.GaussianBlur(0.6))).astype(np.float32) / 255
textm = np.zeros((Hd, Wd), np.float32)
def decal_at(px, py):   # vu de dos, la gauche du personnage est à gauche de l'image : x image = -x modèle
    u = (-px - DX0) * 1000; v = (DY1 - py) * 1000
    if u < 0 or v < 0 or u >= DW - 1 or v >= DH - 1: return 0.0
    return float(DEC[int(v), int(u)])
covered = np.zeros((Hd, Wd), bool)   # pixels réellement utilisés par un triangle
for tri in I:
    uv = UV[tri] * [Wd, Hd]
    x0, y0 = np.floor(uv.min(0)).astype(int) - 1; x1, y1 = np.ceil(uv.max(0)).astype(int) + 1
    x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, Wd - 1), min(y1, Hd - 1)
    if x1 < x0 or y1 < y0: continue
    gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    a, b2, c = uv; M = np.array([[b2[0] - a[0], c[0] - a[0]], [b2[1] - a[1], c[1] - a[1]]])
    if abs(np.linalg.det(M)) < 1e-9: continue
    Mi = np.linalg.inv(M); dx, dy = gx - a[0], gy - a[1]
    l1 = Mi[0, 0] * dx + Mi[0, 1] * dy; l2 = Mi[1, 0] * dx + Mi[1, 1] * dy; l0 = 1 - l1 - l2
    inside = (l0 > -0.08) & (l1 > -0.08) & (l2 > -0.08)        # léger débord contre les coutures
    if not inside.any(): continue
    covered[y0:y1 + 1, x0:x1 + 1] |= (l0 > 0) & (l1 > 0) & (l2 > 0)
    pos = l0[..., None] * P[tri[0]] + l1[..., None] * P[tri[1]] + l2[..., None] * P[tri[2]]
    near = np.argmax(np.stack([l0, l1, l2]), 0)
    for (iy, ix) in zip(*np.nonzero(inside)):
        k = classify(*pos[iy, ix], dom[tri[near[iy, ix]]])
        if k != 'skin': masks[k][y0 + iy, x0 + ix] = 1
        if k == 'shirt' and pos[iy, ix][2] < -0.045:
            tv = decal_at(pos[iy, ix][0], pos[iy, ix][1])
            if tv > textm[y0 + iy, x0 + ix]: textm[y0 + iy, x0 + ix] = tv
masks['shirt'] = np.asarray(Image.fromarray((masks['shirt'] * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))).astype(np.float32) / 255
img = base.copy()
for k, m in masks.items():
    a = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32)[..., None] / 255
    c = np.array(COL[k], np.float32) / 255
    if k == 'beard': a = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5))).astype(np.float32)[..., None] / 255 * ARG.beard_a   # barbe courte : la peau transparaît
    if k == 'hair' or k == 'beard':   # mèches : bruit étiré
        st = np.asarray(Image.fromarray((rng.random((Hd // 8, Wd)) * 255).astype(np.uint8)).resize((Wd, Hd), Image.BILINEAR)).astype(np.float32)[..., None] / 255
        cl = c * (0.7 + 0.6 * st) * (0.85 + 0.3 * noise)
    elif k == 'shirt':   # tissu : on atténue le relief musculaire peint dans la texture d'origine
        cl = c * (0.55 + 0.45 * shade) * (0.92 + 0.16 * noise)
    elif k in ('shorts', 'belt'):
        cl = c * shade * (0.9 + 0.2 * noise)
    else:
        cl = c * np.clip(0.85 + 0.15 * lum / 0.55, 0.75, 1.05) * (0.95 + 0.1 * noise)
    img = img * (1 - a) + np.clip(cl, 0, 1) * a
ta = textm[..., None]; img = img * (1 - ta) + np.array([250, 250, 248], np.float32) / 255 * ta   # flocage blanc
# marge autour des îles UV : on prolonge les couleurs peintes hors des triangles (sinon le filtrage ramène
# le fond sombre d'origine le long des coutures, d'où un ourlet « dentelé »)
cov = covered.copy()
for _ in range(10):
    acc = np.zeros_like(img); cnt = np.zeros((Hd, Wd, 1), np.float32)
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
        c = np.roll(cov, (dy, dx), (0, 1))[..., None]; acc += np.roll(img, (dy, dx), (0, 1)) * c; cnt += c
    grow = (~cov) & (cnt[..., 0] > 0)
    img[grow] = acc[grow] / cnt[grow]; cov |= grow
out_img = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))

out_img.save(out, quality=90)
print('ok', {k: int(m.sum()) for k, m in masks.items()})
