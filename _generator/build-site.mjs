// Step 2 of the generator: data/reading.json + data/listening.json -> HTML pages
// (index.html, reading/index.html, reading/<passage>.html, listening/index.html, listening/test-NN.html,
// and listening/test-NN-sK.html: one section on its own, from the times in data/sections.json).
// Usage: node _generator/build-site.mjs
// Never edit the generated HTML by hand: change this file or the data, then run it again.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decorate } from './decorate.mjs';
import { withStudy } from './study.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORTAL = 'https://ieltsharper.github.io/portal/';
const SITE = 'IELTS Forecast Tests';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (runs) => (runs || []).map((r) => r.t || '').join('');

/** Runs -> HTML. `gap` runs are handed to onGap(n). */
function runsHtml(runs, onGap, opts = {}) {
  return (runs || [])
    .map((r) => {
      if (r.gap) return onGap ? onGap(r.gap, r.part) : `[${r.gap}]`;
      // A picture cut from the book page (img/<id>.png), e.g. a map or plan.
      if (r.img) return `<img class="chart" src="../img/${r.img}.png" alt="${esc(opts.alt || 'Picture from the test paper')}">`;
      if (r.t === undefined) return '';
      let h = esc(r.t).replace(/\t/g, ' ').replace(/\n/g, '<br>');
      if (r.u) h = `<u>${h}</u>`;
      if (r.i) h = `<em>${h}</em>`;
      if (r.b) h = `<strong>${h}</strong>`;
      return h;
    })
    .join('');
}

/** Generic blocks (p / list p / table / h) -> HTML; consecutive list paragraphs become one <ul>. */
function blocksHtml(blocks, opts = {}) {
  let out = '';
  let inList = false;
  for (const b of blocks) {
    if (b.type === 'p' && b.list) {
      if (!inList) out += '<ul>';
      inList = true;
      out += `<li>${runsHtml(b.runs, opts.onGap)}</li>`;
      continue;
    }
    if (inList) out += '</ul>';
    inList = false;
    if (b.type === 'h') out += `<h3>${runsHtml(b.runs)}</h3>`;
    else if (b.type === 'p') out += `<p${b.center ? ' class="center"' : ''}>${runsHtml(b.runs, opts.onGap, opts)}</p>`;
    else out += tableHtml(b, opts);
  }
  if (inList) out += '</ul>';
  return out;
}

function tableHtml(t, opts) {
  // Drop columns that are empty in every row (e.g. the blank first column of the TRUE/FALSE legend).
  const width = Math.max(...t.rows.map((r) => r.length));
  const keep = [...Array(width).keys()].filter((c) => t.rows.some((r) => r[c] && r[c].length));
  const rows = t.rows.map((r, i) => `<tr>${keep.map((c) => {
    const tag = i === 0 && opts.headerRow ? 'th' : 'td';
    return `<${tag}>${blocksHtml(r[c] || [], opts)}</${tag}>`;
  }).join('')}</tr>`);
  return `<div class="table-wrap"><table>${rows.join('')}</table></div>`;
}

