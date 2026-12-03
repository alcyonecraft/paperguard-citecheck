import assert from "node:assert/strict";
import { extractIdentifiers, normalizeDoi } from "../src/lib/identifiers.js";
import { buildAuditMarkdown, classifyRecord, parseBibtex, titleSimilarity } from "../src/lib/verifier.js";

// 1. Identifier extraction across PubMed, arXiv, GEO, Scholar
const pubmed = extractIdentifiers({
  url: "https://pubmed.ncbi.nlm.nih.gov/38400111/",
  metaMap: { citation_doi: "https://doi.org/10.1097/CCM.0000000000006001" },
});
assert.equal(pubmed.source, "pubmed");
assert.equal(pubmed.pmid, "38400111");
assert.equal(pubmed.doi, "10.1097/ccm.0000000000006001");

const arxiv = extractIdentifiers({ url: "https://arxiv.org/abs/1706.03762v7" });
assert.equal(arxiv.source, "arxiv");
assert.equal(arxiv.arxivId, "1706.03762");
assert.equal(arxiv.doi, "10.48550/arxiv.1706.03762");

const geo = extractIdentifiers({ url: "https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE123456" });
assert.equal(geo.source, "geo");
assert.equal(geo.gse, "GSE123456");

// 2. BibTeX parsing + 5-state classification
const entries = parseBibtex(`
@article{Good2024,
  title={Calibration of Clinical Models},
  year={2024},
  doi={10.1000/good}
}
`);
assert.equal(entries.length, 1);
assert.equal(normalizeDoi("DOI:10.1000/GOOD."), "10.1000/good");

const retracted = classifyRecord({
  claimedTitle: "Some COVID Study",
  claimedYear: "2020",
  doi: "10.1016/S0140-6736(20)31180-6",
  crData: { message: { title: ["Some COVID Study"], "update-to": [{ type: "retraction" }] } },
  oaData: { id: "W1", is_retracted: true, publication_year: 2020 },
});
assert.equal(retracted.state, "RETRACTED");

const mismatch = classifyRecord({
  claimedTitle: "Quantum Entanglement in Photonic Crystals",
  claimedYear: "2024",
  doi: "10.1000/good",
  crData: { message: { title: ["Sepsis Mortality Prediction in ICU Cohorts"] } },
  oaData: { id: "W2", is_retracted: false, publication_year: 2024 },
});
assert.equal(mismatch.state, "METADATA_MISMATCH");

const ok = classifyRecord({
  claimedTitle: "Sepsis Mortality Prediction in ICU Cohorts",
  claimedYear: "2024",
  doi: "10.1000/good",
  crData: { message: { title: ["Sepsis Mortality Prediction in ICU Cohorts"], author: [{ family: "Chen", given: "Wei" }] } },
  oaData: { id: "W2", is_retracted: false, publication_year: 2024, open_access: { oa_url: "https://example.org/oa.pdf" } },
});
assert.equal(ok.state, "VERIFIED");
assert.ok(ok.bibtex.includes("@article{Chen2024,"));
assert.ok(titleSimilarity("Hello World", "hello world!") > 0.99);

const md = buildAuditMarkdown([{ key: "Good2024", doi: "10.1000/good", state: "VERIFIED", year: "2024", note: "OK" }]);
assert.ok(md.includes("| Good2024 |"));

console.log("ALL_PAPERGUARD_TESTS_PASSED");
