import { buildAuditMarkdown } from "./lib/verifier.js";

const SAMPLE_BIB =
  "@article{Vaswani2017,\n  title={Attention Is All You Need},\n  year={2017},\n  doi={10.48550/arXiv.1706.03762}\n}\n\n" +
  "@article{LancetRetracted,\n  title={Hydroxychloroquine or chloroquine with or without a macrolide for treatment of COVID-19},\n  year={2020},\n  doi={10.1016/S0140-6736(20)31180-6}\n}";

const tabs = Array.from(document.querySelectorAll(".sp-tab"));
const panels = {
  current: document.getElementById("tab-current"),
  batch: document.getElementById("tab-batch"),
  history: document.getElementById("tab-history"),
};

tabs.forEach((btn) => {
  btn.addEventListener("click", () => {
    tabs.forEach((b) => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    Object.keys(panels).forEach((k) => {
      panels[k].hidden = k !== btn.dataset.tab;
    });
    if (btn.dataset.tab === "history") loadHistory();
    if (btn.dataset.tab === "current") loadCurrentPage();
  });
});

function renderCard(container, item) {
  const card = document.createElement("div");
  card.className = "sp-card";
  const pill = document.createElement("span");
  pill.className = "sp-pill " + (item.severity || (item.state === "VERIFIED" ? "ok" : "muted"));
  pill.textContent = item.label || item.state || "Checked";
  const title = document.createElement("div");
  title.style.fontWeight = "600";
  title.style.marginTop = "6px";
  title.textContent = item.title || item.key || item.id || "Record";
  const note = document.createElement("p");
  note.className = "sp-muted";
  note.textContent = item.note || "";
  card.appendChild(pill);
  card.appendChild(title);
  card.appendChild(note);
  if (item.bibtex) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sp-btn";
    btn.style.marginTop = "8px";
    btn.textContent = "Copy BibTeX";
    btn.addEventListener("click", () => {
      navigator.clipboard.writeText(item.bibtex);
      btn.textContent = "Copied!";
    });
    card.appendChild(btn);
  }
  container.appendChild(card);
}

async function loadCurrentPage() {
  const box = document.getElementById("current-card");
  const res = await chrome.storage.local.get("pg_current_page");
  box.textContent = "";
  if (!res.pg_current_page) {
    const p = document.createElement("p");
    p.className = "sp-muted";
    p.textContent = "Open any PubMed, arXiv, Google Scholar, or NCBI GEO page to inspect it live.";
    box.appendChild(p);
    return;
  }
  renderCard(box, res.pg_current_page);
}

async function loadHistory() {
  const list = document.getElementById("sp-history-list");
  const res = await chrome.storage.local.get("pg_history");
  const hist = Array.isArray(res.pg_history) ? res.pg_history : [];
  list.textContent = "";
  if (!hist.length) {
    const p = document.createElement("p");
    p.className = "sp-muted";
    p.textContent = "No verification history yet.";
    list.appendChild(p);
    return;
  }
  hist.forEach((h) => renderCard(list, { title: h.title, label: h.label, state: h.state, note: h.checkedAt }));
}

let lastRows = [];
document.getElementById("sp-btn-sample").addEventListener("click", () => {
  document.getElementById("sp-bib-input").value = SAMPLE_BIB;
});

document.getElementById("sp-btn-audit").addEventListener("click", () => {
  const raw = document.getElementById("sp-bib-input").value || "";
  const statusEl = document.getElementById("sp-batch-status");
  const resBox = document.getElementById("sp-batch-results");
  statusEl.textContent = "Auditing via Crossref & OpenAlex...";
  resBox.textContent = "";
  chrome.runtime.sendMessage({ type: "BATCH_AUDIT", raw }, (resp) => {
    if (!resp || resp.error) {
      statusEl.textContent = "Audit error: " + (resp ? resp.error : "no response");
      return;
    }
    lastRows = resp.rows || [];
    statusEl.textContent = `Audited ${lastRows.length} entries.`;
    lastRows.forEach((r) => renderCard(resBox, r));
  });
});

document.getElementById("sp-btn-export").addEventListener("click", () => {
  const statusEl = document.getElementById("sp-batch-status");
  if (!lastRows.length) {
    statusEl.textContent = "Run a batch audit first.";
    return;
  }
  navigator.clipboard.writeText(buildAuditMarkdown(lastRows));
  statusEl.textContent = "Copied Markdown audit report.";
});

document.getElementById("sp-btn-refresh-hist").addEventListener("click", loadHistory);
document.getElementById("sp-btn-clear-hist").addEventListener("click", async () => {
  await chrome.storage.local.remove("pg_history");
  loadHistory();
});

loadCurrentPage();
