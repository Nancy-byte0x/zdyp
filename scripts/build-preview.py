"""Build the browser preview from native mini-program templates and styles."""
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MINIPROGRAM = ROOT / "miniprogram"


def template_node(element):
    return {
        "tag": element.tag,
        "attrs": element.attrib,
        "text": element.text or "",
        "children": [
            {"node": template_node(child), "tail": child.tail or ""}
            for child in element
        ],
    }


templates = {}
for path in MINIPROGRAM.rglob("*.wxml"):
    source = path.read_text().replace("wx:", "wx-").replace("&", "&amp;")
    source = re.sub(
        r"(?<=\s)(wx-else|auto-height|scroll-x)(?=[\s>])", r'\1=""', source
    )
    source = re.sub(r'="([^\"]*)"', lambda match: '="' + match.group(1).replace("<", "&lt;") + '"', source)
    key = str(path.relative_to(MINIPROGRAM)).replace(".wxml", "")
    templates[key] = template_node(ET.fromstring("<root>" + source + "</root>"))

modules = {
    str(path.relative_to(MINIPROGRAM)): path.read_text()
    for path in MINIPROGRAM.rglob("*.js") if not path.name.endswith(".local.js")
}
# Browser preview is intentionally offline and never writes to the real cloud.
modules["config.js"] = 'module.exports={cloudEnv:"",voiceEnabled:false,ready:false,environment:"development",version:"develop",storageKey:key=>key};'
modules.update({
    str(path.relative_to(MINIPROGRAM)): "module.exports=" + path.read_text()
    for path in MINIPROGRAM.rglob("*.json") if not path.name.endswith(".local.json")
})

style_paths = [
    MINIPROGRAM / "app.wxss",
    *MINIPROGRAM.glob("pages/*/*.wxss"),
    MINIPROGRAM / "custom-tab-bar/index.wxss",
]
styles = "\n".join(path.read_text() for path in style_paths)
styles = re.sub(r"([\d.]+)rpx", lambda m: str(float(m[1]) * 0.52) + "px", styles)
styles = styles.replace("page {", ".screen {", 1)
styles = re.sub(
    r"(?<![-\w.])(image|view|text)(?![-\w])",
    lambda m: {"image": "img", "view": "div", "text": "span"}[m[1]],
    styles,
)
settings = json.loads((MINIPROGRAM / "app.json").read_text())
payload = {
    "templates": templates,
    "modules": modules,
    "styles": styles,
    "settings": settings,
}
(ROOT / "preview-data.js").write_text(
    "window.PREVIEW=" + json.dumps(payload, ensure_ascii=False) + ";"
)
