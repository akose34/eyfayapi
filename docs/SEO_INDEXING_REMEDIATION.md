# SEO indexing remediation — December 2026

Trigger: Google Search Console (2026-12-03) — 12 discovered URLs, 4 indexed, 8 not indexed, with
the reasons "Excluded by noindex", "Page with redirect", "Crawled – currently not indexed" and
"Duplicate without user-selected canonical". The per-reason URL lists were **not** available to
this audit (no Search Console access); the mapping below is an inference from the live site.

## Live inventory (production, 2026-12-06, before the fix)

| URL                                                              | Status | Robots            | Canonical / target       | Sitemap | Intended                          |
| ---------------------------------------------------------------- | ------ | ----------------- | ------------------------ | ------- | --------------------------------- |
| `/`                                                              | 200    | —                 | self                     | yes     | index                             |
| `/hakkimizda/` `/hizmetler/` `/iletisim/` `/projeler/`           | 200    | —                 | self                     | yes     | index                             |
| `/projeler/proje-01/` … `proje-06/`                              | 200    | `noindex, follow` | self                     | no      | noindex until names are confirmed |
| `/projeler/proje-07/` … `proje-11/` (not linked)                 | 200    | `noindex`         | → `/projeler/`           | no      | redirect                          |
| `/faaliyetler/`, `/faaliyetlerimiz/` (not linked)                | 200    | `noindex`         | → `/hakkimizda/`         | no      | redirect                          |
| `/anaEkran.html` `/about.html` `/projeler.html` `/faaliyet.html` | 200    | —                 | meta refresh + canonical | no      | redirect (legacy URLs)            |
| `/index.html`                                                    | 200    | —                 | `/`                      | no      | duplicate, canonicalised          |
| `http://`, `www.` variants                                       | 301    | —                 | `https://eyfayapi.net/`  | no      | redirect                          |
| `/hakkimizda` (no slash)                                         | 301    | —                 | `/hakkimizda/`           | no      | redirect                          |
| unknown path                                                     | 404    | `noindex, follow` | —                        | no      | 404                               |

No `X-Robots-Tag` header is sent (GitHub Pages cannot set headers). robots.txt allows everything
and names the sitemap. The sitemap lists exactly the 5 indexable pages.

## Findings

| Severity | Finding                                                                                                                                                                                                                                                   | Action                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Medium   | Redirect documents for retired routes and withheld projects combined an instant meta refresh with `noindex` — conflicting signals that report as "Excluded by noindex" instead of "Page with redirect".                                                   | `noindex` removed in production (kept in staging)  |
| Low      | No page-level `WebPage` node in the structured data                                                                                                                                                                                                       | Added (`AboutPage`/`ContactPage`/`CollectionPage`) |
| Low      | No automated check of the live site after a deployment                                                                                                                                                                                                    | `npm run seo:live`                                 |
| Info     | Six placeholder project pages are `noindex, follow` (documented owner gate: names unconfirmed). This is the main source of the "noindex" email.                                                                                                           | **Kept** — intentional                             |
| Info     | `http`, `www`, no-slash and legacy `.html` URLs redirect to the preferred URLs                                                                                                                                                                            | Kept — intentional                                 |
| Info     | `/index.html` duplicates `/` but declares the canonical `/`; "Duplicate without user-selected canonical" most likely comes from pre-launch crawls of the legacy site, which had no canonical tags and served `http` and `https` before HTTPS was enforced | No change; resolves on recrawl                     |

Performance (local Lighthouse, 1 run, mobile): Performance 98–100, CLS ≤ 0.017, TBT ≤ 21 ms —
no change needed.

## Unlocking the project pages

When the owner confirms a project's name (`status: 'VERIFIED'` in `src/data/projects.ts`), its page
loses `noindex` automatically; also remove the `/projeler/proje-` filter in `astro.config.ts` so it
enters the sitemap (verify-dist enforces sitemap = indexable pages).
