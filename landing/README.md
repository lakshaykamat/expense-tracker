# Spendra landing page

Independent, dependency-free static site. Existing Next.js, API and Android apps are unchanged.

Build with Node 22+: `cd landing` then `npm run build`. Preview `dist/` with any static HTTP server. All asset paths are relative and work under the GitHub Pages repository subpath.

Enable **Settings → Pages → Source → GitHub Actions** in GitHub, then run the Deploy Spendra landing page workflow or push these changes to main. The workflow builds and deploys only this site. Release publications and a daily schedule also refresh its bundled metadata. No deployment has been performed locally.

The browser requests the latest stable published release from the unauthenticated GitHub Releases API on each visit. If unavailable or rate limited, it uses bundled release metadata (or previously cached details), clearly labeled as a fallback. With JavaScript disabled, download links open GitHub's latest release page. The build refreshes metadata and falls back to `release.json` when offline. No API token is exposed.

Screenshots are the updated Expenses, Budgets and Insights app captures supplied by the user, converted to WebP at 393px and 786px widths. The partial personal-document expense title in the Expenses capture was replaced with a neutral label before inclusion. The Settings capture, which contains an account email, is not distributed with the site. Branding and favicons use the existing Spendra logo.

Privacy statements were checked against `android-app/README.md`, the merged Android release manifest, the PhonePe accessibility service and parser, `data/TrackerRepository.kt`, and `data/Database.kt`. The v2 release does not register an SMS receiver or request SMS permissions; PhonePe detection reads supported on-screen confirmation text directly from PhonePe. There is no separate privacy policy in this repository; the footer links to implementation-based data notes. Recheck these notes when app data behavior changes.

Validation performed: production build, JavaScript syntax check, and Chrome rendering at 320, 375, 768 and 1440px. All images decoded, the page had no horizontal overflow, and all three download buttons resolved to the latest published v1.2.0 APK. The responsive gallery scrolls horizontally on narrow screens.

Icons are static SVGs from the existing Lucide icon set, with its license in assets/lucide-LICENSE.txt. They require no runtime icon dependency.

## Search visibility

The canonical production URL is `https://your-spendra.vercel.app/`. The page includes descriptive metadata, social previews, SoftwareApplication structured data, descriptive image alt text, a sitemap and a root robots file. Run `npm test` from `landing/` to check the SEO references.

The 1200×630 social card uses the app screenshots. To regenerate it, install Pillow and run `python scripts/generate-social.py` from `landing/`. Pillow is only needed for image generation.

For Vercel, set the project Root Directory to `landing`. The local `vercel.json` builds the site into `dist`, including `robots.txt` and `sitemap.xml`. After an authorized deployment, verify those URLs at the domain root and submit the sitemap in Google Search Console. If the production domain changes, update the canonical, social URLs, structured data, sitemap and robots file together.