function page({ title, depth, back, newTab, body, data, scripts, bodyClass = 'reading', roots = 'article.passage, section.q-group' }) {
  const up = '../'.repeat(depth);
  const nt = newTab ? ' target="_blank" rel="noopener"' : '';
  const ntNote = newTab ? '<span class="sr-only"> (opens in a new tab)</span>' : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self' https://script.google.com https://script.googleusercontent.com; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'">
<title>${esc(title)}</title>
<link rel="stylesheet" href="${up}assets/theme.css">${data ? `\n<link rel="stylesheet" href="${up}assets/ih-annotate.css">` : ''}
</head>
<body${data ? ` class="${bodyClass}"` : ''}>
<header class="topbar">
  <div class="topbar-inner">
    <a class="brand" href="${PORTAL}"${nt}><span class="brand-mark" aria-hidden="true">IH</span>IELTS Harper Portal${ntNote}</a>
    ${back ? `<a class="topbar-link" href="${back.href}"${nt}>← ${esc(back.label)}${ntNote}</a>` : ''}
  </div>
</header>
${body}
${data ? `<script type="application/json" id="answer-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>` : ''}
${(scripts || []).map((s) => `<script src="${up}assets/${s}"></script>`).join('\n')}${data ? `\n<script src="${up}assets/ih-annotate.js" data-roots="${roots}" data-skip=".fb, .fb-list, .mark, .hint, .score"></script>` : ''}
</body>
</html>
`;
}

// ---- Passage page ----
function typesOf(p) {
  const names = { tfng: 'TFNG', ynng: 'YNNG', mcq: 'multiple choice', multi: 'multiple choice (choose three)', gap: 'completion', bank: 'summary completion (word list)', headings: 'matching headings', short: 'short answer' };
  const out = [];
  for (const g of p.groups) {
    let t = names[g.type];
    const intro = g.intro.map((b) => plain(b.runs)).join(' ');
    if (g.type === 'gap') {
      const first = plain(g.intro[0]?.runs);
      t = /summary/i.test(first) ? 'summary completion' : /notes/i.test(first) ? 'note completion' : /sentences/i.test(first) ? 'sentence completion' : /table/i.test(first) ? 'table completion' : /flow-chart/i.test(first) ? 'flow-chart completion' : 'completion';
    }
    if (g.type === 'bank' && /ending/i.test(intro)) t = 'matching sentence endings';
    if (g.type === 'grid' || g.type === 'match') {
      t = g.options?.list[0]?.key === 'i' ? 'matching headings' : /Which (paragraph|section)/i.test(intro) ? 'matching information' : /ending/i.test(intro) ? 'matching sentence endings' : 'matching features';
    }
    if (g.typeName) t = g.typeName;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}
export const countOf = (p) => p.groups.reduce((s, g) => s + g.numbers.length, 0);
export const noteOf = (p) => `${countOf(p)} questions: ${typesOf(p).join(', ')}`;

function feedback(id, key, extra = '', multi = false) {
  const alt = multi ? ' <span class="muted">(in any order)</span>' : key.accept.length > 1 ?` <span class="muted">(also accepted: ${key.accept.slice(1).map(esc).join(', ')})</span>` : '';
  return `<div class="fb" id="fb-${id}" hidden>
  <p class="fb-result" aria-hidden="true"></p>
  <p class="fb-answer"><strong>Answer:</strong> ${esc(key.answer)}${extra}${alt}</p>
  ${key.evidence && plain(key.evidence).trim() ? `<blockquote class="fb-evidence">${runsHtml(key.evidence)}</blockquote>` : ''}
  ${key.explanation.length ? `<div class="fb-expl" lang="vi">${blocksHtml(key.explanation)}</div>` : ''}
</div>`;
}

function optionListHtml(opts) {
  return `<div class="option-list">${opts.title ? opts.title.map((t) => `<p class="option-title">${runsHtml(t)}</p>`).join('') : ''}
  <dl>${opts.list.map((o) => `<div><dt>${esc(o.key)}</dt><dd>${runsHtml(o.runs)}</dd></div>`).join('')}</dl></div>`;
}

function selectHtml(id, label, choices) {
  return `<select id="${id}" name="${id}" data-q="${id}">${label ? '' : ''}<option value="">–</option>${choices.map((c) => `<option value="${esc(c.value)}">${esc(c.text)}</option>`).join('')}</select>`;
}

function groupHtml(g, p, qs) {
  const key = p.key;
  let h = `<section class="q-group" aria-labelledby="g-${g.numbers[0]}">
<h2 id="g-${g.numbers[0]}">${esc(g.title)}</h2>
<div class="instr">${blocksHtml(g.intro)}</div>`;
  const before = g.options && !Array.isArray(g.options) && !g.optionsAfter ? optionListHtml(g.options) : '';
  const after = g.options && !Array.isArray(g.options) && g.optionsAfter ? optionListHtml(g.options) : '';
  h += before;
  if (g.extra) h += `<div class="extra">${blocksHtml(g.extra)}</div>`;

  if (g.type === 'short') {
    for (const q of g.questions) {
      const id = `q${q.n}`;
      h += `<div class="q short" id="item-${id}">
  <label class="match-row" for="${id}"><span class="qn">${q.n}</span> <span class="stem">${runsHtml(q.stem)}</span></label>
  <span class="short-input"><input type="text" id="${id}" name="${id}" data-q="${id}" autocomplete="off" autocapitalize="off" spellcheck="false"><span class="mark" id="mark-${id}" aria-hidden="true"></span></span>
  ${feedback(id, key[q.n])}
</div>`;
      qs.push({ id, ns: [q.n], kind: 'text', accept: key[q.n].accept, limit: g.limit });
    }
  } else if (g.type === 'tfng' || g.type === 'ynng' || g.type === 'mcq') {
    for (const q of g.questions) {
      const id = `q${q.n}`;
      const choices = g.type === 'mcq' ? q.options.map((o) => ({ value: o.key, html: `<span class="opt-key">${esc(o.key)}</span> ${runsHtml(o.runs)}` })) : g.choices.map((c) => ({ value: c, html: esc(c) }));
      h += `<fieldset class="q ${g.type === 'mcq' ? 'mcq' : 'tf'}" id="item-${id}">
  <legend><span class="qn">${q.n}</span> <span class="stem">${runsHtml(q.stem)}</span></legend>
  <div class="choices">${choices.map((c, i) => `<label class="choice"><input type="radio" name="${id}" value="${esc(c.value)}" data-q="${id}"${i === 0 ? ` id="${id}"` : ''}><span>${c.html}</span></label>`).join('')}</div>
  <span class="mark" id="mark-${id}" aria-hidden="true"></span>
  ${feedback(id, key[q.n])}
</fieldset>`;
      qs.push({ id, ns: [q.n], kind: 'choice', accept: key[q.n].accept });
    }
  } else if (g.type === 'multi') {
    const id = `q${g.numbers[0]}-${g.numbers[g.numbers.length - 1]}`;
    h += `<fieldset class="q mcq multi" id="item-${id}" data-choose="${g.choose}">
  <legend><span class="qn">${esc(g.label)}</span> <span class="stem">${runsHtml(g.stem)}</span></legend>
  <div class="choices">${g.options.map((o, i) => `<label class="choice"><input type="checkbox" name="${id}" value="${o.key}" data-q="${id}"${i === 0 ? ` id="${id}"` : ''}><span><span class="opt-key">${o.key}</span> ${runsHtml(o.runs)}</span></label>`).join('')}</div>
  <p class="hint" id="hint-${id}">Choose ${g.choose}. Each correct letter scores one mark. <span class="mark" id="mark-${id}" aria-hidden="true"></span></p>
  ${feedback(id, g.key, '', true)}
</fieldset>`;
    qs.push({ id, ns: g.numbers, kind: 'multi', accept: g.key.accept, choose: g.choose });
  } else if (g.type === 'match' || g.type === 'grid' || g.type === 'headings') {
    const letters = g.options ? g.options.list.map((o) => o.key) : g.letters;
    h += '<div class="match-list">';
    for (const q of g.questions) {
      const id = `q${q.n}`;
      // Heading questions sit in the passage ("27 ……"); the label here is page text, not source text.
      const stem = q.stem ? runsHtml(q.stem) : `<span class="ui-label">Heading for the paragraph marked <a href="#marker-${q.n}">${q.n}</a> in the passage</span>`;
      // An example printed between the questions ("Example: Paragraph C   i"), in its place.
      if (q.before) h += `<div class="extra">${blocksHtml(q.before)}</div>`;
      h += `<div class="q match" id="item-${id}">
  <label class="match-row" for="${id}"><span class="qn">${q.n}</span> <span class="stem">${stem}</span></label>
  <span class="match-input">${selectHtml(id, null, letters.map((l) => ({ value: l, text: l })))}<span class="mark" id="mark-${id}" aria-hidden="true"></span></span>
  ${feedback(id, key[q.n])}
</div>`;
      qs.push({ id, ns: [q.n], kind: 'choice', accept: key[q.n].accept });
    }
    h += '</div>';
  } else if (g.type === 'gap' || g.type === 'bank') {
    const bank = g.type === 'bank' ? g.options.list : null;
    // Sentence endings are too long for a dropdown: show letters only (the list is on the page).
    const longBank = bank && bank.some((o) => plain(o.runs).length > 30);
    const isPair = (n) => g.pairs?.includes(n);
    const textInput = (id, dataQ) => `<input type="text" id="${id}" name="${id}" data-q="${dataQ}" autocomplete="off" autocapitalize="off" spellcheck="false">`;
    const onGap = (n, part) => {
      const id = `q${n}`;
      // The second blank of a two-blank question: same question, its own box; the mark follows it.
      if (part === 2) return `<span class="gap"><label class="sr-only" for="${id}b">Question ${n}, second blank</label>${textInput(`${id}b`, id)}<span class="mark" id="mark-${id}" aria-hidden="true"></span></span>`;
      const input = bank
        ? selectHtml(id, null, bank.map((o) => ({ value: o.key, text: longBank ? o.key : `${o.key} ${plain(o.runs)}` })))
        : textInput(id, id);
      const mark = isPair(n) ? '' : `<span class="mark" id="mark-${id}" aria-hidden="true"></span>`;
      return `<span class="gap" id="item-${id}"><label class="qn" for="${id}"><span class="sr-only">Question </span>${n}${isPair(n) ? '<span class="sr-only">, first blank</span>' : ''}</label>${input}${mark}</span>`;
    };
    h += `<div class="content">${blocksHtml(g.content, { onGap, topic: p.topicSlug, alt: g.imageAlt })}</div>`;
    if (g.after) h += `<div class="instr">${blocksHtml(g.after)}</div>`;
    h += `<div class="fb-list">${g.numbers.map((n) => {
      const word = bank ? bank.find((o) => o.key === key[n].answer) : null;
      let extra = word ? ` <span class="muted">(${esc(plain(word.runs))})</span>` : '';
      if (isPair(n)) extra += ' <span class="muted">(two blanks, in either order)</span>';
      if (key[n].unordered) extra += ` <span class="muted">(${key[n].unordered.second ? key[n].unordered.with : n} and ${key[n].unordered.second ? n : key[n].unordered.with} can be in either order)</span>`;
      const k = isPair(n) || key[n].unordered ? { ...key[n], accept: [key[n].answer] } : key[n];
      return `<div class="fb-row"><span class="qn">${n}</span>${feedback(`q${n}`, k, extra)}</div>`;
    }).join('')}</div>`;
    for (const n of g.numbers) {
      const q = { id: `q${n}`, ns: [n], kind: bank ? 'choice' : isPair(n) ? 'pair' : 'text', accept: key[n].accept, ...(bank ? {} : { limit: g.limit }) };
      if (key[n].unordered) q.unordered = { with: `q${key[n].unordered.with}`, second: key[n].unordered.second };
      qs.push(q);
    }
  }
  h += after;
  return `${h}\n</section>`;
}

function passagePage(topic, p) {
  const qs = [];
  const groups = p.groups.map((g) => groupHtml(g, { ...p, topicSlug: topic.slug }, qs)).join('\n');
  const total = countOf(p);
  const head = p.head.map((b) => `<p class="p-head">${runsHtml(b.runs)}</p>`).join('');
  // The source line is "27 ……": keep its dots, link the number to its question.
  const markerText = (b) =>
    `<p class="h-marker" id="marker-${b.marker}"><a class="qn" href="#item-q${b.marker}">${b.marker}</a> <span aria-hidden="true">${runsHtml(b.runs)}</span><span class="sr-only">Heading question ${b.marker} for the next paragraph</span></p>`;
  const body = p.body
    .map((b) =>
      b.marker
        ? markerText(b)
        : b.sub || b.example
          ? `<h2 class="p-sub${b.example ? ' p-example' : ''}">${runsHtml(b.runs)}</h2>`
          : `<p class="para">${b.letter ? `<span class="p-letter${b.letterAdded ? ' added' : ''}">${b.letter}</span> ` : ''}${runsHtml(b.runs)}</p>`,
    )
    .join('\n');
  const html = `<div class="toolbar" role="region" aria-label="Test controls">
  <p class="toolbar-title">${esc(topic.topic)} · ${esc(labelOf(topic, p))}</p>
  <div class="timer-wrap"><span class="timer" id="timer" role="timer" aria-label="Timer, 20 minutes">20:00</span><button type="button" class="btn" id="timer-btn">Start timer</button></div>
  <div class="actions">
    <button type="button" class="btn btn-primary" id="check-btn">Check answers</button>
    <button type="button" class="btn" id="show-btn">Show answers</button>
    <button type="button" class="btn btn-danger" id="reset-btn">Reset</button>
  </div>
</div>
<main class="split">
  <section class="pane passage-pane" id="passage-pane" aria-labelledby="passage-title" tabindex="0">
    <article class="passage">
      ${head}
      <h1 id="passage-title">${runsHtml(p.title)}</h1>
      ${p.standfirst ? `<p class="standfirst">${runsHtml(p.standfirst.runs)}</p>` : ''}
      ${body}
      ${p.footnotes.length ? `<div class="footnotes">${blocksHtml(p.footnotes)}</div>` : ''}
    </article>
  </section>
  <div class="splitter" id="splitter" role="separator" aria-orientation="vertical" aria-controls="passage-pane" aria-label="Resize the passage and the questions" aria-valuemin="20" aria-valuemax="80" aria-valuenow="50" tabindex="0" title="Drag to resize (double-click to reset)"></div>
  <section class="pane questions-pane" aria-label="Questions">
    <div class="score" id="score" role="status" aria-live="polite"></div>
    ${p.keyNotes?.length ? `<div class="key-note" lang="vi">${blocksHtml(p.keyNotes)}</div>` : ''}
    ${groups}
    ${p.strategy.length ? `<details class="strategy" lang="vi"><summary>Hướng dẫn One-Shot</summary>${blocksHtml(p.strategy, { headerRow: true })}</details>` : ''}
    ${p.reading?.length ? `<details class="strategy reading" lang="vi"><summary>Phân tích từng đoạn</summary>${blocksHtml(p.reading, { headerRow: true })}</details>` : ''}
    ${p.vocab?.length ? `<details class="strategy vocab" lang="vi"><summary>Từ vựng học thuật</summary>${blocksHtml(p.vocab, { headerRow: true })}</details>` : ''}
  </section>
</main>
<footer class="progress-bar" aria-label="Progress">
  <div class="pb-track" aria-hidden="true"><div class="pb-fill" id="pb-fill"></div></div>
  <nav class="q-nav" aria-label="Question navigator, filled numbers are answered">${qs.flatMap((q) => q.ns.map((n) => `<a href="#item-${q.id}" class="nav-btn" data-nav="${q.id}" id="nav-${n}">${n}</a>`)).join('')}</nav>
  <p class="sr-only" aria-live="polite">Answered <strong id="answered">0</strong> / ${total}</p>
</footer>
<div class="sr-only" id="announce" aria-live="assertive"></div>`;
  return page({
    title: `${plain(p.title)} – ${topic.topic} – ${SITE}`,
    depth: 1,
    back: { href: 'index.html', label: `${topic.topic} passages` },
    newTab: true,
    body: html,
    data: { total, questions: qs },
    scripts: ['exam.js'],
  });
}

export const labelOf = (topic, p) => p.label || `${topic.numberLabel || 'Passage'} ${p.number ?? p.order}`;

const countNote = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function readingIndex(topic) {
  const li = (p) => `<li><a href="${p.slug}.html"><span><span class="item-title">${esc(labelOf(topic, p))}: ${runsHtml(p.title)}</span><span class="item-note">${esc(noteOf(p))}</span></span></a></li>`;
  const items = topic.groups
    .map((name) => {
      const ps = topic.passages.filter((p) => p.group === name);
      return ps.length ? `<h2 class="group-title">${esc(name)}</h2>\n<ul class="menu-list">\n${ps.map(li).join('\n')}\n</ul>` : '';
    })
    .join('\n');
  return page({
    title: `${topic.topic} – ${SITE}`,
    depth: 1,
    back: { href: '../index.html', label: SITE },
    body: `<main class="container">
<h1>${esc(topic.topic)}</h1>
<p class="summary">${topic.groups.length} tests, ${topic.passages.length} reading passages, ${topic.passages.reduce((s, p) => s + countOf(p), 0)} questions. Answers are saved in this browser (and to your portal account when you are signed in); check them on each page.</p>
${items}
</main>`,
  });
}

// ---- Listening ----
const listeningCount = (t) => t.sections.reduce((s, sec) => s + sec.groups.reduce((a, g) => a + g.numbers.length, 0), 0);
const testSlug = (t) => `test-${String(t.test).padStart(2, '0')}`;

// "7:05"
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// With `only` (and `clip`: where it is in the recording, [start, end] in seconds) the page holds that one
// section: its own address, so the portal counts it apart from the full test.
function listeningPage(lt, topic, only, clip) {
  const qs = [];
  const chosen = only ? lt.sections.filter((s) => s.n === only) : lt.sections;
  const sections = chosen
    .map((s) => {
      const groups = s.groups.map((g) => groupHtml(g, { key: s.key }, qs)).join('\n');
      const ctx = s.context.length ? `<div class="instr">${blocksHtml(s.context)}</div>` : '';
      const transcript = s.transcript
        .map((b) => `<p>${b.speaker ? `<span class="speaker">${esc(b.speaker)}</span> ` : ''}${runsHtml(b.runs)}</p>`)
        .join('\n');
      return `<section class="l-section" id="section-${s.n}" aria-labelledby="section-${s.n}-title">
<h2 class="l-title" id="section-${s.n}-title">Section ${s.n}: ${esc(s.title)}</h2>
${ctx}
${groups}
<details class="transcript" id="transcript-${s.n}" hidden>
<summary>Transcript: Section ${s.n}</summary>
<div class="transcript-body">
${transcript}
</div>
</details>
</section>`;
    })
    .join('\n');
  const total = listeningCount({ sections: chosen });
  const label = only ? `${lt.label}, Section ${only}` : lt.label;
  const note = only
    ? `Section ${only} of the test recording (${clock(clip[0])} to ${clock(clip[1])}): the player starts there and stops at the end of the section. In the real test you hear it once. <a href="${testSlug(lt)}.html">Do the full test</a>`
    : 'The whole test is one recording. In the real test you hear it once, so try a first listen without pausing.';
  const html = `<div class="sticky-head">
<div class="toolbar" role="region" aria-label="Test controls">
  <p class="toolbar-title">${esc(topic.topic)} · ${esc(label)}</p>
  <p class="answered" aria-live="polite">Answered <strong id="answered">0</strong> / ${total}</p>
  <div class="actions">
    <button type="button" class="btn btn-primary" id="check-btn">Check answers</button>
    <button type="button" class="btn" id="show-btn">Show answers</button>
    <button type="button" class="btn btn-danger" id="reset-btn">Reset</button>
  </div>
</div>
<div class="audio-bar">
  <audio controls preload="none" src="../${esc(lt.audio)}${only && clip[0] ? `#t=${clip[0]}` : ''}" aria-label="Recording of ${esc(label)}"></audio>
  <p class="audio-note">${note}</p>
</div>
</div>
<main class="listen-main">
  <section class="pane questions-pane" aria-label="Questions">
    <div class="score" id="score" role="status" aria-live="polite"></div>
    <div class="portal-note" id="portal-note" role="status" aria-live="polite"></div>
    ${sections}
    <nav class="q-nav" aria-label="Question navigator">${qs.flatMap((q) => q.ns.map((n) => `<a href="#item-${q.id}" class="nav-btn" data-nav="${q.id}" id="nav-${n}">${n}</a>`)).join('')}</nav>
  </section>
</main>
<div class="sr-only" id="announce" aria-live="assertive"></div>`;
  return page({
    title: `${topic.topic}: ${label} – ${SITE}`,
    depth: 1,
    back: { href: 'index.html', label: `${topic.topic}` },
    newTab: true,
    body: html,
    data: { total, questions: qs, listening: { test: lt.test, set: 'forecast', ...(only ? { section: only, clip } : {}) } },
    scripts: ['exam.js'],
    bodyClass: 'listening',
    roots: 'section.q-group, details.transcript',
  });
}

function listeningIndex(topic) {
  const li = (t) => `<li><a href="${testSlug(t)}.html"><span><span class="item-title">${esc(t.label)}</span><span class="item-note">${esc(t.sections.map((s) => s.title).join(' · '))}</span></span></a></li>`;
  return page({
    title: `${topic.topic} – ${SITE}`,
    depth: 1,
    back: { href: '../index.html', label: SITE },
    body: `<main class="container">
<h1>${esc(topic.topic)}</h1>
<p class="summary">${topic.tests.length} tests, ${topic.tests.reduce((s, t) => s + listeningCount(t), 0)} questions. Each test is one recording with 4 sections. After you check your answers, the transcript opens. Answers are saved in this browser; sign in to the portal first to log your score in your Listening progress.</p>
<ul class="menu-list">
${topic.tests.map(li).join('\n')}
</ul>
</main>`,
  });
}

function rootPage(reading, listening) {
  const rq = reading.passages.reduce((s, p) => s + countOf(p), 0);
  const lq = listening.tests.reduce((s, t) => s + listeningCount(t), 0);
  return page({
    title: SITE,
    depth: 0,
    body: `<main class="container">
<h1>${SITE}</h1>
<p class="summary">Forecast papers for IELTS on computer (2025, Volume 1): Listening with audio and transcript, and Reading, each with the answer key.</p>
<ul class="menu-list">
<li><a href="listening/index.html"><span><span class="item-title">Listening</span><span class="item-note">${countNote(listening.tests.length, 'test', 'tests')}, ${lq} questions, with audio</span></span></a></li>
<li><a href="reading/index.html"><span><span class="item-title">Reading</span><span class="item-note">${countNote(reading.groups.length, 'test', 'tests')}, ${countNote(reading.passages.length, 'passage', 'passages')}, ${rq} questions</span></span></a></li>
</ul>
</main>`,
  });
}

// ---- Build ----
function clean(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.html')) fs.unlinkSync(path.join(dir, f));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8'));
  const reading = withStudy(read('reading.json'), root);
  const listening = read('listening.json');
  const rdir = path.join(root, reading.slug);
  clean(rdir);
  fs.writeFileSync(path.join(rdir, 'index.html'), readingIndex(reading));
  for (const p of reading.passages) fs.writeFileSync(path.join(rdir, `${p.slug}.html`), passagePage(reading, p));
  console.log(`${reading.slug}: ${reading.passages.length} passage pages`);
  const ldir = path.join(root, listening.slug);
  clean(ldir);
  fs.writeFileSync(path.join(ldir, 'index.html'), listeningIndex(listening));
  const clips = read('sections.json');
  for (const t of listening.tests) {
    fs.writeFileSync(path.join(ldir, `${testSlug(t)}.html`), listeningPage(t, listening));
    for (const s of t.sections)
      fs.writeFileSync(path.join(ldir, `${testSlug(t)}-s${s.n}.html`), listeningPage(t, listening, s.n, clips[t.test][s.n - 1]));
  }
  console.log(`${listening.slug}: ${listening.tests.length} test pages and their sections`);
  fs.writeFileSync(path.join(root, 'index.html'), rootPage(reading, listening));
  decorate(root); // Test/Practice mode and pictures
}
