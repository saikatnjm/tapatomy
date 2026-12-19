# Make synthetic medicine-strip photos for testing the scanner (made-up brand names; not real products).
# python3 -I meds/test/make-strips.py   → meds/test/fixtures/*.jpg
import os, random
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures")
os.makedirs(OUT, exist_ok=True)
F = "/usr/share/fonts/truetype/dejavu/"
def font(name, size):
    for n in (name, "DejaVuSans-Bold.ttf", "DejaVuSans.ttf"):
        try: return ImageFont.truetype(F + n, size)
        except OSError: pass
    return ImageFont.load_default()

STRIPS = [
    ("strip-paracetamol", "Feverex", ["Paracetamol BP 500 mg", "Tablet"], (210, 30, 40), False, -3),
    ("strip-paracetamol-caffeine", "Feverex Plus", ["Paracetamol 500 mg +", "Caffeine 65 mg"], (20, 90, 170), False, 2),
    ("strip-esomeprazole", "Gastrol 20", ["Esomeprazole Magnesium", "Trihydrate BP 20 mg"], (120, 40, 140), False, -2),
    ("strip-metformin-dark", "Glucomet 500", ["Metformin Hydrochloride", "BP 500 mg"], (240, 240, 240), True, 4),
    ("strip-coamoxiclav", "Amoxa-Clav 625", ["Amoxicillin 500 mg &", "Clavulanic Acid 125 mg"], (0, 120, 80), False, -5),
]
random.seed(7)
for name, brand, lines, colour, dark, angle in STRIPS:
    W, H = 1400, 700
    img = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(img)
    for y in range(H):  # brushed foil
        base = (40 if dark else 200) + int(25 * ((y / H) - 0.5)) + random.randint(-6, 6)
        d.line([(0, y), (W, y)], fill=(base, base, base + (6 if not dark else 10)))
    for cx in (230, 700, 1170):  # blister bumps
        d.ellipse([cx - 150, 520, cx + 150, 690], outline=(150, 150, 150) if not dark else (70, 70, 80), width=4)
    d.text((70, 60), brand, font=font("DejaVuSans-Bold.ttf", 120), fill=colour)
    for i, ln in enumerate(lines):
        d.text((76, 230 + i * 78), ln, font=font("DejaVuSans.ttf", 62), fill=(240, 240, 240) if dark else (35, 35, 40))
    d.text((76, 410), "Mfg. by Example Pharma Ltd.  Batch 25A07", font=font("DejaVuSans.ttf", 34), fill=(140, 140, 140) if not dark else (150, 150, 150))
    glare = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glare).ellipse([W * 0.55, -120, W * 1.05, H * 0.45], fill=70)
    glare = glare.filter(ImageFilter.GaussianBlur(60))
    img = Image.composite(Image.new("RGB", (W, H), (255, 255, 255)), img, glare)
    img = img.rotate(angle, resample=Image.BICUBIC, expand=True, fillcolor=(90, 80, 70))
    img = img.filter(ImageFilter.GaussianBlur(1.2))
    img = img.resize((img.width * 3 // 4, img.height * 3 // 4))
    img.save(os.path.join(OUT, name + ".jpg"), quality=78)
    print(name)
