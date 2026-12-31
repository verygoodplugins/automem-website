---
title: Release Process
description: CI/CD pipeline and automated release workflow for mcp-automem — from conventional commits through npm publishing and Claude Desktop extension distribution.
sidebar:
  order: 4
---

This page describes the CI/CD pipeline and automated release workflow for the mcp-automem package. The release process is fully automated using Release Please with conventional commits, requiring no manual version bumping or changelog updates.

For build and test procedures, see [Testing](/docs/development/testing/).

## CI/CD Pipeline Overview

The pipeline operates in three stages:

1. **Development Stage**: Local git hooks enforce commit message conventions via Husky and commitlint
2. **Validation Stage**: Automated workflows verify code quality, security, and functionality on every change
3. **Release Stage**: Automated versioning, publishing to npm, and building distribution artifacts

```mermaid
graph TB
    PR["Pull Request\nor Push to main"]

    PR --> CI_WF["ci.yml\nWorkflow"]
    PR --> SEC_WF["security.yml\nWorkflow"]
    PR --> SEM_WF["semantic-pr-title.yml\nWorkflow"]

    CI_WF --> LINKS["lychee-action\nCheck links in docs"]
    CI_WF --> LINT["npm run lint\nESLint"]
    CI_WF --> BUILD["npm run build\nTypeScript compile"]
    CI_WF --> TEST["npm test\nUnit tests"]
    CI_WF --> COV["npm run test:coverage\nCoverage report"]

    SEC_WF --> CODEQL["CodeQL Analysis\nStatic security scan"]
    SEC_WF --> AUDIT["npm audit\nDependency vulnerabilities"]
    SEC_WF --> BETTER["better-npm-audit\nEnhanced vulnerability check"]

    SEM_WF --> TITLE_CHECK["amannn/action-semantic-pull-request\nValidate PR title format"]

    MERGE["Merge to main"]

    MERGE --> REL_WF["release-please.yml\nWorkflow"]

    REL_WF --> RP_PR["Release Please\nCreate/update PR"]

    RP_PR --> RP_MERGE["Merge Release PR"]

    RP_MERGE --> PUBLISH["npm-publish Job"]
    RP_MERGE --> MCPB["build-extension Job"]

    PUBLISH --> NPM["npm publish\nTrusted Publishing (OIDC)"]
    MCPB --> GH_REL["Upload .mcpb to\nGitHub Release"]
```

## Conventional Commits

