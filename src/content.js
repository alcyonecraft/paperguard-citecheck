// Minimal-DOM Shadow-DOM corner badge on PubMed, arXiv, Google Scholar, and NCBI GEO.
(function () {
  "use strict";
  if (document.getElementById("paperguard-host")) return;

  function readIdentifiers() {
    const metaMap = {};
    ["citation_doi", "citation_pmid", "citation_arxiv_id"].forEach((name) => {
      const el = document.querySelector(`meta[name="${name}"]`);
      if (el && el.content) metaMap[name] = el.content;
    });

    const u = window.location.href;
    const out = {
      source: "unknown",
      doi: (metaMap.citation_doi || "").replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "").trim().toLowerCase(),
      pmid: "",
      arxivId: "",
      gse: "",
    };

    if (/ncbi\.nlm\.nih\.gov\/geo\/query\/acc\.cgi/i.test(u)) {
      out.source = "geo";
      const m = u.match(/[?&]acc=(GSE\d+)/i);
      if (m) out.gse = m[1].toUpperCase();
    } else if (/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i.test(u)) {
      out.source = "pubmed";
      const m = u.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i);
      out.pmid = m[1];
    } else if (/arxiv\.org\/abs\/([0-9]{4}\.[0-9]{4,5}|[a-z-]+\/\d+)/i.test(u)) {
      out.source = "arxiv";
      const m = u.match(/arxiv\.org\/abs\/([0-9]{4}\.[0-9]{4,5}|[a-z-]+\/\d+)/i);
      out.arxivId = m[1];
      if (!out.doi && /^\d{4}\.\d{4,5}$/.test(out.arxivId)) out.doi = "10.48550/arxiv." + out.arxivId;
    } else if (/scholar\.google\.com/i.test(u)) {
      out.source = "scholar";
    }

    if (!out.pmid && metaMap.citation_pmid) out.pmid = metaMap.citation_pmid.trim();
    return out;
  }

  const ids = readIdentifiers();
  if (!ids.doi && !ids.pmid && !ids.arxivId && !ids.gse && ids.source !== "scholar") return;

  const host = document.createElement("div");
  host.id = "paperguard-host";
  host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;font-family:-apple-system,Arial,sans-serif;";
  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent =
    ".pg-card{background:#ffffff;border:1px solid #d5d6dc;border-radius:10px;padding:10px 12px;box-shadow:0 6px 20px rgba(0,0,0,0.12);max-width:290px;color:#1f2226;font-size:12px;line-height:1.45;}" +
    ".pg-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;}" +
    ".pg-pill{display:inline-block;padding:2px 8px;border-radius:999px;font-weight:700;font-size:11px;}" +
    ".ok{background:#eef7f5;color:#2f868d;} .danger{background:#fbecee;color:#8e2c36;} .warn{background:#fef3c7;color:#8a4b08;} .muted{background:#f0f1f4;color:#5a5f68;}" +
    ".pg-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}" +
    ".pg-btn{border:1px solid #d5d6dc;background:#faf9f6;color:#1f2226;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:600;cursor:pointer;text-decoration:none;}" +
    ".pg-btn:hover{border-color:#2f868d;color:#2f868d;}" +
    ".pg-close{background:none;border:0;color:#5a5f68;cursor:pointer;font-size:14px;line-height:1;}";

  const card = document.createElement("div");
  card.className = "pg-card";
  const head = document.createElement("div");
  head.className = "pg-head";
  const pill = document.createElement("span");
  pill.className = "pg-pill muted";
  pill.textContent = "PaperGuard: Checking...";
  const closeBtn = document.createElement("button");
  closeBtn.className = "pg-close";
  closeBtn.textContent = "x";
  closeBtn.title = "Hide badge";
  closeBtn.addEventListener("click", () => host.remove());
  head.appendChild(pill);
  head.appendChild(closeBtn);

  const note = document.createElement("div");
  note.textContent = "Verifying Crossref / OpenAlex / NCBI...";
  const actions = document.createElement("div");
  actions.className = "pg-actions";

  const panelBtn = document.createElement("button");
  panelBtn.className = "pg-btn";
  panelBtn.textContent = "Batch BibTeX Auditor";
  panelBtn.addEventListener("click", () => chrome.runtime.sendMessage({ type: "OPEN_SIDEPANEL" }));
  actions.appendChild(panelBtn);

  card.appendChild(head);
  card.appendChild(note);
  card.appendChild(actions);
  shadow.appendChild(style);
  shadow.appendChild(card);
  document.documentElement.appendChild(host);

  if (!ids.doi && !ids.pmid && !ids.arxivId && !ids.gse) {
    pill.className = "pg-pill ok";
    pill.textContent = "PaperGuard Ready";
    note.textContent = "Open Batch BibTeX Auditor to verify DOIs & retractions.";
    return;
  }

  chrome.runtime.sendMessage({ type: "VERIFY_PAGE", identifiers: ids }, (res) => {
    if (!res || res.error) {
      pill.textContent = "PaperGuard Offline";
      note.textContent = "Open Side Panel to run manual checks.";
      return;
    }
    const sev = res.severity || (res.state === "VERIFIED" ? "ok" : "muted");
    pill.className = "pg-pill " + sev;
    pill.textContent = res.label || res.state;
    note.textContent = res.note || res.title || "";

    if (res.bibtex) {
      const copyBtn = document.createElement("button");
      copyBtn.className = "pg-btn";
      copyBtn.textContent = "Copy BibTeX";
      copyBtn.addEventListener("click", () => {
        navigator.clipboard.writeText(res.bibtex);
        copyBtn.textContent = "Copied!";
      });
      actions.insertBefore(copyBtn, panelBtn);
    }
    if (res.oaPdfUrl) {
      const oaLink = document.createElement("a");
      oaLink.className = "pg-btn";
      oaLink.href = res.oaPdfUrl;
      oaLink.target = "_blank";
      oaLink.rel = "noopener";
      oaLink.textContent = "OA Text";
      actions.insertBefore(oaLink, panelBtn);
    }
  });
})();
