# Dartcade docs site

The user docs for [docs.dartca.de](https://docs.dartca.de): how Dartcade works and how to set it up. Built with
[Docusaurus](https://docusaurus.io) 3, docs only (the docs are the site root, no blog), with local search
([`@easyops-cn/docusaurus-search-local`](https://github.com/easyops-cn/docusaurus-search-local), no external service).

## The rule

**A PR that changes a user-facing flow updates its page here in the same PR.** A new setting, a renamed button, a new
game option, a new environment variable or flag: change the page that describes it. Document only what is released or on
`main`; mark a flagged feature with an `:::info[Early access]` box naming its flag.

## Run it locally

Node 22 (`mise.toml`). This package has its own lockfile and is not part of the repo root's install.

```bash
cd docs-site
npm ci
npm start          # dev server with hot reload on http://localhost:3000
npm run build      # the static site in build/, fails on any broken link or image
npm run serve -- --port 18081   # serve the build
```

## Add a page

1. Add a Markdown file under `docs/`, or in a section folder (`game-modes/`, `features/`, `self-hosting/`).
2. Give it frontmatter: `title`, a one-sentence `description`, and `sidebar_position` (its place in the sidebar).
3. Link other pages by their path, such as `[Pair your board](/bridge)`. The build fails on a broken link.
4. Run `npm run format` at the repo root: oxfmt formats this Markdown like the rest of the repo.

The sidebar is generated from the folders. A folder's `_category_.json` sets its label and place.

Write for players first, then self-hosters: short sentences, second person, the app's own words for buttons and pages.

## Screenshots

Pages show the screenshots feature PRs keep in the repo's `docs/<feature>/`. `scripts/images.sh` copies the ones the
pages use into `static/img/` as WebP (at most 1600 px wide). Add a line to its list for a new one, then run it:

```bash
nix shell nixpkgs#libwebp -c scripts/images.sh   # or with cwebp on the PATH: scripts/images.sh
```

The `mode-*.webp` match screens come from the landing page's media.

## Theme

`src/css/custom.css` maps the app's tokens (`backend/frontend/src/app.css`, the design canvas's `tokens.json`) onto
Infima's variables: colours, borders, radius, spacing. The app is dark only, so the site is too. Text uses the system
font stack (Infima's defaults), so the site ships no font files; the Dartcade look comes from the colours, the mark and
the shapes. Code colours are in `src/prism.js`.

## Hosting: Cloudflare Pages

docs.dartca.de is a Cloudflare Pages project connected to this repository. Its settings:

| Setting                | Value                                               |
| ---------------------- | --------------------------------------------------- |
| Production branch      | `docs-live`                                         |
| Root directory         | `docs-site`                                         |
| Build command          | `npm ci && npm run build`                           |
| Build output directory | `build`                                             |
| Node version           | from `docs-site/.node-version` (22, as `mise.toml`) |

No secrets, environment variables or wrangler are needed. Pages serves `404.html` for missing pages and `/bridge` from
`bridge.html` by itself.

**Production shows released behaviour.** The docs follow `main`, where a feature PR updates its page, but production
must not show a feature before it ships. So production is the `docs-live` branch, not `main`: the Release workflow's
`docs-live` job moves `docs-live` to each `v*` tag's commit (only that branch, only for tags pushed to this
repository). Every other branch and every PR gets a preview deploy on its own `*.pages.dev` address.

To put a fix to the docs live between releases, tag a release, or move the branch by hand to a commit whose docs match
the released app: `git push --force origin <commit>:refs/heads/docs-live`.

`docs-site/Dockerfile` (nginx, static) stays as an option for running the docs on your own server, like the landing
page: `docker build -t dartcade-docs docs-site && docker run --rm -p 8081:80 dartcade-docs`.

## Versions

The site has one version, the latest release. To keep a copy per release later, run
`npx docusaurus docs:version X.Y.Z` at the tag: it snapshots `docs/` into `versioned_docs/` and adds a version menu.
