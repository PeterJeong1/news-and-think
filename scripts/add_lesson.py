"""Check a new lesson file and add it to the site.

Usage: python3 scripts/add_lesson.py data/lessons/new.json

If the lesson passes the checks, the file is renamed to data/lessons/<date>-<slug>.json
and the lesson is added to the top of data/lessons.json. Otherwise the script lists the
problems and exits with status 1, leaving everything unchanged.
"""

from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LESSONS_DIR = ROOT / "data" / "lessons"
INDEX = ROOT / "data" / "lessons.json"
KST = timezone(timedelta(hours=9))

CATEGORIES = ROOT / "data" / "categories.json"
REQUIRED = {
    "category": str, "source_name": str, "source_url": str, "source_title": str, "title": str,
    "summary": str, "parts": list, "glossary": list, "quiz": list, "questions": list,
}
MARK = re.compile(r"\[\[([^\[\]]+)\]\]")


def check(lesson: dict) -> list[str]:
    problems = []
    for key, typ in REQUIRED.items():
        if not isinstance(lesson.get(key), typ) or not lesson.get(key):
            problems.append(f'"{key}" is missing or empty.')
    if problems:
        return problems

    keys = [c["key"] for c in json.loads(CATEGORIES.read_text(encoding="utf-8"))]
    if lesson["category"] not in keys:
        problems.append(f'"category" must be one of: {", ".join(keys)}.')

    parts = lesson["parts"]
    if not 3 <= len(parts) <= 4:
        problems.append(f"There must be 3 or 4 parts, not {len(parts)}.")
    for i, part in enumerate(parts, 1):
        if not part.get("heading") or not part.get("paragraphs"):
            problems.append(f"Part {i} needs a heading and at least one paragraph.")

    text = "\n".join(p for part in parts for p in part.get("paragraphs", []))
    words = len(re.findall(r"[A-Za-z']+", MARK.sub(r"\1", text)))
    if not 400 <= words <= 720:
        problems.append(f"The article has {words} words; it should have 450-650.")

    background = lesson.get("background")
    if background is not None:
        if not isinstance(background, str) or not background.strip():
            problems.append('"background" must be one paragraph of text, or left out.')
            background = ""
        else:
            sentences = len(re.findall(r"[.!?](\s|$)", background))
            bwords = len(re.findall(r"[A-Za-z']+", MARK.sub(r"\1", background)))
            if not 3 <= sentences <= 6 or not 35 <= bwords <= 130:
                problems.append(f'"background" should be 4-5 short sentences (now {sentences} sentences, {bwords} words).')
    all_text = (background or "") + "\n" + text
    if all_text.count("[[") != all_text.count("]]"):
        problems.append("Some [[ ]] brackets are not closed.")

    marked = [m.lower() for m in MARK.findall(all_text)]
    duplicates = sorted({m for m in marked if marked.count(m) > 1})
    if duplicates:
        problems.append("Mark only the first appearance of: " + ", ".join(duplicates))
    if len(set(marked)) < 15:
        problems.append(f"Only {len(set(marked))} items are marked; mark every word beyond Korean middle-school level.")

    defined = {}
    for g in lesson["glossary"]:
        if not all(isinstance(g.get(k), str) and g.get(k) for k in ("word", "pos", "definition", "example")):
            problems.append(f"Glossary entry {g!r} needs word, pos, definition and example.")
            continue
        defined[g["word"].lower()] = g
    missing = sorted(set(marked) - set(defined))
    if missing:
        problems.append("These marked items have no glossary entry: " + ", ".join(missing))

    quiz = lesson["quiz"]
    if len(quiz) != 5:
        problems.append(f"There must be exactly 5 quiz items, not {len(quiz)}.")
    for i, q in enumerate(quiz, 1):
        opts = q.get("options")
        if not q.get("question") or not q.get("explanation") or not isinstance(opts, list) or len(opts) != 4:
            problems.append(f"Quiz item {i} needs question, explanation and exactly 4 options.")
        elif not isinstance(q.get("answer"), int) or not 0 <= q["answer"] <= 3:
            problems.append(f"Quiz item {i} needs answer = the index (0-3) of the correct option.")

    qs = lesson["questions"]
    if len(qs) != 3:
        problems.append(f"There must be exactly 3 questions, not {len(qs)}.")
    for i, q in enumerate(qs, 1):
        if not q.get("question") or not q.get("follow_up"):
            problems.append(f"Question {i} needs question and follow_up.")

    if not lesson["source_url"].startswith("http"):
        problems.append("source_url must be the original story's URL.")
    return problems


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:50].rstrip("-") or "lesson"


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Path(sys.argv[1])
    lesson = json.loads(src.read_text(encoding="utf-8"))

    problems = check(lesson)
    if problems:
        print("NOT ADDED. Fix these problems and run again:")
        for p in problems:
            print(" -", p)
        sys.exit(1)

    # Keep only glossary entries that are marked in the text, in order, without repeats.
    text = lesson.get("background", "") + "\n" + "\n".join(p for part in lesson["parts"] for p in part["paragraphs"])
    marked = {m.lower() for m in MARK.findall(text)}
    seen, glossary = set(), []
    for g in lesson["glossary"]:
        key = g["word"].lower()
        if key in marked and key not in seen:
            seen.add(key)
            glossary.append(g)

    today = datetime.now(KST).strftime("%Y-%m-%d")
    lesson_id = f"{today}-{slugify(lesson['title'])}"
    out = {"id": lesson_id, "date": today, **{k: lesson[k] for k in REQUIRED}, "glossary": glossary}
    if lesson.get("background"):
        out["background"] = lesson["background"]

    dest = LESSONS_DIR / f"{lesson_id}.json"
    dest.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if src.resolve() != dest.resolve():
        src.unlink()

    index = json.loads(INDEX.read_text(encoding="utf-8")) if INDEX.exists() else []
    index = [e for e in index if e["id"] != lesson_id]
    index.insert(0, {"id": lesson_id, "date": today, "category": out["category"], "title": out["title"],
                     "summary": out["summary"], "source_name": out["source_name"]})
    INDEX.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"ADDED {dest.relative_to(ROOT)}: {out['title']} ({len(glossary)} glossary items)")


if __name__ == "__main__":
    main()
