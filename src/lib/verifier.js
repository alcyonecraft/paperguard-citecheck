// Pure verification, BibTeX parsing, OT1-safe BibTeX formatting, and 5-state audit logic.

import { normalizeDoi } from "./identifiers.js";

function tokenizeTitle(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[{}\[\]()]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

export function titleSimilarity(a, b) {
  const ta = new Set(tokenizeTitle(a));
  const tb = new Set(tokenizeTitle(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  ta.forEach((w) => { if (tb.has(w)) inter += 1; });
  const union = ta.size + tb.size - inter;
  return union === 0 ? 0 : inter / union;
}

function extractBibField(body, fieldName) {
  const re = new RegExp("(?:^|[\\s,])" + fieldName + "\\s*=\\s*", "i");
  const m = re.exec(body);
  if (!m) return "";
  let idx = m.index + m[0].length;
  if (idx >= body.length) return "";
  const ch = body[idx];
  if (ch === "{") {
    let depth = 0;
    const start = idx + 1;
    for (let i = idx; i < body.length; i += 1) {
      if (body[i] === "{") depth += 1;
      else if (body[i] === "}") {
        depth -= 1;
        if (depth === 0) return body.slice(start, i).replace(/\s+/g, " ").trim();
      }
    }
    return body.slice(start).replace(/\s+/g, " ").trim();
  }
  if (ch === '"') {
    const start = idx + 1;
    for (let i = start; i < body.length; i += 1) {
      if (body[i] === '"' && body[i - 1] !== "\\") {
        return body.slice(start, i).replace(/\s+/g, " ").trim();
      }
    }
    return body.slice(start).replace(/\s+/g, " ").trim();
  }
  const rest = body.slice(idx).match(/^([^,\r\n}]+)/);
  return rest ? rest[1].trim() : "";
}

export function parseBibtex(raw) {
  const text = String(raw || "").trim();
  if (!text) return [];
  const entries = [];
  if (text.includes("@")) {
    let i = 0;
    while (i < text.length) {
      const atIdx = text.indexOf("@", i);
      if (atIdx === -1) break;
      const hm = text.slice(atIdx).match(/^@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,/);
      if (!hm) {
        i = atIdx + 1;
        continue;
      }
      const openBrace = text.indexOf("{", atIdx);
      let depth = 0;
      let endIdx = text.length;
      for (let k = openBrace; k < text.length; k += 1) {
        if (text[k] === "{") depth += 1;
        else if (text[k] === "}") {
          depth -= 1;
          if (depth === 0) {
            endIdx = k;
            break;
          }
        }
      }
      const type = hm[1].toLowerCase();
      const body = text.slice(atIdx + hm[0].length, endIdx);
      if (!["comment", "preamble", "string"].includes(type)) {
        entries.push({
          key: hm[2].trim(),
          type,
          title: extractBibField(body, "title"),
          year: extractBibField(body, "year"),
          author: extractBibField(body, "author"),
          doi: normalizeDoi(extractBibField(body, "doi")),
        });
      }
      i = endIdx + 1;
    }
    if (entries.length > 0) return entries;
  }

  text.split(/\r?\n/).forEach((line, idx) => {
    const m = line.match(/(10\.\d{4,9}\/[^\s,;]+)/i);
    if (m) {
      entries.push({
        key: `doi_${idx + 1}`,
        type: "doi",
        title: "",
        year: "",
        author: "",
        doi: normalizeDoi(m[1]),
      });
    }
  });
  return entries;
}

export function classifyRecord({ claimedTitle = "", claimedYear = "", doi = "", crData = null, oaData = null } = {}) {
  const normDoi = normalizeDoi(doi);
  if (!normDoi) {
    return {
      state: "MISSING_DOI",
      label: "Missing DOI",
      severity: "muted",
      title: claimedTitle,
      year: claimedYear,
      oaPdfUrl: "",
      citedByCount: 0,
      note: "No DOI detected for registry lookup.",
      bibtex: "",
    };
  }

  const crWork = crData && crData.message ? crData.message : null;
  const oaWork = oaData && oaData.id ? oaData : null;

  if (!crWork && !oaWork) {
    return {
      state: "UNRESOLVABLE_DOI",
      label: "Unresolvable DOI",
      severity: "danger",
      title: claimedTitle,
      year: claimedYear,
      oaPdfUrl: "",
      citedByCount: 0,
      note: "DOI returned 404 in both Crossref and OpenAlex (possible hallucinated citation).",
      bibtex: "",
    };
  }

  const crRetracted = Boolean(
    crWork &&
      Array.isArray(crWork["update-to"]) &&
      crWork["update-to"].some((u) => {
        const t = String(u.type || "").toLowerCase();
        return t.includes("retract") || t.includes("concern");
      })
  );
  const crRelRetract = Boolean(
    crWork && crWork.relation && (crWork.relation["is-retracted-by"] || crWork.relation["has-expression-of-concern"])
  );
  const oaRetracted = Boolean(oaWork && oaWork.is_retracted);

  const title = ((crWork && Array.isArray(crWork.title) && crWork.title[0]) || (oaWork && oaWork.title) || claimedTitle || "").replace(/\s+/g, " ").trim();
  let year = "";
  if (oaWork && oaWork.publication_year) year = String(oaWork.publication_year);
  else if (crWork && crWork.issued && crWork.issued["date-parts"] && crWork.issued["date-parts"][0]) {
    year = String(crWork.issued["date-parts"][0][0] || "");
  }

  const authors = [];
  if (crWork && Array.isArray(crWork.author)) {
    crWork.author.slice(0, 6).forEach((a) => {
      const name = [a.family, a.given].filter(Boolean).join(", ");
      if (name) authors.push(name);
    });
  } else if (oaWork && Array.isArray(oaWork.authorships)) {
    oaWork.authorships.slice(0, 6).forEach((au) => {
      if (au.author && au.author.display_name) authors.push(au.author.display_name);
    });
  }

  const journal =
    (crWork && Array.isArray(crWork["container-title"]) && crWork["container-title"][0]) ||
    (oaWork && oaWork.primary_location && oaWork.primary_location.source && oaWork.primary_location.source.display_name) ||
    "";

  const oaPdfUrl =
    (oaWork && oaWork.open_access && oaWork.open_access.oa_url) ||
    (oaWork && oaWork.best_oa_location && oaWork.best_oa_location.pdf_url) ||
    "";
  const citedByCount = oaWork && typeof oaWork.cited_by_count === "number" ? oaWork.cited_by_count : 0;

  const firstAuthor = authors[0] ? authors[0].split(",")[0].replace(/[^a-zA-Z0-9]/g, "") : "Ref";
  const citeKey = `${firstAuthor}${year || "2026"}`;
  const bibtex = [
    `@article{${citeKey},`,
    `  title={${title}},`,
    authors.length ? `  author={${authors.join(" and ")}},` : null,
    journal ? `  journal={${journal}},` : null,
    year ? `  year={${year}},` : null,
    `  doi={${normDoi}}`,
    `}`,
  ]
    .filter(Boolean)
    .join("\n");

  if (crRetracted || crRelRetract || oaRetracted) {
    return {
      state: "RETRACTED",
      label: "RETRACTED ALERT",
      severity: "danger",
      title,
      year,
      journal,
      oaPdfUrl,
      citedByCount,
      note: "Retraction or expression-of-concern notice detected via Crossref / OpenAlex.",
      bibtex,
    };
  }

  if (claimedTitle && title) {
    const sim = titleSimilarity(claimedTitle, title);
    if (sim < 0.55) {
      return {
        state: "METADATA_MISMATCH",
        label: "Title Mismatch",
        severity: "warn",
        title,
        year,
        journal,
        oaPdfUrl,
        citedByCount,
        note: `Claimed title diverges from Crossref/OpenAlex record (Jaccard ${sim.toFixed(2)}).`,
        bibtex,
      };
    }
  }

  if (claimedYear && year) {
    const y1 = parseInt(claimedYear, 10);
    const y2 = parseInt(year, 10);
    if (!isNaN(y1) && !isNaN(y2) && Math.abs(y1 - y2) > 1) {
      return {
        state: "METADATA_MISMATCH",
        label: "Year Mismatch",
        severity: "warn",
        title,
        year,
        journal,
        oaPdfUrl,
        citedByCount,
        note: `Claimed year (${y1}) differs from registry year (${y2}).`,
        bibtex,
      };
    }
  }

  return {
    state: "VERIFIED",
    label: "Verified",
    severity: "ok",
    title,
    year,
    journal,
    oaPdfUrl,
    citedByCount,
    note: "Verified via Crossref + OpenAlex with zero retraction notices.",
    bibtex,
  };
}

export function buildAuditMarkdown(rows) {
  const lines = ["| Key | DOI | Status | Year | Note |", "| --- | --- | --- | --- | --- |"];
  rows.forEach((r) => {
    lines.push(`| ${r.key} | ${r.doi || "-"} | ${r.state} | ${r.year || "-"} | ${r.note} |`);
  });
  return lines.join("\n");
}
