# Keycloak theme implementation contract

`themes/apiary/` is the only deployable output of this repository. Theme code
may change markup, styling, images, and presentation-only messages. It must not
implement authentication, authorization, account provisioning, session logic,
MFA policy, or recovery policy.

## Layout

Keycloak theme types live directly below `themes/apiary/`, for example:

```text
themes/apiary/
├── login/
├── account/
└── email/
```

Each type must declare its supported Keycloak parent in `theme.properties`.
Prefer inherited upstream templates and small resource overrides; copied
FreeMarker templates must be reviewed again whenever the pinned Keycloak
version changes.

## The look

The theme wears the dashboard's look ("Verbatim", `Xore-Inc/apiary-dashboard`,
`DESIGN.md` there): paper and ink, thin rules, round corners (0.625rem for
buttons and fields), no shadow, the one main button in the marker and every
other button filled with ink, red only for an error, links underlined, the mark in the bar. The sign-in
page is the dashboard's shell before anyone is in it; the account pages are
that shell with its navigation.

- **Roles, not colours.** Every colour in `login.css` and `account.css` is a
  role from `css/tokens.css` (`--apiary-paper`, `--apiary-ink`, ...), the file
  the dashboard generates from its theme. It carries light, dark
  (`light-dark()`, following `color-scheme`) and more contrast
  (`prefers-contrast: more`). Never edit it here and never write a literal
  colour beside it; the one exception is the white ground of the picture to
  scan (it must stay black on white in both modes) and the mail shell, which
  has no custom properties and repeats the roles' values as literals.
- **Taking over a new version.** Copy the dashboard's
  `public/brand/verbatim/tokens.css` over the `tokens-*.css` in
  `login/resources/css/` and `account/resources/css/`, run
  `.github/scripts/theme-names.py --write`, update its hash and the commit in
  `themes/apiary/theme.lock` (the same for the mark, the favicon, the fonts
  and the wordmark picture for mail), then run the regression suite and look
  at the pictures.
- **PatternFly is answered, not replaced.** The parent's own sheets stay;
  the look sets PatternFly's variables to the roles and adds the few rules
  its variables do not reach. `html:root` carries the answers, so they hold
  under PatternFly's dark class as well.
- **Light and dark.** The pages follow the system until a reader chooses a
  mode with the switch in the bar (`xore-auth.js`, stored as `apiary-mode`
  in the browser); the choice sets `data-theme` on `<html>` and PatternFly's
  own dark class. Without JavaScript the pages follow the system.
