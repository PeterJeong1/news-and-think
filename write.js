// My Column: the weekly column-writing page of News & Think.
// The student picks a story they have read, picks one of its Think & Talk questions,
// and writes a formal opinion column inside a frame. The frame gets lighter every month (5 levels).
// "Check my writing" asks the AI teacher-bot (Gemini, via the Apps Script) for explained feedback, falls back to
// LanguageTool (spelling/grammar) if that is not available, and runs a local formal-style check.
// "Publish" sends the column to a Google Sheet (Apps Script web app, see apps-script/Code.gs).
// Views (by location.hash): ""  -> home,  #story-<id> -> choose a question,  #write-<id>-<q> -> editor,
//                           #paper -> My Newspaper,  #column-<n> -> one published column.
(() => {
  "use strict";

  // Paste the Apps Script web app URL here (ends with /exec). Empty = save on this device only.
  const SHEET_URL = "https://script.google.com/macros/s/AKfycbyY4ZXOMmGAm_PtwZvT3GvyfID6mhwbWQhx7HbCJ9BUnJWkwYS19dythtCW6dAUJ4qKbA/exec";
  const LT_URL = "https://api.languagetool.org/v2/check";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem("mc:" + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
    },
    set(key, value) { try { localStorage.setItem("mc:" + key, JSON.stringify(value)); } catch { /* storage full or blocked */ } },
    del(key) { try { localStorage.removeItem("mc:" + key); } catch { /* ignore */ } },
  };
  const readDone = () => { try { return JSON.parse(localStorage.getItem("nt:done")) || {}; } catch { return {}; } };

  // ---------- The frame: 7 sections x 5 levels ----------
  // [[hint]] = a short blank inside a sentence.  ((hint)) = one or more full sentences.
  // {source} is replaced with the article's source.  `para` groups sections into paragraphs.
  const SECTIONS = [
    {
      key: "lead", para: 1, title: "The Lead",
      job: "Tell the reader what happened in the news.",
      frames: [
        "According to a recent report by {source}, [[what happened, in a few words]]. This development has prompted a wider debate about [[the issue, e.g. whether schools should …]].",
        "According to a recent report by {source}, [[what happened]]. ((Add one sentence with a key detail: a number, a date or a name.)) This development has prompted a wider debate about [[the issue]].",
        "According to {source}, ((Summarise what happened in one or two sentences.)) This raises a pressing question: [[the question, in your own words]]?",
        "((Summarise the news in two sentences. Begin with the most important fact.)) ((Explain why this issue matters.))",
        "((Write a lead of three or four sentences: what happened, why it matters, and the question it raises.))",
      ],
    },
    {
      key: "thesis", para: 1, title: "Your Position",
      job: "State your opinion clearly.",
      frames: [
        "Having carefully considered both sides of the issue, I firmly believe that [[your opinion]].",
        "Having carefully considered both sides of the issue, I firmly believe that ((your opinion, with a brief reason))",
        "[[Choose an opening: \"I am convinced that\" / \"It is my view that\"]] ((your opinion))",
        "((State your position in one clear sentence.))",
        "((State your position.))",
      ],
    },
    {
      key: "body1", para: 2, title: "First Argument",
      job: "Give your strongest reason and support it.",
      frames: [
        "First and foremost, [[your first reason]]. To illustrate, [[an example from the article or your life]].",
        "First and foremost, ((your first reason)) To illustrate, ((an example from the article or your life))",
        "First and foremost, ((your first reason and an example to support it))",
        "((Give your first reason and support it with an example. Begin with a formal linking phrase.))",
        "((First argument))",
      ],
    },
    {
      key: "body2", para: 3, title: "Second Argument",
      job: "Add another reason and explain what it shows.",
      frames: [
        "Furthermore, [[your second reason]]. This suggests that [[what this reason shows]].",
        "Furthermore, ((your second reason)) This suggests that ((what this reason shows))",
        "Furthermore, ((your second reason and why it matters))",
        "((Give your second reason and explain its significance.))",
        "((Second argument))",
      ],
    },
    {
      key: "counter", para: 4, title: "The Other Side",
      job: "Show that you understand the opposite view, then answer it.",
      frames: [
        "Admittedly, some may argue that [[the opposite opinion]]. Nevertheless, [[why you still disagree]].",
        "Admittedly, some may argue that ((the opposite opinion)) Nevertheless, ((why you still disagree))",
        "Admittedly, ((the opposite opinion)) Nevertheless, ((your response))",
        "((Present the opposing view fairly, then respond to it.))",
        "((Counterargument and response))",
      ],
    },
    {
      key: "conclusion", para: 5, title: "Conclusion",
      job: "Restate your view and leave the reader with a final thought.",
      frames: [
        "In conclusion, [[your opinion, in different words]]. Ultimately, [[a final thought or a suggestion]].",
        "In conclusion, ((your opinion, in different words)) Ultimately, ((a final thought or a suggestion))",
        "((Restate your opinion in different words.)) Ultimately, ((a final thought or a suggestion))",
        "((Restate your position and end with a suggestion or a question for the reader.))",
        "((Conclusion))",
      ],
    },
  ];

  const LEVELS = [
    { name: "Guided", about: "Most of each sentence is written for you. Fill in the key words." },
    { name: "Supported", about: "The frame gives you the openings. You write some full sentences." },
    { name: "Developing", about: "Only the linking phrases are given. You write most of each paragraph." },
    { name: "Independent", about: "Each paragraph comes with an instruction. You choose your own words." },
    { name: "Columnist", about: "Only the structure is given. Write like a real columnist." },
  ];

  const PHRASES = [
    { use: "Introducing the news", list: ["According to a recent report by …,", "It has recently been reported that …", "In recent weeks, …", "This development has prompted a wider debate about …"] },
    { use: "Giving your opinion", list: ["I firmly believe that …", "It is my view that …", "I am convinced that …", "There is little doubt that …"] },
    { use: "Adding a point", list: ["First and foremost,", "Furthermore,", "Moreover,", "In addition,"] },
    { use: "Giving an example", list: ["To illustrate,", "For instance,", "A clear example of this is …", "This is evident in …"] },
    { use: "The other side", list: ["Admittedly,", "Some may argue that …", "Nevertheless,", "Although this may be true, …"] },
    { use: "Showing a result", list: ["Consequently,", "As a result,", "This suggests that …", "In light of this,"] },
    { use: "Concluding", list: ["In conclusion,", "Ultimately,", "All things considered,", "It is therefore clear that …"] },
  ];

  // Formal-style rules (checked on this device). Each gives a hint first, then a suggestion.
  const STYLE_RULES = [
    { re: /\b(?:[A-Za-z]+n['’]t|[A-Za-z]+['’](?:re|ve|ll|d|m)|(?:it|that|there|what|he|she|who|let)['’]s)\b/gi, hint: "Formal writing does not use contractions.", tip: "Write the full form, e.g. \"do not\" instead of \"don't\"." },
    { re: /\bI think\b/gi, hint: "\"I think\" sounds informal in a column.", tip: "Try \"I believe\", \"In my view,\" or \"I am convinced that\"." },
    { re: /\b(?:a lot of|lots of)\b/gi, hint: "This expression is informal.", tip: "Try \"many\", \"a great deal of\" or \"numerous\"." },
    { re: /\b(?:really|so much|super|totally)\b/gi, hint: "This word is too casual for formal writing.", tip: "Try \"extremely\", \"highly\" or \"significantly\", or remove it." },
    { re: /\b(?:kids?)\b/gi, hint: "This word is informal.", tip: "Use \"children\" or \"young people\"." },
    { re: /\b(?:stuff|things?)\b/gi, hint: "This word is vague.", tip: "Name the exact thing, or use \"aspects\", \"factors\" or \"issues\"." },
    { re: /\b(?:gonna|wanna|gotta|okay|ok)\b/gi, hint: "This is spoken English, not formal writing.", tip: "Use \"going to\", \"want to\", \"have to\" or \"acceptable\"." },
    { re: /\byou\b/gi, hint: "Avoid talking directly to the reader as \"you\".", tip: "Try \"people\", \"students\" or \"we\"." },
    { re: /!/g, hint: "Columns rarely use exclamation marks.", tip: "End the sentence with a full stop." },
    { re: /\b(?:And|But|So)\b(?=\s)/g, hint: "Starting a sentence with this word is informal.", tip: "Try \"Moreover,\" / \"However,\" / \"Therefore,\"." },
  ];

  const LT_HINTS = {
    TYPOS: "Check the spelling of this word.",
    GRAMMAR: "Something is wrong with the grammar here. Check the verb form, the article (a/an/the) or the word order.",
    PUNCTUATION: "Check the punctuation here.",
    CASING: "Check the capital letters.",
    CONFUSED_WORDS: "This word is easily confused with another word.",
    REDUNDANCY: "Some words here repeat the same idea.",
    COLLOCATIONS: "These words do not usually go together.",
    TYPOGRAPHY: "Check the spacing or punctuation marks.",
  };

  // ---------- State ----------
  let lessons = [], cats = {}, lessonCache = {};
  let sheet = { level: null, start: null, columns: null, loaded: false, error: false };
  let ed = null; // the open editor

  const levelOverride = (() => { const n = +new URLSearchParams(location.search).get("level"); return n >= 1 && n <= 5 ? n : 0; })();

  function localStart() {
    let s = store.get("start", null);
    if (!s) { s = new Date().toISOString().slice(0, 10); store.set("start", s); }
    return s;
  }
  const addMonths = (iso, n) => { const d = new Date(iso + "T00:00:00"); d.setMonth(d.getMonth() + n); return d; };
  function levelInfo() {
    const start = sheet.start || localStart();
    let level = sheet.level;
    if (!level) {
      const s = new Date(start + "T00:00:00"), now = new Date();
      let months = (now.getFullYear() - s.getFullYear()) * 12 + now.getMonth() - s.getMonth();
      if (now.getDate() < s.getDate()) months--;
      level = Math.min(5, Math.max(1, months + 1));
    }
    if (levelOverride) level = levelOverride;
    const next = level < 5 && !sheet.manual && !levelOverride ? addMonths(start, level) : null;
    return { level, next, preview: !!levelOverride };
  }
  const fmtDate = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  // ---------- Data ----------
  async function loadJSON(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(url); return r.json(); }
  async function getLesson(id) {
    if (!lessonCache[id]) lessonCache[id] = await loadJSON("data/lessons/" + encodeURIComponent(id) + ".json");
    return lessonCache[id];
  }
  async function loadSheet() {
    if (!SHEET_URL) { sheet.loaded = true; return; }
    try {
      const r = await fetch(SHEET_URL + "?action=columns", { cache: "no-store" });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "sheet");
      Object.assign(sheet, { level: j.level, start: j.start, manual: j.manual, columns: j.columns, loaded: true, error: false });
    } catch (e) {
      Object.assign(sheet, { loaded: true, error: true });
    }
  }
  const myColumns = () => (sheet.columns || store.get("columns", []));

  // ---------- Views ----------
  function show(view) {
    document.querySelectorAll(".view").forEach((v) => { v.hidden = v.id !== "view-" + view; });
    document.querySelectorAll(".subnav a").forEach((a) => a.setAttribute("aria-current", a.dataset.nav === view ? "page" : "false"));
    document.body.dataset.view = view;
    $("status").hidden = true;
    window.scrollTo(0, 0);
  }

  function renderHome() {
    const { level, next, preview } = levelInfo();
    const cols = myColumns();
    const words = cols.reduce((n, c) => n + (+c.words || 0), 0);
    $("level-card").innerHTML = `
      <p class="mc-kicker">Your level${preview ? " · preview" : ""}</p>
      <div class="level-row">
        <span class="level-num">${level}</span>
        <div><b>${LEVELS[level - 1].name}</b><span>${LEVELS[level - 1].about}</span></div>
      </div>
      <ol class="level-steps">${LEVELS.map((l, i) => `<li class="${i + 1 < level ? "past" : i + 1 === level ? "now" : ""}" title="Level ${i + 1}: ${l.name}"></li>`).join("")}</ol>
      <p class="level-next">${next ? `Level ${level + 1} begins on ${fmtDate(next)}. The frame gets lighter every month.` : level === 5 ? "You have reached the top level." : ""}</p>`;
    $("mc-stats").innerHTML = `<span><b>${cols.length}</b>columns</span><span><b>${words}</b>words written</span>`;
    $("sheet-note").hidden = !(sheet.error || !SHEET_URL);
    $("sheet-note").textContent = sheet.error
      ? "Could not reach the class sheet. Your work will be saved on this device for now."
      : "Your columns are saved on this device.";

    const done = readDone();
    const published = new Set(cols.map((c) => c.lessonId));
    const card = (l) => {
      const c = cats[l.category] || { name: l.category, color: "#545658" };
      return `<a class="story" href="#story-${esc(l.id)}" style="--c:${c.color}">
        <span class="label">${esc(c.name)}</span>
        <h3>${esc(l.title)}</h3>
        <span class="story-tags">${done[l.id] ? '<span class="tag ok">Read</span>' : ""}${published.has(l.id) ? '<span class="tag">Column written</span>' : ""}<span class="tag muted">${esc(l.date)}</span></span>
      </a>`;
    };
    // Stories marked "done" in News & Think (same browser) that have no column yet, newest first.
    const byDate = lessons.slice().sort((a, b) => b.date.localeCompare(a.date));
    const ready = byDate.filter((l) => done[l.id] && !published.has(l.id));
    $("ready-list").innerHTML = ready.map(card).join("");
    $("ready-list").hidden = !ready.length;
    $("ready-empty").hidden = !!ready.length;
    $("ready-count").textContent = ready.length ? String(ready.length) : "";

    const readyIds = new Set(ready.map((l) => l.id));
    const rest = byDate.filter((l) => !readyIds.has(l.id));
    const limit = +($("story-list").dataset.limit || 9);
    $("story-list").innerHTML = rest.slice(0, limit).map(card).join("");
    $("more-stories").hidden = limit >= rest.length;
    show("home");
  }

  async function renderStory(id) {
    const l = await getLesson(id);
    const c = cats[l.category] || { name: l.category, color: "#545658" };
    $("story-head").innerHTML = `<span class="label" style="--c:${c.color}">${esc(c.name)}</span>
      <h1 class="mc-title">${esc(l.title)}</h1><p class="summary">${esc(l.summary)}</p>
      <p><a class="text-link" href="index.html#lesson-${esc(l.id)}">Read the story again →</a></p>`;
    $("question-list").innerHTML = l.questions.map((q, i) => `
      <a class="q-card" href="#write-${esc(l.id)}-${i}">
        <span class="q-num">Question ${i + 1}</span>
        <p>${esc(q.question)}</p>
        <span class="q-go">${store.get(`draft:${l.id}:${i}`, null) ? "Continue writing →" : "Write about this →"}</span>
      </a>`).join("");
    show("story");
  }

  // ---------- Editor ----------
  function parseFrame(frame, source) {
    // -> [{t:"fixed", s}, {t:"short"|"long", hint}]
    const out = [];
    const re = /\[\[(.+?)\]\]|\(\((.+?)\)\)/g;
    let last = 0, m;
    frame = frame.replace(/\{source\}/g, source);
    while ((m = re.exec(frame))) {
      if (m.index > last) out.push({ t: "fixed", s: frame.slice(last, m.index) });
      out.push(m[1] ? { t: "short", hint: m[1] } : { t: "long", hint: m[2] });
      last = re.lastIndex;
    }
    if (last < frame.length) out.push({ t: "fixed", s: frame.slice(last) });
    return out;
  }

  async function renderEditor(id, q) {
    const l = await getLesson(id);
    if (!l.questions[q]) { location.hash = "#story-" + id; return; }
    const { level, preview } = levelInfo();
    const key = `draft:${id}:${q}`;
    const saved = store.get(key, null);
    const lvl = saved && saved.level ? saved.level : level; // a draft keeps the level it was started at
    ed = { l, q, key, level: preview ? level : lvl, parts: [], errors: [], checked: saved ? saved.checked : false,
      draftText: saved ? saved.draftText : "", errorsFirst: saved ? saved.errorsFirst : 0, values: saved ? saved.values : {},
      scoreFirst: saved && saved.scoreFirst != null ? saved.scoreFirst : null, checks: saved ? saved.checks || 0 : 0,
      scores: saved && Array.isArray(saved.scores) ? saved.scores : [] };
    if (preview) ed.values = saved && saved.level === level ? saved.values : {};

    const c = cats[l.category] || { name: l.category, color: "#545658" };
    $("ed-head").innerHTML = `
      <p class="meta-line"><span class="label" style="--c:${c.color}">${esc(c.name)}</span><span class="bar"></span>
        Level ${ed.level} · ${LEVELS[ed.level - 1].name}<span class="bar"></span><a class="text-link" href="index.html#lesson-${esc(l.id)}" target="_blank" rel="noopener">Read the story again</a></p>
      <div class="ed-question"><span>Your question</span><p>${esc(l.questions[q].question)}</p></div>`;

    const source = l.source_name || "the news";
    let html = `<label class="byline-row">By <input id="byline" maxlength="40" autocomplete="off" placeholder="Your name" value="${esc(store.get("name", ""))}"></label>
      <div class="sec sec-headline"><div class="sec-title"><b>Headline</b><span>A short, strong title for your column.</span></div>
      <div class="frame"><span class="blank short headline" contenteditable="plaintext-only" spellcheck="false" data-i="0" data-ph="Your headline"></span></div></div>`;
    ed.parts.push({ t: "short", hint: "headline", sec: "headline" });
    for (const s of SECTIONS) {
      const segs = parseFrame(s.frames[ed.level - 1], source);
      const solo = segs.length === 1 && segs[0].t === "long";
      html += `<div class="sec"><div class="sec-title"><b>${s.title}</b><span>${s.job}</span></div><div class="frame${solo ? " solo" : ""}">`;
      for (const g of segs) {
        if (g.t === "fixed") { html += `<span class="fixed">${esc(g.s)}</span>`; ed.parts.push({ ...g, sec: s.key }); continue; }
        const i = ed.parts.length;
        ed.parts.push({ ...g, sec: s.key });
        html += `<span class="blank ${g.t}" contenteditable="plaintext-only" spellcheck="false" data-i="${i}" data-ph="${esc(g.hint)}"></span>`;
      }
      html += `</div></div>`;
    }
    $("ed-body").innerHTML = html;
    document.querySelectorAll("#ed-body .blank").forEach((b) => {
      const v = ed.values[b.dataset.i];
      if (v) b.textContent = v;
    });

    $("word-bank").innerHTML = (l.glossary || []).map((g) => `<button type="button" class="wb" data-w="${esc(g.word)}" title="${esc(g.definition)}">${esc(g.word)}</button>`).join("") || '<p class="muted">No words for this story.</p>';
    $("phrase-bank").innerHTML = PHRASES.map((p, i) => `<details${i < 2 ? " open" : ""}><summary>${p.use}</summary><ul>${p.list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>`).join("");
    $("check-result").innerHTML = "";
    $("publish-box").hidden = true;
    updateCounts();
    show("write");
  }

  const blankEls = () => [...document.querySelectorAll("#ed-body .blank")];
  const words = (s) => (s.match(/[A-Za-z']+/g) || []).length;

  function collectValues() {
    const v = {};
    blankEls().forEach((b) => { v[b.dataset.i] = b.textContent.replace(/\s+/g, " ").trim(); });
    return v;
  }
  function saveDraft() {
    ed.values = collectValues();
    store.set(ed.key, { level: ed.level, values: ed.values, checked: ed.checked, draftText: ed.draftText, errorsFirst: ed.errorsFirst,
      scoreFirst: ed.scoreFirst, checks: ed.checks, scores: ed.scores, at: Date.now() });
  }

  // Build the full column. Returns text + where each blank sits in it.
  function buildText(values) {
    let text = "", ranges = [];
    const add = (s) => { text += s; };
    ed.parts.forEach((p, i) => {
      if (p.sec === "headline") { ranges.push({ i, start: 0, end: (values[i] || "").length }); add((values[i] || "") + "\n\n"); return; }
      const prev = ed.parts[i - 1];
      if (prev && prev.sec !== p.sec) {
        const ps = SECTIONS.find((s) => s.key === prev.sec), cs = SECTIONS.find((s) => s.key === p.sec);
        if (ps && cs) add(ps.para === cs.para ? " " : "\n\n");
      }
      if (p.t === "fixed") { add(p.s); return; }
      let v = values[i] || "";
      // a sentence blank followed by more text should end with a space
      if (v && p.t === "long" && ed.parts[i + 1] && ed.parts[i + 1].t === "fixed" && ed.parts[i + 1].sec === p.sec && !/^\s/.test(ed.parts[i + 1].s)) v += " ";
      ranges.push({ i, start: text.length, end: text.length + v.trimEnd().length });
      add(v);
    });
    text = text.replace(/[ \t]+\n/g, "\n").replace(/ {2,}/g, " ");
    return { text, ranges };
  }
  // Column text without the headline (what gets published as the body).
  const columnBody = (values) => buildText(values).text.split("\n\n").slice(1).join("\n\n").trim();

  function updateCounts() {
    const v = collectValues();
    const written = Object.values(v).reduce((n, s) => n + words(s), 0);
    const empty = Object.values(v).filter((s) => !s).length;
    $("count").innerHTML = `<b>${written}</b> words written by you${empty ? ` · <span>${empty} blank${empty > 1 ? "s" : ""} left</span>` : ""}`;
    // "Check my writing" opens only when every blank is filled
    const btn = $("btn-check");
    if (!btn.classList.contains("busy")) {
      btn.disabled = empty > 0;
      btn.title = empty ? `Fill in every blank first (${empty} left).` : "";
    }
    const all = Object.values(v).join(" ").toLowerCase();
    document.querySelectorAll("#word-bank .wb").forEach((w) => {
      const stem = w.dataset.w.toLowerCase().replace(/(es|s|ed|d)$/, "");
      w.classList.toggle("used", stem.length > 2 && all.includes(stem));
    });
    return { written, empty };
  }

  // Caret helpers for contenteditable blanks.
  function caretOffset(el) {
    const sel = getSelection();
    if (!sel.rangeCount || !el.contains(sel.anchorNode)) return null;
    const r = sel.getRangeAt(0).cloneRange(), pre = document.createRange();
    pre.selectNodeContents(el); pre.setEnd(r.endContainer, r.endOffset);
    return pre.toString().length;
  }
  function setCaret(el, off) {
    // walk the text nodes (the blank may contain <mark> elements)
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node, last = null;
    while ((node = w.nextNode())) {
      last = node;
      if (off <= node.length) break;
      off -= node.length;
    }
    if (!last) return;
    const r = document.createRange();
    r.setStart(last, Math.min(off, last.length)); r.collapse(true);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }

  // After the student edits a blank that has underlines: drop only the underline they changed,
  // keep the others (with their new positions), and re-number every mark so each one still opens its own hint.
  function refreshMarks(b) {
    const i = +b.dataset.i;
    const kept = [];
    let pos = 0;
    for (const node of b.childNodes) {
      const t = node.textContent;
      if (node.nodeName === "MARK") {
        const e = ed.errors[+node.dataset.e];
        const k = e && e.text ? t.indexOf(e.text) : -1;
        if (e && k !== -1) { e.off = pos + k; kept.push(e); }
      }
      pos += t.length;
    }
    ed.errors = ed.errors.filter((e) => e.blank !== i).concat(kept);
    paintErrors();
  }

  function paintErrors() {
    blankEls().forEach((b) => {
      const i = +b.dataset.i, txt = b.textContent;
      const errs = ed.errors.filter((e) => e.blank === i).sort((a, b2) => a.off - b2.off);
      if (!errs.length) { if (b.querySelector("mark")) b.textContent = txt; return; }
      let html = "", pos = 0;
      for (const e of errs) {
        if (e.off < pos) continue;
        e.text = txt.slice(e.off, e.off + e.len);
        html += esc(txt.slice(pos, e.off)) + `<mark class="err ${e.kind}" data-e="${ed.errors.indexOf(e)}">${esc(e.text)}</mark>`;
        pos = e.off + e.len;
      }
      b.innerHTML = html + esc(txt.slice(pos));
    });
  }

  function styleCheck(text, ranges) {
    const out = [];
    for (const r of ranges) {
      const s = text.slice(r.start, r.end);
      for (const rule of STYLE_RULES) {
        rule.re.lastIndex = 0;
        let m;
        while ((m = rule.re.exec(s))) out.push({ blank: r.i, off: m.index, len: m[0].length, kind: "style", hint: rule.hint, more: rule.tip });
      }
    }
    return out;
  }

  // "Better expression" suggestions are not mistakes, so they do not count as issues left
  const realErrors = () => ed.errors.filter((e) => e.kind !== "better").length;

  // Score out of 100:
  //   Accuracy 60  (spelling -2, grammar -3, word choice -3; never below 40)
  //   Formal style 15  (-3 per issue; never below 0)
  //   Expression bonus, no limit  (+3 per Word bank word used, +2 per strong expression the AI found)
  // The total stops at 100, so bonus points can make up for lost points. "Better expression" ideas cost nothing.
  const SCORE = { acc: 60, accFloor: 40, style: 15, cost: { Spelling: 2, Grammar: 3, "Word choice": 3 }, styleCost: 3, wb: 3, good: 2 };
  function scoreColumn(values, goods) {
    let accLost = 0, styleN = 0;
    const lost = { Spelling: 0, Grammar: 0, "Word choice": 0 };
    for (const e of ed.errors) {
      if (e.kind === "better") continue;
      if (e.kind === "style") { styleN++; continue; }
      // a mark can hold more than one mistake: each one counts
      const parts = e.parts && e.parts.length ? e.parts : [{ label: e.kind === "spell" ? "Spelling" : "Grammar" }];
      for (const p of parts) {
        const lab = p.label in SCORE.cost ? p.label : (p.label === "Formal style" ? null : "Grammar");
        if (!lab) { styleN++; continue; }
        lost[lab]++; accLost += SCORE.cost[lab];
      }
    }
    const acc = Math.max(SCORE.accFloor, SCORE.acc - accLost);
    const style = Math.max(0, SCORE.style - SCORE.styleCost * styleN);
    // Word bank words the student wrote in their own blanks (each word once)
    const own = Object.values(values).join(" ").toLowerCase();
    const bonus = [];
    const wbStems = [];
    document.querySelectorAll("#word-bank .wb").forEach((w) => {
      const word = w.dataset.w, stem = word.toLowerCase().replace(/(es|s|ed|d)$/, "");
      if (stem.length > 2 && new RegExp("\\b" + stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(own)) {
        wbStems.push(stem);
        bonus.push({ pts: SCORE.wb, type: "Word bank", text: word, why: "" });
      }
    });
    for (const g of goods || []) {
      // do not pay twice for a Word bank word
      if (wbStems.some((s) => g.quote.toLowerCase().includes(s))) continue;
      bonus.push({ pts: SCORE.good, type: "Strong expression", text: g.quote, why: g.why });
    }
    const bonusPts = bonus.reduce((n, b) => n + b.pts, 0);
    const raw = acc + style + bonusPts;
    return { acc, accLost, lost, style, styleN, bonus, bonusPts, raw, total: Math.min(100, raw) };
  }

  function scoreHtml(sc) {
    const lostTxt = Object.entries(sc.lost).filter(([, n]) => n).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(", ");
    const first = ed.scoreFirst, diff = sc.total - first;
    const change = first != null && ed.checks > 1
      ? `<p class="score-change">First check <b>${first}</b> → Now <b>${sc.total}</b>${diff > 0 ? ` <span class="up">+${diff}</span>` : diff < 0 ? ` <span class="down">${diff}</span>` : ""}</p>` : "";
    const bar = (v, max, cls) => `<span class="score-bar ${cls}"><i style="width:${Math.round((v / max) * 100)}%"></i></span>`;
    return `<div class="score-card">
      <div class="score-top"><div class="score-big"><b>${sc.total}</b><span>/100</span></div>${change}</div>
      <div class="score-row"><span class="score-name"><span class="dot spell"></span>Accuracy</span>${bar(sc.acc, SCORE.acc, "spell")}<b>${sc.acc}/${SCORE.acc}</b>
        <small>${sc.accLost ? `−${sc.accLost}: ${lostTxt}${SCORE.acc - sc.accLost < SCORE.accFloor ? ` (but Accuracy never goes below ${SCORE.accFloor})` : ""}` : "No spelling or grammar mistakes!"}</small></div>
      <div class="score-row"><span class="score-name"><span class="dot style"></span>Formal style</span>${bar(sc.style, SCORE.style, "style")}<b>${sc.style}/${SCORE.style}</b>
        <small>${sc.styleN ? `−${SCORE.style - sc.style}: ${sc.styleN} informal word${sc.styleN > 1 ? "s" : ""}` : "Nicely formal!"}</small></div>
      <div class="score-row bonus"><span class="score-name"><span class="dot bonus"></span>Expression bonus</span><b class="score-plus">+${sc.bonusPts}</b></div>
      ${sc.bonus.length
        ? `<ul class="bonus-list">${sc.bonus.map((b) => `<li><b>+${b.pts}</b> ${b.type}: <i>${esc(b.text)}</i>${b.why ? ` <span class="muted">(${esc(b.why)})</span>` : ""}</li>`).join("")}</ul>`
        : `<p class="bonus-hint">Use words from the Word bank (+${SCORE.wb} each) or strong expressions (+${SCORE.good} each) to earn bonus points.</p>`}
      ${sc.raw > 100 ? `<p class="bonus-hint">Your points add up to ${sc.raw}, but 100 is the top score. Amazing!</p>` : ""}
      <details class="score-how"><summary>How is my score made?</summary>
        <p>Accuracy starts at 60: spelling −2, grammar −3, word choice −3 (it never goes below 40). Formal style starts at 15: −3 for each informal word.
        Bonus points have no limit: +3 for each Word bank word, +2 for each strong expression. Your total can reach 100, so bonus points can win back lost points. Green "Better expression" ideas never cost points.</p></details>
    </div>`;
  }

  async function checkWriting() {
    const btn = $("btn-check");
    const values = collectValues();
    const { text, ranges } = buildText(values);
    const left = Object.values(values).filter((s) => !s).length;
    if (left) { $("check-result").innerHTML = `<p class="warn">Fill in every blank first (${left} left).</p>`; return; }
    btn.disabled = true; btn.classList.add("busy"); btn.textContent = "Checking…";
    $("check-result").innerHTML = '<p>Your teacher-bot is reading your column… (about 10 seconds)</p>';
    const aiPromise = aiFeedback(text, ranges);
    let ltErrs = [], ltFailed = false;
    try {
      const body = new URLSearchParams({ text, language: "en-US", disabledRules: "WHITESPACE_RULE,EN_QUOTES,DASH_RULE" });
      const r = await fetch(LT_URL, { method: "POST", body });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      for (const m of j.matches) {
        const rg = ranges.find((x) => m.offset >= x.start && m.offset < x.end);
        if (!rg) continue; // a problem in the given frame text, not the student's words
        const cat = (m.rule && m.rule.category && m.rule.category.id) || "GRAMMAR";
        const kind = cat === "TYPOS" ? "spell" : "grammar";
        ltErrs.push({ blank: rg.i, off: m.offset - rg.start, len: Math.max(1, Math.min(m.length, rg.end - m.offset)), kind,
          hint: LT_HINTS[cat] || LT_HINTS.GRAMMAR, more: m.message, fixes: (m.replacements || []).slice(0, 3).map((x) => x.value) });
      }
    } catch { ltFailed = true; }
    const ai = await aiPromise;
    if (ai) {
      // keep the earlier feedback for blanks the student has not changed, so the rules do not seem to move between checks
      const copy = (e) => ({ ...e, fixes: (e.fixes || []).slice(), parts: (e.parts || []).map((p) => ({ ...p })) });
      const texts = {};
      ranges.forEach((r) => { texts[r.i] = text.slice(r.start, r.end); });
      const prev = ed.aiPrev && ed.aiPrev.key === ed.key + ":" + ed.level ? ed.aiPrev : null;
      if (prev) {
        const same = (i) => prev.texts[i] === texts[i];
        ai.errs = ai.errs.filter((e) => !same(e.blank)).concat(prev.errs.filter((e) => same(e.blank)).map(copy));
        ai.goods = ai.goods.filter((g) => !same(g.blank)).concat(prev.goods.filter((g) => same(g.blank)).map((g) => ({ ...g })));
      }
      ed.aiPrev = { key: ed.key + ":" + ed.level, texts, errs: ai.errs.map(copy), goods: ai.goods.map((g) => ({ ...g })) };
      ltErrs = ai.errs; ltFailed = false;
    }
    const st = styleCheck(text, ranges);
    // drop style marks that overlap a spelling/grammar mark
    ed.errors = ltErrs.concat(st.filter((s) => !ltErrs.some((e) => e.blank === s.blank && s.off < e.off + e.len && e.off < s.off + s.len)));
    ed.checks = (ed.checks || 0) + 1;
    if (!ed.checked) { ed.checked = true; ed.draftText = text; ed.errorsFirst = realErrors(); }
    saveDraft();
    paintErrors();
    btn.classList.remove("busy"); btn.textContent = "Check my writing"; updateCounts();

    const n = (k) => ed.errors.filter((e) => e.kind === k).length;
    const sg = n("spell") + n("grammar"), sy = n("style"), bt = n("better");
    const aiBox = ai ? `${ai.praise ? `<p class="good"><b>Well done:</b> ${esc(ai.praise)}</p>` : ""}${ai.tip ? `<p><b>Next step:</b> ${esc(ai.tip)}</p>` : ""}${ai.missed.length ? `<p><b>Also look at:</b></p><ul class="ai-missed">${ai.missed.map((e) => `<li>"${esc(e.quote)}": ${esc(e.why || "")}${e.kind === "natural" && e.better ? ` Try: <b>${esc(e.better)}</b>` : ""}</li>`).join("")}</ul>` : ""}` : "";
    let scoreBox = "";
    if (!ltFailed) {
      const sc = scoreColumn(values, ai ? ai.goods : []);
      if (ed.scoreFirst == null) ed.scoreFirst = sc.total;
      ed.scoreNow = sc.total;
      ed.scores.push(sc.total);
      saveDraft();
      scoreBox = scoreHtml(sc);
    }
    $("check-result").innerHTML = scoreBox + (ltFailed
      ? `<p class="warn">The spelling and grammar checker is not available right now, so there is no score this time. Formal style: <b>${sy}</b> to look at.</p>`
      : ed.errors.length
        ? `<p><span class="dot spell"></span>Spelling &amp; grammar: <b>${sg}</b> <span class="dot style"></span>Formal style: <b>${sy}</b>${bt ? ` <span class="dot better"></span>Better expressions: <b>${bt}</b>` : ""}. Tap an underlined word to see why, then fix it yourself.</p>`
        : `<p class="good">No problems found. Your column is ready to publish.</p>`) + aiBox;
  }

  // AI feedback through the Apps Script (Gemini). Returns null if it is not available, so LanguageTool is used instead.
  async function aiFeedback(text, ranges) {
    if (!SHEET_URL) return null;
    let marked = "", pos = 0;
    for (const r of ranges) {
      if (r.end <= r.start) continue;
      marked += text.slice(pos, r.start) + "[[" + text.slice(r.start, r.end) + "]]"; pos = r.end;
    }
    marked += text.slice(pos);
    try {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 40000);
      const r = await fetch(SHEET_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action: "feedback", text: marked }), signal: ctl.signal });
      clearTimeout(timer);
      const j = await r.json();
      if (!j.ok) { console.warn("AI feedback:", j.error, j.detail || ""); return null; }
      const kinds = { spelling: "spell", grammar: "grammar", word: "grammar", style: "style", natural: "better" };
      const labels = { spelling: "Spelling", grammar: "Grammar", word: "Word choice", style: "Formal style", natural: "Better expression" };
      const errs = [], missed = [];
      // errors first, so a longer "natural" suggestion never hides an error
      const issues = (j.issues || []).slice().sort((a, b) => (a.kind === "natural") - (b.kind === "natural"));
      const overlaps = (e, blank, off, len) => e.blank === blank && off < e.off + e.len && e.off < off + len;
      for (const it of issues) {
        const q = String(it.quote || "").trim(); if (!q) continue;
        const part = { label: labels[it.kind] || "Grammar", hint: it.why || "Look at this part again.", fix: it.better && it.better !== q ? it.better : "" };
        // prefer a spot that is free; remember the first spot inside the student's words in case every one is taken
        let found = null, busy = null, from = 0, at;
        while (!found && (at = text.indexOf(q, from)) !== -1) {
          const rg = ranges.find((x) => at >= x.start && at + q.length <= x.end);
          if (rg) {
            const hit = errs.find((e) => overlaps(e, rg.i, at - rg.start, q.length));
            if (!hit) found = { rg, at }; else if (!busy) busy = { e: hit, off: at - rg.start };
          }
          from = at + 1;
        }
        if (found) {
          errs.push({ blank: found.rg.i, off: found.at - found.rg.start, len: q.length, kind: kinds[it.kind] || "grammar", label: part.label,
            hint: part.hint, more: "", fixes: part.fix ? [part.fix] : [], parts: [part] });
        } else if (busy && it.kind !== "natural") {
          // a second mistake in the same words: join it to that mark, so every mistake shows after one check
          const e = busy.e, end = Math.max(e.off + e.len, busy.off + q.length);
          e.off = Math.min(e.off, busy.off); e.len = end - e.off;
          e.parts.push(part);
        } else missed.push(it);
      }
      // strong words the AI liked (bonus points): only inside the student's words and never on top of a mistake
      const goods = [];
      for (const g of j.good || []) {
        const q = String(g.quote || "").trim(); if (!q) continue;
        let from = 0, at;
        while ((at = text.indexOf(q, from)) !== -1) {
          const rg = ranges.find((x) => at >= x.start && at + q.length <= x.end);
          if (rg && !errs.some((e) => e.kind !== "better" && overlaps(e, rg.i, at - rg.start, q.length))
            && !goods.some((x) => x.quote.toLowerCase() === q.toLowerCase())) { goods.push({ blank: rg.i, quote: q, why: g.why || "" }); break; }
          from = at + 1;
        }
      }
      return { errs, goods, missed, praise: j.praise, tip: j.tip };
    } catch (err) { console.warn("AI feedback failed", err); return null; }
  }

  function openPop(mark) {
    const e = ed.errors[+mark.dataset.e]; if (!e) return;
    const pop = $("pop");
    const label = e.label || { spell: "Spelling", grammar: "Grammar", style: "Formal style" }[e.kind];
    if (e.parts && e.parts.length > 1) {
      // several mistakes in the same words: list them all, numbered
      pop.innerHTML = `<span class="pop-kind ${e.kind}">${e.parts.length} mistakes here</span>
        <ol class="pop-list">${e.parts.map((p) => `<li><b>${esc(p.label)}:</b> ${esc(p.hint)}</li>`).join("")}</ol>
        <button type="button" class="pop-more">Show the answers</button>
        <div class="pop-answer" hidden><ol class="pop-list">${e.parts.map((p) => `<li>${p.fix ? `Try: <b>${esc(p.fix)}</b>` : "Fix it yourself."}</li>`).join("")}</ol></div>`;
    } else pop.innerHTML =`<span class="pop-kind ${e.kind}">${label}</span><p>${esc(e.hint)}</p>
      <button type="button" class="pop-more">${e.label ? "Show a better version" : "Show me more"}</button>
      <div class="pop-answer" hidden>${e.more ? `<p>${esc(e.more)}</p>` : ""}${e.fixes && e.fixes.length ? `<p>${e.label ? "Better" : "Try"}: ${e.fixes.map((f) => `<b>${esc(f)}</b>`).join(" / ")}</p>` : ""}</div>`;
    pop.hidden = false;
    const r = mark.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left + scrollX, scrollX + document.documentElement.clientWidth - pop.offsetWidth - 8)) + "px";
    pop.style.top = r.bottom + scrollY + 8 + "px";
    pop.querySelector(".pop-more").onclick = () => { pop.querySelector(".pop-answer").hidden = false; pop.querySelector(".pop-more").hidden = true; };
  }

  function preparePublish() {
    const { empty } = updateCounts();
    const name = $("byline").value.trim();
    const box = $("publish-box");
    const issues = [];
    if (!name) issues.push("Write your name next to \"By\".");
    if (empty) issues.push(`Fill in every blank (${empty} left).`);
    if (!ed.checked) issues.push("Check your writing at least once.");
    if (issues.length) { box.innerHTML = `<p class="warn">${issues.join(" ")}</p>`; box.hidden = false; return; }
    const left = realErrors();
    box.innerHTML = left
      ? `<p class="warn">There ${left === 1 ? "is still 1 underlined word" : `are still ${left} underlined words`}. You can fix them or publish now.</p><button class="btn primary" id="btn-confirm">Publish anyway</button>`
      : `<p>Your column will appear in <b>My Newspaper</b>.</p><button class="btn primary" id="btn-confirm">Publish my column</button>`;
    box.hidden = false;
    $("btn-confirm").onclick = publish;
  }

  async function publish() {
    const btn = $("btn-confirm"); btn.disabled = true; btn.textContent = "Publishing…";
    const values = collectValues();
    const used = [...document.querySelectorAll("#word-bank .wb.used")].map((w) => w.dataset.w);
    const col = {
      id: `${ed.l.id}:${ed.q}:${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      name: $("byline").value.trim(),
      lessonId: ed.l.id, lessonTitle: ed.l.title, category: ed.l.category,
      question: ed.l.questions[ed.q].question,
      level: ed.level,
      headline: values[0] || "",
      text: columnBody(values),
      draft: ed.draftText,
      errorsFirst: ed.errorsFirst, errorsLeft: realErrors(),
      words: Object.values(values).reduce((n, s) => n + words(s), 0),
      wordBank: used.join(", "),
      scores: ed.scores.join(","),
      comment: "",
    };
    let sent = false;
    if (SHEET_URL) {
      try {
        const r = await fetch(SHEET_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action: "publish", column: col }) });
        const j = await r.json(); sent = !!j.ok;
      } catch { sent = false; }
    }
    const local = store.get("columns", []); local.unshift({ ...col, sent }); store.set("columns", local);
    if (sheet.columns) sheet.columns.unshift(col);
    store.del(ed.key);
    location.hash = "#column-0";
    if (SHEET_URL && !sent) setTimeout(() => alertBar("Could not reach the class sheet. The column was saved on this device."), 50);
  }

  function alertBar(msg) { const a = $("alert"); a.textContent = msg; a.hidden = false; setTimeout(() => { a.hidden = true; }, 6000); }

  // ---------- My Newspaper ----------
  function renderPaper() {
    const cols = myColumns();
    $("paper-list").innerHTML = cols.length ? cols.map((c, n) => {
      const cat = cats[c.category] || { name: c.category, color: "#545658" };
      return `<a class="paper-item" href="#column-${n}" style="--c:${cat.color}">
        <span class="label">${esc(cat.name)}</span>
        <h3>${esc(c.headline || "Untitled")}</h3>
        <p>${esc(String(c.text).split("\n")[0].slice(0, 160))}…</p>
        <span class="story-tags"><span class="tag muted">${esc(fmtDate(new Date(c.date + "T00:00:00")))}</span><span class="tag muted">Level ${esc(c.level)}</span>${parseScores(c.scores).length ? `<span class="tag muted">Score ${parseScores(c.scores).slice(-1)[0]}</span>` : ""}${c.comment ? '<span class="tag ok">Teacher\'s note</span>' : ""}</span>
      </a>`;
    }).join("") : `<p class="muted">No columns yet. <a class="text-link" href="#">Write your first one →</a></p>`;
    show("paper");
  }

  const parseScores = (s) => String(s == null ? "" : s).split(",").filter((x) => x.trim() !== "").map(Number).filter((x) => !isNaN(x));

  // Line chart of the score at every "Check my writing" before the column was published.
  function scoreChart(scores) {
    if (!scores.length) return "";
    const W = 560, H = 210, L = 40, R = 24, T = 30, B = 34;
    const lo = Math.max(0, Math.floor((Math.min(...scores) - 10) / 10) * 10);
    const P = 28; // keep the first and last points away from the axis labels
    const x = (i) => scores.length === 1 ? L + (W - L - R) / 2 : L + P + (i * (W - L - R - 2 * P)) / (scores.length - 1);
    const y = (v) => T + ((100 - v) * (H - T - B)) / (100 - lo);
    const step = 100 - lo > 40 ? 20 : 10;
    let grid = "";
    for (let v = 100; v >= lo; v -= step) grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="sc-grid"/><text x="${L - 8}" y="${y(v) + 4}" class="sc-axis" text-anchor="end">${v}</text>`;
    const pts = scores.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    const best = Math.max(...scores), bestI = scores.lastIndexOf(best);
    const show = new Set([0, scores.length - 1, bestI]); // label first, last and best only
    const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
    const dots = scores.map((v, i) => `<g class="sc-pt"><title>${ord(i + 1)} check: ${v} points</title>
        <circle cx="${x(i)}" cy="${y(v)}" r="14" class="sc-hit"/><circle cx="${x(i)}" cy="${y(v)}" r="5" class="sc-dot"/>
        ${show.has(i) ? `<text x="${x(i)}" y="${y(v) - 12}" class="sc-val" text-anchor="middle">${v}</text>` : ""}
        <text x="${x(i)}" y="${H - 10}" class="sc-axis" text-anchor="middle">${ord(i + 1)}</text></g>`).join("");
    const first = scores[0], last = scores[scores.length - 1], d = last - first;
    return `<section class="score-chart">
      <h2>My score while editing</h2>
      <p class="sc-sum">${scores.length === 1 ? `Checked once: <b>${last}</b> points.` : `<b>${first}</b> → <b>${last}</b>${d > 0 ? ` <span class="up">+${d}</span>` : d < 0 ? ` <span class="down">${d}</span>` : ""} in ${scores.length} checks.${d > 0 ? " Every fix counted!" : ""}`}</p>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Score at each check: ${scores.join(", ")}">${grid}
        ${scores.length > 1 ? `<polyline points="${pts}" class="sc-line"/>` : ""}${dots}</svg>
      <p class="sc-table">${scores.map((v, i) => `${ord(i + 1)} check: ${v}`).join(" · ")}</p>
    </section>`;
  }

  function renderColumn(n) {
    const c = myColumns()[n];
    if (!c) { location.hash = "#paper"; return; }
    const cat = cats[c.category] || { name: c.category, color: "#545658" };
    $("column").innerHTML = `
      <p class="meta-line"><span class="label" style="--c:${cat.color}">${esc(cat.name)} · Column</span><span class="bar"></span>${esc(fmtDate(new Date(c.date + "T00:00:00")))}</p>
      <h1 class="mc-title">${esc(c.headline || "Untitled")}</h1>
      <p class="col-by">By <b>${esc(c.name || "")}</b> · Level ${esc(c.level)}</p>
      <div class="col-body">${String(c.text).split(/\n\n+/).map((p) => `<p>${esc(p)}</p>`).join("")}</div>
      <aside class="col-q"><span>Written in response to</span><p>${esc(c.question)}</p><a class="text-link" href="index.html#lesson-${esc(c.lessonId)}">${esc(c.lessonTitle)}</a></aside>
      ${c.comment ? `<aside class="col-note"><span>Teacher's note</span><p>${esc(c.comment)}</p></aside>` : ""}
      ${scoreChart(parseScores(c.scores))}
      <p class="col-stats">${c.errorsFirst !== undefined && c.errorsFirst !== "" ? `Fixed ${Math.max(0, c.errorsFirst - c.errorsLeft)} of ${c.errorsFirst} issues found in the first check · ` : ""}${esc(c.words)} words written</p>`;
    show("column");
  }

  // ---------- Router & events ----------
  async function route() {
    $("pop").hidden = true;
    const h = decodeURIComponent(location.hash.slice(1));
    try {
      let m;
      if ((m = h.match(/^write-(.+)-(\d)$/))) await renderEditor(m[1], +m[2]);
      else if ((m = h.match(/^story-(.+)$/))) await renderStory(m[1]);
      else if (h === "paper") renderPaper();
      else if ((m = h.match(/^column-(\d+)$/))) renderColumn(+m[1]);
      else renderHome();
    } catch (e) {
      $("status").hidden = false; $("status").textContent = "Something went wrong. Please go back and try again.";
    }
  }

  document.addEventListener("input", (e) => {
    const b = e.target.closest && e.target.closest("#ed-body .blank");
    if (b) {
      if (b.querySelector("mark")) {
        const off = caretOffset(b);
        refreshMarks(b);
        if (off != null) setCaret(b, off);
        $("pop").hidden = true;
      }
      if (!b.textContent) b.innerHTML = "";
      updateCounts(); saveDraft();
    }
    if (e.target.id === "byline") store.set("name", e.target.value.trim());
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.closest && e.target.closest("#ed-body .blank")) {
      e.preventDefault();
      const all = blankEls(), i = all.indexOf(e.target.closest(".blank"));
      if (all[i + 1]) all[i + 1].focus();
    }
  });
  document.addEventListener("paste", (e) => {
    const b = e.target.closest && e.target.closest("#ed-body .blank");
    if (!b) return;
    e.preventDefault();
    document.execCommand("insertText", false, (e.clipboardData.getData("text/plain") || "").replace(/\s+/g, " "));
  });
  document.addEventListener("click", (e) => {
    const mark = e.target.closest("mark.err");
    if (mark) { openPop(mark); return; }
    if (!e.target.closest("#pop")) $("pop").hidden = true;
    const wb = e.target.closest(".wb");
    if (wb) { wb.classList.toggle("show-def"); }
  });
  $("btn-check").addEventListener("click", checkWriting);
  $("btn-publish").addEventListener("click", preparePublish);
  $("more-stories").addEventListener("click", () => { const s = $("story-list"); s.dataset.limit = (+(s.dataset.limit || 9) + 9); renderHome(); });
  window.addEventListener("hashchange", route);

  (async () => {
    try {
      const [ls, cs] = await Promise.all([loadJSON("data/lessons.json"), loadJSON("data/categories.json"), loadSheet()]);
      lessons = ls; cs.forEach((c) => { cats[c.key] = c; });
    } catch {
      $("status").textContent = "Could not load the stories. Please refresh the page."; return;
    }
    route();
  })();
})();
