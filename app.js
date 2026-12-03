// News & Think — renders lessons from data/lessons.json and data/lessons/<id>.json.
// Article text marks glossary words as [[word]]; the lesson's glossary explains each one.

const $ = (id) => document.getElementById(id);

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let glossary = new Map();

async function getJson(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

function renderParagraph(text) {
  // Escape first, then turn [[word]] into hoverable spans.
  return escapeHtml(text).replace(/\[\[([^\]]+)\]\]/g, (_, word) => {
    const key = word.toLowerCase();
    if (!glossary.has(key)) return word;
    return `<span class="w" tabindex="0" data-key="${escapeHtml(key)}">${word}</span>`;
  });
}

function renderLesson(lesson) {
  glossary = new Map(
    (lesson.glossary || []).map((g) => [g.word.toLowerCase(), g])
  );

  const date = new Date(lesson.date + "T00:00:00");
  const dateText = date.toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "short" });
  $("meta").innerHTML = lesson.source_url
    ? `${escapeHtml(dateText)} · 출처 Source: <a href="${escapeHtml(lesson.source_url)}" target="_blank" rel="noopener">${escapeHtml(lesson.source_name)}</a>`
    : `${escapeHtml(dateText)} · ${escapeHtml(lesson.source_name)}`;
  $("title").textContent = lesson.title;
  $("summary").textContent = lesson.summary || "";

  $("parts").innerHTML = lesson.parts
    .map((part, i) => `
      <section class="part">
        <h3>Part ${i + 1}</h3>
        <h4>${escapeHtml(part.heading)}</h4>
        ${part.paragraphs.map((p) => `<p>${renderParagraph(p)}</p>`).join("")}
      </section>`)
    .join("");

  $("questions").innerHTML = lesson.questions
    .map((q) => `
      <li>
        <span class="q">${escapeHtml(q.question)}</span>
        ${q.follow_up ? `<span class="follow">↳ ${escapeHtml(q.follow_up)}</span>` : ""}
      </li>`)
    .join("");

  $("source").innerHTML = lesson.source_url
    ? `출처 Source — this lesson is a summary of: <a href="${escapeHtml(lesson.source_url)}" target="_blank" rel="noopener">${escapeHtml(lesson.source_title || lesson.source_name)}</a> (${escapeHtml(lesson.source_name)})`
    : escapeHtml(lesson.source_name || "");

  $("status").hidden = true;
  $("lesson").hidden = false;
  document.title = `${lesson.title} — News & Think`;
}

/* ---------- Tooltip ---------- */
const tip = $("tip");
let pinned = null;

function showTip(el) {
  const g = glossary.get(el.dataset.key);
  if (!g) return;
  tip.innerHTML =
    `<b>${escapeHtml(g.word)}</b>${g.pos ? `<span class="pos">${escapeHtml(g.pos)}</span>` : ""}` +
    `<span class="def">${escapeHtml(g.definition)}</span>` +
    (g.example ? `<span class="ex">e.g. ${escapeHtml(g.example)}</span>` : "");
  tip.hidden = false;

  const r = el.getBoundingClientRect();
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  let left = r.left + window.scrollX + r.width / 2 - tw / 2;
  left = Math.max(8 + window.scrollX, Math.min(left, window.scrollX + document.documentElement.clientWidth - tw - 8));
  let top = r.top + window.scrollY - th - 10;
  if (r.top - th - 10 < 60) top = r.bottom + window.scrollY + 10; // not enough room above (sticky header)
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

function hideTip() {
  tip.hidden = true;
  if (pinned) pinned.classList.remove("active");
  pinned = null;
}

document.addEventListener("mouseover", (e) => {
  const el = e.target.closest(".w");
  if (el && !pinned) showTip(el);
});
document.addEventListener("mouseout", (e) => {
  if (e.target.closest(".w") && !pinned) tip.hidden = true;
});
document.addEventListener("focusin", (e) => {
  const el = e.target.closest(".w");
  if (el) showTip(el);
});
document.addEventListener("focusout", (e) => {
  if (e.target.closest(".w") && !pinned) tip.hidden = true;
});
// Tap / click pins the tooltip (works on phones and tablets).
document.addEventListener("click", (e) => {
  const el = e.target.closest(".w");
  if (!el) return hideTip();
  if (pinned === el) return hideTip();
  if (pinned) pinned.classList.remove("active");
  pinned = el;
  el.classList.add("active");
  showTip(el);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
window.addEventListener("resize", hideTip);

/* ---------- Boot ---------- */
async function loadLesson(id) {
  hideTip();
  try {
    renderLesson(await getJson(`data/lessons/${encodeURIComponent(id)}.json`));
    window.scrollTo(0, 0);
  } catch (err) {
    $("lesson").hidden = true;
    $("status").hidden = false;
    $("status").textContent = "기사를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";
    console.error(err);
  }
}

async function boot() {
  let list;
  try {
    list = await getJson("data/lessons.json");
  } catch (err) {
    $("status").textContent = "기사 목록을 불러오지 못했어요.";
    console.error(err);
    return;
  }
  if (!list.length) {
    $("status").textContent = "아직 올라온 기사가 없어요.";
    return;
  }

  const select = $("lesson-select");
  select.innerHTML = list
    .map((l) => `<option value="${escapeHtml(l.id)}">${escapeHtml(l.date)} · ${escapeHtml(l.title)}</option>`)
    .join("");

  const fromHash = decodeURIComponent(location.hash.slice(1));
  const start = list.some((l) => l.id === fromHash) ? fromHash : list[0].id;
  select.value = start;
  loadLesson(start);

  select.addEventListener("change", () => {
    location.hash = select.value;
  });
  window.addEventListener("hashchange", () => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (list.some((l) => l.id === id)) {
      select.value = id;
      loadLesson(id);
    }
  });
}

boot();
