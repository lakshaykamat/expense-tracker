# Spendra landing page

Independent, dependency-free static site. Existing Next.js, API and Android apps are unchanged.

Build with Node 22+: `cd landing` then `npm run build`. Preview `dist/` with any static HTTP server. All asset paths are relative and work under the GitHub Pages repository subpath.

Enable **Settings → Pages → Source → GitHub Actions** in GitHub, then run the Deploy Spendra landing page workflow or push these changes to main. The workflow builds and deploys only this site. Release publications and a daily schedule also refresh its bundled metadata. No deployment has been performed locally.

The browser requests the latest stable published release from the unauthenticated GitHub Releases API on each visit. If unavailable or rate limited, it uses bundled release metadata (or previously cached details), clearly labeled as a fallback. With JavaScript disabled, download links open GitHub's latest release page. The build refreshes metadata and falls back to `release.json` when offline. No API token is exposed.

Screenshots are the four supplied app captures, converted to WebP. The hero includes responsive 393px/786px sources; the gallery uses lazy-loaded 393px images. Settings contains the account email shown in the original user-provided screenshot. Branding, favicons, and the social preview use the supplied `mobile/assets/app-logo.png`, cropped to remove excess outer whitespace and resized for the web.

Privacy statements were checked against `android-app/README.md`, `detection/SmsReceiver.kt`, `detection/SmsParser.kt`, `data/TrackerRepository.kt`, and `data/Database.kt`. There is no separate privacy policy in this repository; the footer links to implementation-based data notes. Recheck these notes when app data behavior changes.

Validation performed: production build, JavaScript syntax check, real Chrome rendering at 320/375/768/1440 widths with no horizontal overflow, all mobile screenshot image decodes after scrolling into view, native privacy accordion interaction, API failure fallback, no browser JavaScript errors, and HTTP 200 for the direct APK URL. Browser preview captures are ignored by Git.

Icons are static SVGs from the existing Lucide icon set, with its license in assets/lucide-LICENSE.txt. They require no runtime icon dependency.