- **Words the look adds.** Two lines are set by `login.css`, because the
  parent has no place for them: the question the product answers ("How far
  did they get?") over the title of the pages where one signs in, and under
  every form what this door is ("One sign-on for every service behind the
  gate. Protected · all activity logged").
- **Typefaces.** Schibsted Grotesk and Atkinson Hyperlegible Mono (SIL OFL
  1.1), served from the theme itself (`fonts/`, declared in `css/fonts.css`).
  A code that is typed is set in the mono face.

## File names carry their content (#124)

Keycloak serves a theme file under an address that stays the same when only
the theme changes (`/resources/<tag>/login/apiary/css/...`) and lets it be
kept for 30 days. A file changed under its old name is therefore not fetched
by anyone who has been there, nor by the delivery network: they get the new
page with the old styles and script. So every file below `*/resources/` is
named after its content: `login-1a2b3c4d.css`.

- After editing such a file (keep its name, or drop the hash) run
  `.github/scripts/theme-names.py --write`. It renames the file and the
  references in `theme.properties`, the stylesheets, the mail shell and
  `theme.lock`. Without `--write` it checks, as CI does.
- `login/theme.properties` declares the favicon (`favicons.apiary=`):
  otherwise the parent's template asks for `img/favicon.ico` by that name.
- `test/specs/theme-upgrade.spec.ts` visits the old theme and then this one
  with the same browser cache, against a Keycloak that lets files be kept as
  production does.
- A mail already sent names the wordmark it was sent with; after the picture
  changes, such a mail shows its text in place of the picture.

## Deployment contract

- APIARY owns the pinned Keycloak version and mounts this directory read-only.
- Assets must work without a CDN or runtime network fetch.
- Do not put secrets, realm exports, users, client configuration, or deployment
  scripts here.
- Preserve keyboard navigation, visible focus, reduced-motion preferences,
  screen-reader labels, and useful error states.
- Never hide or weaken the mandatory MFA enrollment flow.

Before merging, test login, first-login password replacement and TOTP
enrollment, invalid credentials, password reset, logout, and the admin-host
login at mobile and desktop widths against APIARY's pinned Keycloak image.
The pinned runtime does not expose a recovery-code required-action factory;
account recovery is an administrator-driven credential reset.

## Keycloak upgrades (#101)

`themes/apiary/keycloak.lock` is the compatibility record: the exact
image/digest APIARY deploys, sha256 hashes of the upstream `keycloak.v2`
files this theme's CSS actually depends on (`theme.properties`,
`template.ftl`, `resources/css/styles.css`), the specific DOM IDs/classes
`login.css` reaches into, and (`[email_upstream_files]`) the one upstream
`base/email` file `themes/apiary/email/html/template.ftl` replaces — a
different upstream tree from `keycloak.v2/login`, since `base/email` has no
`keycloak.v2` override and no `theme.properties` of its own for this
release. `.github/workflows/theme.yml` runs
`.github/scripts/verify-keycloak-compat.sh` on every push/PR, which
re-fetches those files fresh from the pinned tag and fails CI with a
readable diff if they've drifted from what's recorded — this is a CSS-only
child theme, so a change to keycloak.v2's markup or class names is a real
compatibility break even though no line in this repo changed. The account
console (`keycloak.v3`) has no equivalent file-hash check: it's a compiled
React SPA with no individually-fetchable FreeMarker/CSS files to hash, so
its upgrade-compatibility coverage is a DOM-hook selector scan instead —
see `test/specs/account.spec.ts`'s "Account theme DOM-hook compatibility"
describe block.

A Keycloak version bump requires, in order:

1. Update `[keycloak]` in `keycloak.lock` to the new image, digest, and
   matching `git_tag`/`git_commit`.
2. Re-derive `[upstream_files]`'s and `[email_upstream_files]`'s hashes
   against the new tag (the same `raw.githubusercontent.com/keycloak/keycloak/<tag>/...`
   paths `verify-keycloak-compat.sh` fetches) and update them.
3. Re-derive `[required_dom_hooks]` if `login.css` gained/lost selectors
   (regenerate command is in the file's own comment).
4. Run the full pre-merge checklist above against the new image, plus every
   flow #103's interaction layer touches once that exists, plus
   `test/specs/account.spec.ts`'s DOM-hook scan and `test/specs/email.spec.ts`.
5. Only then does `verify-keycloak-compat.sh` pass again — do not edit the
   recorded hash to make a real drift finding go away without doing 1-4.

**Local development**: Keycloak's theme cache serves stale resources across
edits by default. Set `spi-theme-static-max-age=-1` and
`spi-theme-cache-themes=false` / `spi-theme-cache-templates=false` (start
options or realm `KC_SPI_THEME_*` env vars) while iterating locally so CSS/
template changes show up without a restart. **Production must not run with
these disabled** — APIARY's deployed Keycloak keeps the default caching
behavior; only ever disable it in a local/throwaway instance used for theme
development, never against the real stack.

## Regression suite (#102)

`test/` renders this theme against a real disposable Keycloak instance —
`test/docker-compose.test.yml`, pinned to `keycloak.lock`'s exact
image+digest, mounting `themes/apiary` read-only and importing
`test/fixtures/realm-export.json` (a throwaway `test-apiary` realm mirroring
the real realm's key settings: registration off, TOTP mandatory, no SSO
providers). No production credentials or external IdPs are involved.

A second instance, `keycloak-cached` (port 8181), keeps theme files as
production does and serves `test/upgrade-themes/`, which
`theme-upgrade.spec.ts` fills from git.

Run locally:

```bash
cd test
docker compose -f docker-compose.test.yml up -d
# wait for both healthy: docker inspect test-keycloak-1 test-keycloak-cached-1 --format '{{.State.Health.Status}}'
npm ci
npx playwright install chromium
npx playwright test                    # all six viewport tiers
npx playwright test --project=desktop-1440   # one tier while iterating
docker compose -f docker-compose.test.yml down -v
```

Baseline screenshots live under `test/specs/login.spec.ts-snapshots/`, one
per viewport project. Updating a baseline is a real content decision, not a
formality — regenerate with `npx playwright test --update-snapshots=all` on
a fresh realm (`down -v`, `up -d`; the suite changes its users), then
**look at the diff in the actual PNG**, not just accept it, and say in the
PR which Xore/Keycloak pin (if any) motivated the change (#102's own
acceptance criterion). CI uploads the HTML report (including before/after/
diff images on any failure) as a workflow artifact.

`--update-snapshots` without `=all` rewrites a picture only when the
comparison fails, and the comparison is lenient (2 % of the pixels, and a
pale grey counts as the paper beside it): when the whole look was replaced
in 2026-12, the old account pictures still passed against the new pages.
After a change of the look, always regenerate with `=all`.

The theme's typefaces carry Latin only, so Arabic text is set in whatever
Arabic font the reader's system has. For the right-to-left picture that
would tie it to the machine, so that test gives the page Noto Sans Arabic
(`test/arabic-font.ts`, from a package pinned in `test/package.json`, under
the theme's own family names) and fails if any glyph on the page was drawn
by a font of the machine. The theme itself ships no Arabic face. A new
version of the package can change the letters: regenerate the `login-rtl`
pictures in the same change.

This suite already caught two real bugs no static review had (both fixed
in the same change that added the suite): `#kc-header-wrapper`'s title text
was fully invisible in light mode (keycloak.v2's own `styles.css` sets
`color: ... !important`, silently beating this theme's non-`!important`
override), and the vendored `xore-theme.css` was pulling Fira Sans/Space
Grotesk/Fira Code from Google Fonts on every page load — a real violation
of the no-CDN deployment contract above, patched out with the removal
documented in `keycloak.lock`. (That sheet is gone since the look was
replaced; the suite's check for outside requests stays.)

Not yet covered here (tracked in `docs/PAGE-MATRIX.md` as open, not
silently untested): WebAuthn/passkey ceremonies, `select-authenticator`,
consent/device-code flows, RTL, 200% zoom, forced-colors, and reduced-motion
interaction (only the static CSS rule is asserted, not simulated motion).
