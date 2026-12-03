# PaperGuard / CiteCheck — Academic Retraction & Citation Verifier (Chrome MV3)

Minimal-DOM Chrome/Edge extension built for researchers browsing **PubMed**, **arXiv**, **Google Scholar**, and **NCBI GEO**.

## Features
- **Identifier-First Extraction (Zero Fragile Scraping)**: Reads canonical `PMID`, `DOI`, `arXiv ID`, and `GSE` accession directly from URLs and `<meta>` tags.
- **Real-Time Retraction & Expression-of-Concern Alerts**: Cross-checks Crossref `update-to` / `relation` metadata and OpenAlex `is_retracted` status.
- **NCBI GEO Dataset Companion**: Summarizes sample count (`n_samples`), platform (`GPL`), and organism right on GEO accession pages.
- **5-State Batch BibTeX Auditor (Side Panel)**: Paste `.bib` entries or raw DOIs to classify `VERIFIED`, `RETRACTED`, `METADATA_MISMATCH`, `UNRESOLVABLE_DOI`, or `MISSING_DOI`, and export a Markdown audit table.
- **One-Click OT1-Safe BibTeX & Open-Access Text**: Copy clean BibTeX or jump straight to open-access PDFs.

## Install Unpacked (Developer Mode)
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select this repository folder (`b1-paperguard-citecheck`).
3. Visit any PubMed, arXiv, or NCBI GEO page, or click the toolbar icon to open the Side Panel.

## Automated Tests
```bash
node tests/test_paperguard.mjs
```

## Ecosystem
- 6-in-1 Free Browser QA Tools: https://alcyonecraft.github.io/tools.html
- CLI Citation Auditor (`alcyone-cite-audit`): https://pypi.org/project/alcyone-cite-audit/
