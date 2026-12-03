// Background service worker: 24h TTL cache + Crossref/OpenAlex/EuropePMC/NCBI GEO aggregation.

import { normalizeDoi } from "./lib/identifiers.js";
import { classifyRecord, parseBibtex } from "./lib/verifier.js";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

async function fetchJson(url) {
  try {
    const resp = await fetch(url, { headers: { Accept: "application/json" } });
    if (!resp.ok) return null;
    return await resp.json();
  } catch (_) {
    return null;
  }
}

async function getCached(key) {
  const res = await chrome.storage.local.get(key);
  const entry = res[key];
  if (!entry || Date.now() - entry.ts > CACHE_TTL_MS) return null;
  return entry.data;
}

async function setCached(key, data) {
  await chrome.storage.local.set({ [key]: { ts: Date.now(), data } });
}

async function appendHistory(item) {
  const res = await chrome.storage.local.get("pg_history");
  const hist = Array.isArray(res.pg_history) ? res.pg_history : [];
  const filtered = hist.filter((x) => x.id !== item.id);
  filtered.unshift({ ...item, checkedAt: new Date().toISOString() });
  await chrome.storage.local.set({ pg_history: filtered.slice(0, 60) });
}

async function verifyDoi(doi, claimedTitle = "", claimedYear = "") {
  const norm = normalizeDoi(doi);
  if (!norm) return classifyRecord({ claimedTitle, claimedYear, doi: "" });
  const cacheKey = "doi:" + norm;
  const cached = await getCached(cacheKey);
  if (cached && !claimedTitle) return cached;

  const enc = encodeURIComponent(norm);
  const [crData, oaData] = await Promise.all([
    fetchJson(`https://api.crossref.org/works/${enc}`),
    fetchJson(`https://api.openalex.org/works/https://doi.org/${enc}`),
  ]);
  const out = classifyRecord({ claimedTitle, claimedYear, doi: norm, crData, oaData });
  out.doi = norm;
  if (!claimedTitle) await setCached(cacheKey, out);
  return out;
}

async function resolvePmidToDoi(pmid) {
  const data = await fetchJson(
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:${encodeURIComponent(pmid)}%20AND%20SRC:MED&format=json&resultType=core`
  );
  const hit = data && data.resultList && data.resultList.result && data.resultList.result[0];
  return hit ? { doi: normalizeDoi(hit.doi || ""), title: hit.title || "", year: String(hit.pubYear || "") } : null;
}

async function fetchGeoSummary(gse) {
  const cacheKey = "geo:" + gse;
  const cached = await getCached(cacheKey);
  if (cached) return cached;

  const search = await fetchJson(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=gds&term=${encodeURIComponent(gse)}[Accession]&retmode=json`
  );
  const ids = search && search.esearchresult && search.esearchresult.idlist;
  if (!ids || !ids.length) {
    return { kind: "geo", gse, state: "UNRESOLVED", label: "GEO Lookup Unavailable", note: "No GDS summary ID returned." };
  }
  const summary = await fetchJson(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=gds&id=${encodeURIComponent(ids[0])}&retmode=json`
  );
  const doc = summary && summary.result && summary.result[ids[0]];
  if (!doc) {
    return { kind: "geo", gse, state: "UNRESOLVED", label: "GEO Summary Missing", note: "Summary record empty." };
  }
  const out = {
    kind: "geo",
    gse,
    state: "VERIFIED",
    label: `GEO ${gse} · n=${doc.n_samples || "?"} samples`,
    title: doc.title || gse,
    organism: doc.taxon || "Unknown",
    platform: doc.gpl ? `GPL${doc.gpl}` : "Unknown",
    nSamples: doc.n_samples || 0,
    gdstype: doc.gdstype || "Expression profiling",
    note: `Platform GPL${doc.gpl || "?"} | ${doc.taxon || "Organism N/A"} | n = ${doc.n_samples || "?"} samples.`,
  };
  await setCached(cacheKey, out);
  return out;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === "VERIFY_PAGE") {
      const ids = msg.identifiers || {};
      if (ids.gse) {
        const geo = await fetchGeoSummary(ids.gse);
        await chrome.storage.local.set({ pg_current_page: geo });
        await appendHistory({ id: ids.gse, title: geo.title, state: geo.state, label: geo.label });
        sendResponse(geo);
        return;
      }
      let doi = ids.doi || "";
      let titleHint = "";
      let yearHint = "";
      if (!doi && ids.pmid) {
        const ep = await resolvePmidToDoi(ids.pmid);
        if (ep) {
          doi = ep.doi;
          titleHint = ep.title;
          yearHint = ep.year;
        }
      }
      const res = await verifyDoi(doi);
      const payload = { kind: "paper", pmid: ids.pmid || "", arxivId: ids.arxivId || "", ...res };
      if (!payload.title && titleHint) payload.title = titleHint;
      if (!payload.year && yearHint) payload.year = yearHint;
      await chrome.storage.local.set({ pg_current_page: payload });
      await appendHistory({
        id: payload.doi || ids.pmid || ids.arxivId || "page",
        title: payload.title || payload.id,
        state: payload.state,
        label: payload.label,
      });
      sendResponse(payload);
      return;
    }

    if (msg.type === "BATCH_AUDIT") {
      const entries = parseBibtex(msg.raw || "").slice(0, 30);
      const rows = await Promise.all(
        entries.map(async (entry) => {
          const res = await verifyDoi(entry.doi, entry.title, entry.year);
          return { key: entry.key, doi: entry.doi, ...res };
        })
      );
      sendResponse({ rows });
      return;
    }

    if (msg.type === "OPEN_SIDEPANEL") {
      if (sender && sender.tab && sender.tab.windowId && chrome.sidePanel && chrome.sidePanel.open) {
        await chrome.sidePanel.open({ windowId: sender.tab.windowId });
      }
      sendResponse({ ok: true });
    }
  })().catch((err) => {
    sendResponse({ error: String(err) });
  });
  return true;
});
