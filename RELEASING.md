# Releasing the Private `@incantly/*` GitHub Packages SDK

We do **not** publish `@incantly/*` to the public npm registry (`npmjs.org`).
All SDK packages publish exclusively to **GitHub Packages (`https://npm.pkg.github.com`)** under the **`Incantly`** GitHub organization, locked down so **only `Incantly` organization members and authorized `Incantly` deployments** can install them.

---

## 1. How Forks vs. the `Incantly` Organization Work

- **Development & testing in your fork (`Belloabraham121/incantly-solutus`):**
  - Build, pack, and consumer smoke checks (`npm run build:packages`, `npm run check:pack`, `npm run check:release`) run on every PR and push in both your fork and the org repo.
  - The publish step in `.github/workflows/release.yml` is guarded by `if: github.repository == 'Incantly/incantly-solutus'`, so tags or tests in a personal fork never fail trying to publish `@incantly/*` to a personal namespace.
- **Publishing in the organization (`Incantly/incantly-solutus`):**
  - Merge your fork's `main` into `Incantly/incantly-solutus` via Pull Request.
  - Push the version tag (`vX.Y.Z`) to `Incantly/incantly-solutus`. GitHub Actions runs full verification, publishes all 11 `@incantly/*` packages to `https://npm.pkg.github.com` under `Incantly`, and creates the GitHub Release with the detailed notes from `CHANGELOG.md` and attached `.tgz` tarballs.

---

## 2. Locking Installation Strictly to `Incantly` (Private Access Only)

To ensure **nobody outside `Incantly`** can install `@incantly/*` (even if `incantly-solutus` is public):

1. After the first `v0.1.0` tag publishes on `Incantly/incantly-solutus`, open **`https://github.com/orgs/Incantly/packages`**.
2. Open each `@incantly/*` package → **Package settings**:
   - Under **Danger Zone → Change package visibility**, set visibility to **Private** (once set to Private, only `Incantly` organization members and tokens granted `read:packages` on `Incantly` can download any current or future version; everyone else receives `404 Not Found` / `401 Unauthorized`).
   - Under **Manage Actions access**, add your private consumer repos (`Incantly/app`, `Incantly/api`, `Incantly/landing`) with **Read** role so their GitHub Actions workflows can install `@incantly/*` without needing a separate Personal Access Token.

### Installing in Your Frontend (`Incantly/app`, Cloudflare Pages, Brimble)

1. Add `.npmrc` to the root of your frontend repository (never hardcode the token in `.npmrc` — reference the environment variable):
   ```ini
   @incantly:registry=https://npm.pkg.github.com
   //npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}
   ```
2. Create a classic GitHub Personal Access Token (with **only** the `read:packages` scope, authorized for the `Incantly` org):
   - **Local machine:** `export GITHUB_PACKAGES_TOKEN=ghp_...` in your shell profile (`~/.zshrc`).
   - **Cloudflare Pages / Brimble:** Add `GITHUB_PACKAGES_TOKEN` as an encrypted build environment secret.
3. Install any SDK package normally:
   ```bash
   npm install @incantly/board@0.1.0 @incantly/sdk@0.1.0
   ```

---

## 3. Step-by-Step Release Checklist (With Detailed Release Notes)

Every release **must** include a detailed explanation in `CHANGELOG.md` covering what the release entails (`### Release Summary`), new capabilities (`### Features`), root-cause bug fixes (`### Bug Fixes`), performance changes (`### Performance`), and any breaking changes. Releases without detailed notes are automatically rejected by CI.

1. **Cut a release branch from `integration`:**
   ```bash
   git checkout -B chore/release-0.2.0 origin/integration
   ```
2. **Scaffold the new version entry in `CHANGELOG.md` and bump `release.json`:**
   ```bash
   npm run release:prepare -- 0.2.0
   ```
3. **Write the detailed release notes in `CHANGELOG.md`:**
   - Replace the `TODO` under `### Release Summary` with a clear explanation of what the release entails.
   - Review and flesh out `### Features`, `### Bug Fixes`, `### Performance`, and `### Breaking Changes`.
4. **Verify everything locally:**
   ```bash
   npm run check
   npm run release:verify
   ```
   (`release:verify` runs `release-notes.mjs check`, compiles all 11 packages into `dist/packages/`, packs all 11 `.tgz` tarballs, and smoke-tests them in an isolated external Node ESM + TypeScript `NodeNext` & `Bundler` consumer project.)
5. **Merge through the branch pipeline (`feat/chore` → `integration` → `main` → `Incantly/incantly-solutus`):**
   - Open PR into `integration` → merge.
   - Open PR from `integration` into `main` → merge.
   - Open PR from your fork `main` into `Incantly/incantly-solutus:main` → merge.
6. **Tag and push on `Incantly/incantly-solutus` to trigger automated publishing:**
   ```bash
   git tag v0.2.0
   git push upstream v0.2.0
   ```
