# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools==4.60.1", "brotli==1.1.0"]
# ///
"""
Static, subset TTFs for the personalised gift share image (src/server/og-image.ts).

resvg reads TTF/OTF only, so the site's WOFF2 files cannot be reused. Variable Google Fonts
sources are pinned to one bold instance and subset. CJK keeps the characters of the common
national standards (GB2312, Big5, JIS X 0208, KS X 1001) so names in Chinese, Japanese and Korean
render without shipping the full 20k-glyph fonts. Shaping tables (GSUB/GPOS) are kept for
Arabic, Devanagari, Bengali and Thai.

Usage: uv run scripts/build-og-fonts.py <directory with the Google Fonts variable TTFs>
Sources: https://github.com/google/fonts/tree/main/ofl (SIL Open Font License 1.1).
"""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools import subset

src = Path(sys.argv[1])
out = Path(__file__).resolve().parent.parent / "public" / "og" / "fonts"
out.mkdir(parents=True, exist_ok=True)

BASIC = set(range(0x20, 0x7F)) | set(range(0xA0, 0x250)) | set(range(0x1E00, 0x1F00)) | {0x2019, 0x2018, 0x201C, 0x201D, 0x2026, 0x2013, 0x2014, 0x00B7, 0x2022, 0x2764, 0x2665}


def codec_chars(codec: str) -> set[int]:
    """Every character a double-byte codec can encode (lead/trail bytes 0x81–0xFE, 0x40–0xFE)."""
    chars: set[int] = set()
    for lead in range(0x81, 0xFF):
        for trail in range(0x40, 0xFF):
            try:
                chars.update(ord(c) for c in bytes([lead, trail]).decode(codec))
            except UnicodeDecodeError:
                pass
    return chars


def build(source: str, target: str, axes: dict, unicodes: set[int] | None = None):
    font = TTFont(src / source)
    if "fvar" in font:
        present = {a.axisTag for a in font["fvar"].axes}
        font = instantiateVariableFont(font, {k: v for k, v in axes.items() if k in present})
    options = subset.Options()
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.hinting = False
    sub = subset.Subsetter(options)
    cmap = font.getBestCmap()
    sub.populate(unicodes=[u for u in (unicodes or cmap.keys()) if u in cmap])
    sub.subset(font)
    font.save(out / target)
    print(target, (out / target).stat().st_size // 1024, "KB")


cjk = codec_chars("gb2312") | codec_chars("big5") | codec_chars("shift_jis") | codec_chars("euc_kr")
cjk |= set(range(0x3000, 0x3100)) | set(range(0xFF00, 0xFFF0)) | BASIC
hangul = set(range(0xAC00, 0xD7A4)) | set(range(0x1100, 0x1200)) | set(range(0x3130, 0x3190)) | BASIC

build("Fraunces[SOFT,WONK,opsz,wght].ttf", "Fraunces-Bold.ttf", {"wght": 700, "opsz": 72, "SOFT": 50, "WONK": 0}, BASIC)

build("NunitoSans[YTLC,opsz,wdth,wght].ttf", "NunitoSans-ExtraBold.ttf", {"wght": 800, "opsz": 12, "wdth": 100, "YTLC": 500})
build("NotoSans[wdth,wght].ttf", "NotoSans-Bold.ttf", {"wght": 700, "wdth": 100})
build("NotoSansSC[wght].ttf", "NotoSansCJK-Bold.ttf", {"wght": 700}, cjk)
build("NotoSansKR[wght].ttf", "NotoSansKR-Bold.ttf", {"wght": 700}, hangul)
for script in ["Arabic", "Hebrew", "Devanagari", "Bengali", "Thai"]:
    build(f"NotoSans{script}[wdth,wght].ttf", f"NotoSans{script}-Bold.ttf", {"wght": 700, "wdth": 100})
