// Identifier-first extraction for PubMed, arXiv, Google Scholar, and NCBI GEO.
// Avoids fragile DOM scraping by prioritizing canonical URLs and standard <meta> tags.

export function normalizeDoi(raw) {
  if (!raw) return "";
  return String(raw)
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .replace(/[.,;)\]]+$/, "")
    .trim()
    .toLowerCase();
}

export function extractIdentifiers({ url = "", metaMap = {}, textHint = "" } = {}) {
  const result = {
    source: "unknown",
    doi: "",
    pmid: "",
    arxivId: "",
    gse: "",
  };

  const u = String(url || "");

  // 1. NCBI GEO Accession
  if (/ncbi\.nlm\.nih\.gov\/geo\/query\/acc\.cgi/i.test(u)) {
    result.source = "geo";
    const m = u.match(/[?&]acc=(GSE\d+)/i) || String(textHint || "").match(/\b(GSE\d{3,})\b/i);
    if (m) result.gse = m[1].toUpperCase();
  }

  // 2. PubMed
  if (/pubmed\.ncbi\.nlm\.nih\.gov\//i.test(u)) {
    result.source = "pubmed";
    const m = u.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d{5,10})/i);
    if (m) result.pmid = m[1];
  }

  // 3. arXiv
  if (/arxiv\.org\/abs\//i.test(u)) {
    result.source = "arxiv";
    const m = u.match(/arxiv\.org\/abs\/([0-9]{4}\.[0-9]{4,5}(?:v\d+)?|[a-z-]+\/\d+)/i);
    if (m) result.arxivId = m[1].replace(/v\d+$/i, "");
  }

  // 4. Google Scholar
  if (/scholar\.google\.com/i.test(u)) {
    result.source = "scholar";
  }

  // Standard academic <meta> tags take precedence for DOI / PMID / arXiv
  if (metaMap.citation_doi && !result.doi) {
    result.doi = normalizeDoi(metaMap.citation_doi);
  }
  if (metaMap.citation_pmid && !result.pmid) {
    const pm = String(metaMap.citation_pmid).match(/\d+/);
    if (pm) result.pmid = pm[0];
  }
  if (metaMap.citation_arxiv_id && !result.arxivId) {
    result.arxivId = String(metaMap.citation_arxiv_id).replace(/v\d+$/i, "").trim();
  }

  // Derive arXiv canonical DOI when present
  if (!result.doi && result.arxivId && /^\d{4}\.\d{4,5}$/.test(result.arxivId)) {
    result.doi = "10.48550/arxiv." + result.arxivId.toLowerCase();
  }

  // Fallback DOI scan in textHint
  if (!result.doi && textHint) {
    const dm = String(textHint).match(/\b(10\.\d{4,9}\/[^\s,;<>"]+)/i);
    if (dm) result.doi = normalizeDoi(dm[1]);
  }

  return result;
}
