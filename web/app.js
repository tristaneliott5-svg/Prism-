const el = id => document.getElementById(id);
const roles = {
  plan: ["Planning", "robot", "#a8e4ce"],
  review: ["Independent Review", "whale", "#a8cef8"],
  build: ["Drafting", "robot", "#ffc5ad"],
  final: ["Final Synthesis", "whale", "#d8c4f6"]
};
const names = {openai:"OpenAI", gemini:"Gemini", claude:"Claude", deepseek:"DeepSeek"};
const states = {waiting:"Ready", running:"Running", done:"Complete", failed:"Failed"};
let cfg, record;
const roleFilter = el("role-filter");
for (const [key, [title]] of Object.entries(roles)) {
  roleFilter.add(new Option(title, key));
}
function filterActivity() {
  for (const message of el("activity").children) {
    message.hidden = Boolean(roleFilter.value && message.id !== "activity-" + roleFilter.value);
  }
}
roleFilter.addEventListener("change", filterActivity);

function renderTeam() {
  roleFilter.value = "";
  el("activity").replaceChildren();
  for (const [key, [title, mascot, tint]] of Object.entries(roles)) {
    const card = document.createElement("a");
    card.className = "role-card";
    card.id = key;
    card.href = "#activity-" + key;
    card.style.setProperty("--tint", tint);
    card.innerHTML = '<span class="mascot" aria-hidden="true"><i></i></span><span class="role"></span><span class="provider"></span><span class="state"></span>';
    card.querySelector(".mascot").classList.add(mascot);
    card.querySelector(".role").textContent = title;
    const provider = cfg.roles[key];
    card.querySelector(".provider").textContent = [names[provider], cfg.mode === "live" && cfg.models[provider]].filter(Boolean).join(" · ");
    card.querySelector(".state").textContent = states.waiting;

    const message = document.createElement("article");
    message.id = "activity-" + key;
    message.tabIndex = -1;
    message.style.setProperty("--tint", tint);
    const heading = document.createElement("h3");
    heading.textContent = title;
    const output = document.createElement("pre");
    output.textContent = "Waiting for this stage to start.";
    message.append(heading, output);
    el("activity").append(message);
    el(key + "-slot").replaceChildren(card);
    card.addEventListener("click", () => {
      if (roleFilter.value) roleFilter.value = key;
      filterActivity();
      message.focus({preventScroll: true});
    });
  }
}
async function init() {
  el("start").disabled = true;
  try {
    const response = await fetch("/api/config");
    if (!response.ok) throw Error("Could not load config.json.");
    cfg = await response.json();
    renderTeam();
    el("mode").textContent = cfg.mode === "demo" ? "Local Demo" : "Live API";
    el("start").disabled = false;
  } catch (err) { el("status").textContent = err.message; }
}
el("example").onclick = () => {
  el("task").value = "Explain why rainbows form and include a simple experiment.";
  el("task").focus();
};
function update(event) {
  if (event.error) throw Error(event.error);
  const card = el(event.role);
  const output = el("activity-" + event.role).querySelector("pre");
  card.querySelector(".state").textContent = states[event.status];
  if (event.status === "running") output.textContent = "Working…";
  if (event.status === "failed") output.textContent = "This stage failed.";
  if (event.text) {
    record.outputs[event.role] = event.text;
    output.textContent = event.text;
    if (event.role === "final") el("result").textContent = event.text;
  }
}
el("form").onsubmit = async evt => {
  evt.preventDefault();
  const task = el("task").value.trim();
  if (!task) return el("task").focus();
  renderTeam();
  record = {task, mode:cfg.mode, roles:cfg.roles, outputs:{}};
  el("start").disabled = el("save").disabled = el("example").disabled = el("task").disabled = true;
  el("status").textContent = "Run in progress. Select a role to jump to its Activity message.";
  el("result").textContent = "Waiting for the final answer…";
  try {
    const res = await fetch("/api/run", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({task})});
    if (!res.ok) throw Error(res.status === 409 ? "Another task is running. Try again shortly." : "Request failed with HTTP " + res.status);
    const reader = res.body.getReader(), decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const {done,value} = await reader.read();
      buffer += decoder.decode(value,{stream:!done});
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) if (line) update(JSON.parse(line));
      if (done) break;
    }
    if (!record.outputs.final) throw Error("The connection ended before the final answer arrived.");
    el("status").textContent = "Run complete. Select a role to jump to its Activity message.";
  } catch (err) {
    record.error = err.message;
    el("result").textContent = el("status").textContent = err.message;
    for (const state of document.querySelectorAll(".state")) if (state.textContent === states.running) state.textContent = "Interrupted";
  } finally {
    el("start").disabled = el("example").disabled = el("task").disabled = el("save").disabled = false;
  }
};
el("save").onclick = () => {
  const answer = record?.outputs.final;
  if (!answer) {
    el("status").textContent = "Complete a run before saving a report.";
    return;
  }

  const report = window.open("", "_blank", "popup,width=850,height=920");
  if (!report) {
    el("status").textContent = "Allow pop-ups to save the PDF report.";
    return;
  }

  const doc = report.document;
  doc.documentElement.lang = "en";
  doc.title = "Prism Report";

  const style = doc.createElement("style");
  style.textContent = `
    @page { size: A4; margin: 20mm 21mm; }
    body {
      max-width: 760px; margin: 24px auto; padding: 0 20px;
      color: #26324b; font: 10.5pt/1.65 "Segoe UI", "Microsoft YaHei", sans-serif;
      overflow-wrap: anywhere;
    }
    h1 {
      margin: 0 0 18px; padding-bottom: 10px;
      border-bottom: 2px solid #8e9de5; color: #233566; font-size: 23pt;
    }
    h2 { margin: 18px 0 7px; color: #233566; font-size: 14pt; break-after: avoid; }
    p { margin: 0 0 8px; orphans: 2; widows: 2; }
    ul, ol { margin: 0 0 10px; padding-left: 24px; }
    h3 { font-size: 12pt; margin: 14pt 0 4pt; break-after: avoid; }
    li { margin-bottom: 3pt; }
    li::marker { color: #536385; }
    blockquote { margin: 8pt 0; border-left: 2pt solid #a5afd0; padding-left: 10pt; }
    pre { white-space: pre-wrap; font-size: 9.5pt; }
    @media print { body { margin: 0; padding: 0; } }
  `;
  doc.head.append(style);

  function add(tag, text, parent = doc.body) {
    const item = doc.createElement(tag);
    if (text) item.textContent = text;
    parent.append(item);
    return item;
  }

  function plain(text) {
    return text.replace(/\\(?=[#*`_~])/g, "")
      .replace(/[#*＃＊`]/g, "");
  }

  function writeInline(parent, text) {
    const content = text.replace(/!?\[([^\]]+)\]\(([^)]+)\)/g, "$1");
    const parts = content.split(/(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*]+\*)/g);
    for (const part of parts) {
      const marked = part.match(/^(\*\*|__|~~|\*)(.+)\1$/);
      if (marked) {
        const tag = marked[1] === "~~" ? "del" : marked[1] === "*" ? "em" : "strong";
        add(tag, plain(marked[2]), parent);
      } else {
        parent.append(doc.createTextNode(plain(part)));
      }
    }
  }

  add("h1", "Prism Report");
  let list, code, fence;
  for (const raw of answer.split(/\r?\n/)) {
    const line = raw.trim();
    if (fence) {
      if (line.startsWith(fence)) fence = null;
      else code.append(doc.createTextNode(plain(raw) + "\n"));
      continue;
    }
    if (!line) {
      list = null;
      continue;
    }
    const opening = line.match(/^(`{3,}|~{3,})/);
    if (opening) {
      fence = opening[1];
      code = add("pre");
      list = null;
      continue;
    }
    if (/^(?:[-*_]\s*){3,}$/.test(line)) {
      list = null;
      continue;
    }
    const bullet = line.match(/^(?:[-*+]\s+|(\d+)[.)]\s+)(.+)/);
    if (bullet) {
      const tag = bullet[1] ? "OL" : "UL";
      if (list?.tagName !== tag) list = add(tag);
      const item = add("li", "", list);
      if (bullet[1]) item.value = Number(bullet[1]);
      writeInline(item, bullet[2]);
      continue;
    }
    list = null;
    const heading = line.match(/^(#{1,6})\s+(.+)/);
    if (heading) writeInline(add(heading[1].length > 2 ? "h3" : "h2"), heading[2]);
    else if (/^\*\*[^*]+\*\*$/.test(line)) writeInline(add("h2"), line.slice(2, -2));
    else if (/^>/.test(line)) writeInline(add("blockquote"), line.replace(/^>+\s*/, ""));
    else writeInline(add("p"), line);
  }

  report.focus();
  report.print();
};

init();