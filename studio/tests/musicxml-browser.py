"""Import a real MusicXML in Chromium and compare its downloaded score with Python."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from xml.etree import ElementTree as ET

from playwright.sync_api import expect, sync_playwright

base = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5863/"
assert base.startswith(("http://127.0.0.1:", "http://localhost:"))
studio = Path(__file__).resolve().parents[1]
xml = studio / "examples/meow.musicxml"
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    expected = Path(tmp) / "expected.json"
    subprocess.run([sys.executable, studio / "musicxml.py", xml, "--out", expected], check=True)
    engine = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN"))
    page = engine.new_page(viewport={"width": 375, "height": 900}, accept_downloads=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base)
    expect(page.locator("#notes .note")).to_have_count(5)
    page.locator("details.imports summary").click()
    picker = page.locator("#musicxml-file")
    picker.set_input_files(xml)
    expect(page.locator("#title")).to_have_value("밤의 먀용")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    with page.expect_download() as download:
        page.locator("#save-score").click()
    actual = json.loads(download.value.path().read_bytes())
    expected_score = json.loads(expected.read_bytes())
    for name in ("version", "voice", "title"):
        assert actual[name] == expected_score[name], name
    for note, reference in zip(actual["notes"], expected_score["notes"], strict=True):
        assert note["midi"] == reference["midi"] and note["lyric"] == reference["lyric"]
        for field in ("start", "duration"):
            assert abs(note[field] - reference[field]) < 1e-9
    picker.set_input_files({"name":"blocked.musicxml", "mimeType":"application/xml",
                            "buffer":b'<!DOCTYPE score-partwise><score-partwise/>'})
    expect(page.locator("#status")).to_contain_text("DOCTYPE")
    expect(page.locator("#title")).to_have_value(actual["title"])
    source = ET.parse(xml)
    lead = source.find(".//lyric")
    lead.attrib["number"] = "1"
    extra = ET.SubElement(source.find(".//note[lyric]"), "lyric", {"number": "2"})
    ET.SubElement(extra, "text").text = "다"
    final = source.findall(".//measure")[-1]
    for note in final.findall("note"):
        current = note.find("lyric")
        if current is not None:
            extra = ET.SubElement(note, "lyric", {"number": "2"})
            ET.SubElement(extra, "text").text = "둥"
    final.append(ET.fromstring("<note><rest/><duration>4</duration></note>"))
    variant = Path(tmp) / "verse.musicxml"
    source.write(variant, encoding="utf-8")
    title = source.find("./work/work-title")
    title.text = "둘째 절과 마지막 쉼표"
    source.write(variant, encoding="utf-8")
    expected_two = Path(tmp) / "verse.json"
    subprocess.run([sys.executable, studio / "musicxml.py", variant, "--out", expected_two,
                    "--verse", "2"], check=True)
    picker.set_input_files(variant)
    expect(page.locator("#status")).to_contain_text("가사 절")
    expect(page.locator("#title")).to_have_value(actual["title"])
    page.locator("#musicxml-verse").fill("2")
    page.locator("#musicxml-apply").click()
    expect(page.locator("#title")).to_have_value(title.text)
    with page.expect_download() as download:
        page.locator("#save-score").click()
    chosen = json.loads(download.value.path().read_bytes())
    reference = json.loads(expected_two.read_bytes())
    assert abs(chosen["end"] - reference["end"]) < 1e-9
    assert [n["lyric"] for n in chosen["notes"]] == [n["lyric"] for n in reference["notes"]]
    assert not errors, errors
    engine.close()
    print("MusicXML browser: 375 px, Python parity, DTD rejection, two verses, trailing rest, existing score preserved.")