All commits must follow the [Conventional Commits](https://www.conventionalcommits.org/) specification. The commit type determines version bump behavior.

### Version Bump Rules

| Commit Type | Version Bump | Example |
|---|---|---|
| `feat:` | Minor (0.x.0) | `feat: add cursor setup command` |
| `fix:` | Patch (0.0.x) | `fix: prevent stdout corruption in stdio mode` |
| `feat!:` or `BREAKING CHANGE:` | Minor while on 0.x, major from 1.0 | `feat!: remove search_by_tag tool` |
| `chore:`, `docs:`, `test:`, `ci:` | None | `chore: update dependencies` |

**Accepted types**: `fix`, `feat`, `chore`, `docs`, `refactor`, `test`, `ci`, `build`, `perf`, `revert`

### Enforcement Mechanisms

The repository enforces conventional commits at two levels:

1. **Local enforcement**: `.husky/commit-msg` runs `commitlint` on every commit using configuration from `.commitlintrc.cjs`. This provides immediate feedback during development.

2. **CI enforcement**: `semantic-pr-title.yml` validates PR titles on `opened`, `edited`, `synchronize`, and `reopened` events. Since the repository uses squash-merge, the PR title becomes the merge commit message.

:::tip[PR titles matter]
Because PRs are squash-merged, the PR title becomes the commit message on main. Format PR titles as conventional commits (e.g., `feat: add warp terminal integration`) — this is what release-please reads to determine version bumps.
:::

## CI Workflow (`ci.yml`)

Runs on every pull request, merge group and push to `main`. See [Testing](/docs/development/testing/#cicd-integration) for the service integration and Windows hook jobs.

### Job: Link Checker

Validates all URLs in documentation files to prevent broken links.

| Configuration | Value |
|---|---|
| Runner | `ubuntu-latest` |
| Action | `lycheeverse/lychee-action (pinned to v2.9.0)` |
| Target Files | README.md, INSTALLATION.md, CHANGELOG.md |
| Accepted Status Codes | 200, 204, 301, 302, 403, 429 |
| Exclusions | localhost, 127.0.0.1, x.com/i/communities, GitHub compare and latest download URLs, img.shields.io |

### Job: Test

Comprehensive quality checks:

| Step | Command | Fail Behavior |
|---|---|---|
| Format | `npm run format:check` | Fails build |
| Lint | `npm run lint` | Fails build |
| Build | `npm run build` | Fails build |
| Check generated files | `git status --porcelain --untracked-files=all` | Fails on changes |
| Desktop bundle | `npm run build:extension` and `npm run test:extension` | Fails build |
| Test | `npm test` | Fails build |
| Coverage | `npm run test:coverage` | Continue on error |
| Installer | `npm run test:e2e` | Fails build |

The coverage step uses `continue-on-error: true` to prevent flaky coverage thresholds from blocking merges.

## Security Workflow (`security.yml`)

Runs weekly, on PRs, on pushes to main, and on manual dispatch.

### Job: CodeQL Analysis

Static analysis security testing using GitHub's CodeQL engine for TypeScript. Results are uploaded to the GitHub Security tab under Code Scanning alerts.

### Job: Dependency Audit

Scans npm dependencies using two tools:

| Tool | Command | Audit Level | Fail Behavior |
|---|---|---|---|
| npm audit | `npm audit --audit-level=high` | High severity only | Continue on error for PRs |
| better-npm-audit | `npx better-npm-audit audit --level high` | High severity only | Continue on error for PRs |

**Conditional error handling**: On pull requests, errors are reported but don't fail the build. On pushes to main, errors fail the build. This allows developers to see security issues in PRs without blocking development while enforcing fixes on the main branch.

## Release Please Workflow (`release-please.yml`)

### Release Flow

```mermaid
sequenceDiagram
    participant Dev as Developer
    participant PR as Pull Request
    participant Main as main Branch
    participant RP as Release Please
    participant NPM as npm Registry
    participant GH as GitHub Releases

    Dev->>PR: Commit with conventional format\n(feat:, fix:, etc.)
    PR->>Main: Merge to main
    Main->>RP: Trigger release-please.yml

    RP->>RP: Analyze commits since last release
    RP->>RP: Calculate version bump\n(major/minor/patch)
    RP->>Main: Create/update Release PR\n(version, CHANGELOG.md)

    Note over Main,RP: Release PR stays open until\nmaintainer is ready to release

    Dev->>RP: Merge Release PR
    RP->>RP: Detect release_created=true

    par Parallel Publishing
        RP->>NPM: Job: npm-publish\nnpm ci, build, test, publish
        RP->>GH: Job: build-extension\nBuild and verify bundle and checksum
    end

    NPM-->>RP: Package published with provenance
    GH-->>RP: .mcpb file uploaded to release
```

### Release Jobs

| Job | Trigger | Purpose | Outputs |
|---|---|---|---|
| `release-please` | Every push to `main` | Analyze commits, manage Release PR | `release_created`, `tag_name` |
| `npm-publish` | `release_created == true` | Publish to npm registry | Package on npm |
| `build-extension` | `release_created == true` | Build and upload `.mcpb` file | Bundle and checksum on GitHub Release |
| `docs-dispatch` | After npm and extension jobs succeed on a release | Notify automem-website | Documentation update request |

### Version Synchronization

Release Please synchronizes the package version and the [extra files in its configuration](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/release-please-config.json).

| File | Version fields |
|---|---|
| `package.json` | npm version |
| `server.json` | Server and package versions |
| `manifest.json` | Claude Desktop extension version |
| `plugins/automem/` | Claude, Cursor, Codex and Grok plugin manifest versions |
| `plugins/automem-remote/` | Claude, Cursor and Grok plugin manifest versions |
| `.claude-plugin/marketplace.json` | Versions of both marketplace entries |
| Templates, rules and skills | Version markers managed by the generic updater |

Let Release Please bump these versions. Run `npm run build` locally and check for regenerated plugin or template files before sending a change for review.

### Version Bump Decision Logic

Release Please analyzes all commits since the last release tag and determines the version bump based on the highest-priority change:

1. **Breaking change** — A `!` after the type or `BREAKING CHANGE:` in the footer triggers a minor bump on 0.x because `bump-minor-pre-major` is enabled. From 1.0 it triggers a major bump.
2. **Minor bump** (0.x.0): Any `feat:` commit without breaking change marker
3. **Patch bump** (0.0.x): Any `fix:` commit
4. **No release**: Only `chore:`, `docs:`, `test:`, `ci:` commits

### npm Publishing with Trusted Publishing

The `npm-publish` job uses OIDC-based authentication (Trusted Publishing), eliminating the need for stored `NPM_TOKEN` secrets.

**Publishing command:**

```bash
npm publish --access public --provenance
```

- `--access public`: Required for scoped packages (`@verygoodplugins/mcp-automem`)
- `--provenance`: Includes build provenance (commit SHA, workflow, attestations) in package metadata

The OIDC token proves the publish request originates from the authorized GitHub Actions workflow, without requiring long-lived credentials.

### Extension Building

The `build-extension` job calls [`desktop-extension.yml`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/.github/workflows/desktop-extension.yml). It checks that the tag matches the package version and commit and that the GitHub release exists. It builds and tests the extension, verifies the SHA-256 checksum, uploads both files and verifies the downloads.

To reproduce the build and tests locally, run `npm ci`, `npm run build:extension` and `npm run test:extension`. The output is `artifacts/mcp-automem.mcpb` and `artifacts/mcp-automem.mcpb.sha256`.

## Quality Gates Summary

| Gate | Required For | Enforced By |
|---|---|---|
| Conventional commits | All merges | commitlint (local), release-please (GitHub) |
| Link validity | PR merge | CI workflow |
| ESLint passing | PR merge | CI workflow |
| Build success | PR merge | CI workflow |
| Tests passing | PR merge | CI workflow |
| No high-severity vulnerabilities | Main branch | Security workflow (warnings on PRs) |
| CodeQL analysis | Main branch | Security workflow |

Coverage reporting is informational only and does not block merges.

## Workflow Permissions

Each workflow uses the principle of least privilege:

| Workflow | Permissions |
|---|---|
| CI | Default (read-only) |
| Security | `contents: read`, `security-events: write` |
| Release Please | `contents: write`, `pull-requests: write` |
| npm-publish | `contents: read`, `id-token: write` |
| build-extension | `contents: write` |

Trusted Publishing removes the need for `NPM_TOKEN`. Release Please uses `RELEASE_PLEASE_TOKEN` to trigger checks on its PR and falls back to the built-in GitHub token. In that case the checks may require approval.

## Dependabot Configuration

Dependabot checks npm dependencies weekly in five groups. GitHub Actions updates have separate groups for major and non-major updates.

**production-dependencies**: All production dependencies

**dev-dependencies**: All development dependencies (minor and patch updates)

**dev-vitest-majors** — Major updates for `vitest` and `@vitest/*`

**dev-toolchain-majors** — Major updates for `@eslint/*`, `@types/*`, `eslint`, `typescript` and `typescript-eslint`

**dev-other-majors**: Major-version updates for all other dependencies

This grouping prevents excessive PRs by batching related updates and isolating major-version bumps from routine minor/patch updates. All dependency updates use the `chore(deps)` conventional commit prefix, which does not trigger version bumps.

## Distribution Channels

| Channel | URL Pattern | Format | Target Users |
|---|---|---|---|
| npm Registry | `@verygoodplugins/mcp-automem` | `.tgz` package | CLI users, programmatic integrations |
| GitHub Releases | `github.com/verygoodplugins/mcp-automem/releases` | `.mcpb` file | Claude Desktop one-click install |

The [plugin marketplaces](/docs/development/structure/#plugins-directory-plugins) use the repository’s host-specific catalogs. Updates depend on the host’s marketplace settings.

**npm install:**

```bash
npx @verygoodplugins/mcp-automem install
# or
npm install -g @verygoodplugins/mcp-automem
```

**Claude Desktop extension install:**

1. Download `.mcpb` file from GitHub Release
2. Double-click to install (macOS/Windows)
3. Confirm installation in Claude Desktop and supply the API URL and key.

## Typical Release Timeline

- **Day 1**: First `feat:` commit to `main` → release-please creates Release PR with version bump
- **Days 2-7**: Additional commits → release-please updates Release PR (version may change if higher-priority commits added)
- **Day 8**: Maintainer merges Release PR → Parallel jobs publish to npm and GitHub Releases within ~5 minutes

Releases can be created as frequently as needed by merging the Release PR.

## Troubleshooting

| Issue | Symptom | Resolution |
|---|---|---|
| **Commit rejected locally** | `commitlint` fails on commit | Fix commit message format: `type: description` |
| **PR blocked in CI** | semantic-pr-title fails | Edit PR title to use conventional format |
| **Release PR not created** | No PR after pushing to `main` | Check the commit types and the Release Please workflow logs |
| **npm publish fails** | Authentication error | Verify Trusted Publishing configured in npm package settings |
| **Extension build fails** | `.mcpb` file not created | Check `manifest.json` and `server.json` exist and are valid JSON |
| **Version out of sync** | Different versions across files | Check `release-please-config.json` and the generated files after `npm run build` |

### Manual Intervention

If automation fails, manual publishing is possible:

```bash
npm run build
npm test
npm publish --access public
```

However, this bypasses provenance attestation and version synchronization. Prefer fixing automation issues over manual releases.
