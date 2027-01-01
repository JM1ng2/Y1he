"""从 Noto Serif CJK（思源宋体，OFL 许可）裁出常用字，打包进网页。需要 fonttools、brotli。"""
import pathlib, subprocess, sys
here = pathlib.Path(__file__).parent
src = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/opentype/noto")
def gb(lo, hi):
    return "".join(bytes([a, b]).decode("gb2312", "ignore") for a in range(lo, hi) for b in range(0xA1, 0xFF))
base = "".join(map(chr, range(0x20, 0x17F))) + gb(0xA1, 0xAA) + "–—‘’“”•…‰′″€™≠≤≥−×÷ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ￥"
for weight, chars in (("Regular", base + gb(0xB0, 0xF8)), ("Bold", base + gb(0xB0, 0xD8))):
    f = here / "chars.tmp"
    f.write_text(chars, "utf8")
    subprocess.run(["pyftsubset", str(src / f"NotoSerifCJK-{weight}.ttc"), "--font-number=2", f"--text-file={f}", "--flavor=woff2", "--layout-features=kern,liga,locl", "--desubroutinize", "--no-hinting", f"--output-file={here / f'serif-{weight.lower()}.woff2'}"], check=True)
    f.unlink()
