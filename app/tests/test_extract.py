from pipeline.extract import extract_from_html, first_sentence

from conftest import FIXTURES


def test_extract_from_fixture_html():
    html = (FIXTURES / "article-rates.html").read_text(encoding="utf-8")
    text = extract_from_html(html)
    assert text is not None
    assert "benchmark interest rate" in text
    assert "Copyright" not in text  # footer stripped by extraction


def test_extract_empty_html():
    assert extract_from_html("") is None


def test_first_sentence():
    text = "The bank raised rates on Monday. Markets fell afterwards."
    assert first_sentence(text) == "The bank raised rates on Monday."
