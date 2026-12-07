/**
 * SEO indexing remediation (2026-12): guards against the signals behind the
 * Search Console exclusions. Built output is checked by scripts/verify-dist.mjs;
 * the live site by scripts/check-live-seo.mjs.
 */
import { describe, expect, it } from 'vitest';
import { legacyRedirects } from '@/data/legacy-redirects';
import { redirectRobotsContent, robotsContent } from '@/lib/seo';
import { readRoot } from './helpers';

describe('redirect documents', () => {
  it('carry no robots meta in production and noindex only in staging', () => {
    expect(redirectRobotsContent({})).toBeNull();
    expect(redirectRobotsContent({ SITE_INDEXING: 'on' })).toBeNull();
    expect(redirectRobotsContent({ SITE_INDEXING: 'off' })).toBe('noindex');
  });

  it('legacy URL stubs are plain redirects, never noindex', () => {
    for (const { from } of legacyRedirects) {
      const stub = readRoot(`public${from}`);
      expect(stub, from).not.toMatch(/name="robots"/i);
      expect(stub, from).toMatch(/<link rel="canonical" href="https:\/\/eyfayapi\.net\//);
    }
  });

  it('the shared redirect component does not hard-code noindex', () => {
    const component = readRoot('src/components/RedirectDocument.astro');
    expect(component).not.toContain('content="noindex"');
    const project = readRoot('src/pages/projeler/[slug].astro');
    expect(project).not.toContain('content="noindex"');
  });
});

describe('production indexing configuration', () => {
  const config = readRoot('astro.config.ts');

  it('uses the preferred host (https, no www) and trailing slashes', () => {
    expect(config).toContain("site: 'https://eyfayapi.net'");
    expect(config).toContain("trailingSlash: 'always'");
    expect(readRoot('CNAME').trim()).toBe('eyfayapi.net');
  });

  it('only placeholder pages use the page-level noindex', () => {
    expect(robotsContent({ noindex: false })).toBeNull();
    const noindexPages = ['src/pages/index.astro', 'src/pages/hakkimizda.astro']
      .concat(['src/pages/hizmetler.astro', 'src/pages/iletisim.astro'])
      .concat(['src/pages/projeler/index.astro'])
      .filter((file) => /<BaseLayout\b[^>]*\bnoindex\b/.test(readRoot(file)));
    expect(noindexPages).toEqual([]);
  });

  it('no workflow sets SITE_INDEXING=off for the production deployment', () => {
    const deploy = readRoot('.github/workflows/deploy.yml');
    expect(deploy).not.toMatch(/SITE_INDEXING:\s*'?off/);
  });
});
