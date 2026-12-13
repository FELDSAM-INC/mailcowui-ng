# Security checks

The development mock HTTP server defaults to loopback and limits both API and control request
bodies to four MiB, including chunked uploads. Oversized requests receive HTTP 413 and close the
connection. It is not part of the production image. Its streaming-limit tests run with
`node --import tsx --test tests/mocks/*.test.ts` after `npm ci`. Scenario-switch redirects
accept the local preview/dev origins or the operator's explicit `APP_URL` origin. Configure
`APP_URL` on the mock server when using a custom UI origin. Request routing does not trust Host.

The HTML declares `no-referrer` before all resource hints and scripts, protecting reset/SSO
query credentials even without the supported outer mailcow proxy's referrer policy. Browser
regression checks cover initial asset preloads and bootstrap API requests on a reset link.

Quarantine notification links (`/qhandler/<action>/<secret>`) are the app's only page that
changes mailcow data without sign-in; the link's holder is the authorised party, as in the classic
interface. The entry module takes the secret out of the address before the router, the bootstrap
or any request runs, holds it in memory for one page visit and sends it only in the JSON body of
the API's preview and confirmation operations. Opening a link only previews: the message is
released or deleted when the visitor presses Confirm. Unit and browser tests check that a link's
load sends no confirmation, that the secret is absent from the address, the history state, the
document, every request URL and every `Referer`, and that a reload asks the server nothing.

These checks complement Codex Security and manual review. They do not certify that the application
is secure. Scanner configuration and tool versions are reviewed code.

## Required local scans before a release

The maintainer requires fresh subscription-based Codex Security repository scans
of **both API and UI** before releasing changed code, including previews. Follow
[the release rule in AGENTS.md](../AGENTS.md): scan the exact component commits,
review findings and coverage, fix confirmed issues, and retain evidence privately.
Codex loads the root rule automatically; Claude Code imports it through
`CLAUDE.md`. Failed, incomplete, dry-run, or stale scans do not satisfy this rule.
CI runs no Codex Security scan; this local scan is the only one.

## Routine checks

The normal CI workflow calls `security.yml` on pull requests, main pushes and release tags.
It must pass before images or installer releases are published. A separate weekly run catches
new advisories even when application code has not changed.

Optional smoke tests run only on trusted `main` or release-tag refs: manual and scheduled runs,
or pushes with `SMOKE_ENABLED=true`. Pull requests and manual runs on other branches are excluded.
Both repositories are public, so the companion checkout needs no dedicated repository secret.
Neither checkout persists Git credentials. The CI condition regression tests cover PR events,
untrusted manual refs, and trusted runs.

| Check | Coverage | Gate |
| --- | --- | --- |
| Gitleaks CLI | All fetched Git history, default detectors and mailcow API keys | Any unreviewed finding or scanner failure |
| Semgrep CE | Selected PHP/Laravel, JS/TS and Python rules; see `security/tools.json` for this repository's targets | Any selected rule finding, invalid rule or scanner failure |
| Dependency audit | Composer lockfile including development packages in the API; existing npm audit policy in the UI | Composer advisories; npm production moderate+ and development critical |
| Trivy | Production Dockerfiles and container OS/application packages | High/critical configuration issues and **fixable** high/critical image vulnerabilities |
| Installer integration | Rendered Compose, secrets handling, rollback, route ownership and privilege restrictions | Any test failure |
| CodeQL | UI JavaScript/TypeScript, installer Python and GitHub Actions | Findings appear in GitHub code scanning; configure rulesets to require this check |

CodeQL does not support PHP. Semgrep CE has limited interprocedural coverage; source scanning is
not a substitute for the API's authorization matrices and targeted lifecycle tests.
Trivy does not scan our Compose or Ansible syntax: the installer integration tests cover deployment
behavior, rather than reporting an empty Trivy scan as successful coverage.

The Python runner downloads Gitleaks and Trivy binaries only after SHA-256 verification.
Semgrep and ZAP images are pinned by digest. Selected upstream Semgrep rules are pinned by commit
and individual checksums and run with metrics disabled and no network access. Rules remain under
[their upstream license](https://semgrep.dev/legal/rules-license); this project references and downloads them,
without copying them into its application source license.

## Local commands

Requirements: Linux x86_64, Python 3.9+, Git, Docker, and Internet access to download scanners and
vulnerability databases. Container image scans can inspect AMD64 or ARM64 images without executing them.

Run from the repository root, after committing changes so the history scan includes them:

```sh
python3 scripts/security/check.py secrets
python3 scripts/security/check.py source
python3 scripts/security/check.py config
```

In either application repository, scan a local or published image:

```sh
python3 scripts/security/check.py image --image IMAGE --platform linux/amd64
python3 scripts/security/check.py image --image IMAGE --platform linux/arm64
```

Reports go in ignored `security-reports/`. Gitleaks values are redacted. Image reports retain **all
severities and unfixed vulnerabilities**, even though the release gate blocks fixable high/critical
findings. CycloneDX SBOMs accompany image reports. Review unfixed findings before release.
The CI artifact retention is 7 days (14 days for release image evidence).

Before moving `latest` or version tags, the publishing job scans both architectures of the candidate
image **by digest**. It then promotes that same manifest, retaining build provenance and SBOM attestations.
The combined candidate stays in a runner-local registry until both platform scans pass.
Weekly scans recheck the current `latest` image. Recheck pinned older previews before recommending
them for continued use.

## Authenticated runtime testing

In an API checkout with the UI checkout next to it:

```sh
python3 scripts/security/runtime.py --ui-dir ../mailcowui-ng
```

From a UI checkout, run `python3 ../mailcow-rest-v2/scripts/security/runtime.py --ui-dir .`.
The `Runtime security` Actions workflow provides the same test weekly and on manual dispatch, without
production credentials. It tests this repository's checkout against the companion repository's main
branch. Source revisions are recorded by GitHub; release review should repeat against the exact pair.

The runner creates a temporary API snapshot, a unique Compose project, random credentials and sample
data. After building and seeding, the scanner and target use an **internal Docker network without
external egress**. It cannot accept a production URL. A `finally` block removes its containers,
volumes, worktree and network; existing development stacks are not reused.

Runtime coverage includes real HTTP sessions for administrator, domain administrator and mailbox user;
foreign mailbox reads/writes, foreign domain/list isolation, read-only and revoked API keys; passive
checks of frontend HTML/assets; and authenticated ZAP active scans of selected OpenAPI GET endpoints.
Authentication is checked before and after each role's scan. High-risk ZAP alerts, failed assertions,
missing endpoints and scanner errors fail the run. Medium/low alerts remain visible for review.

Active scans have five-minute role budgets and one-minute rule budgets. They do not exhaustively test
all endpoints or mutating operations, and the passive spider does not replace browser-based SPA tests.
Existing PHPUnit tests cover mutation authorization, CSRF, reset-token replay, MFA/passkeys, SSO,
impersonation and log redaction. Reports omit cookies, keys, payload evidence and HTTP bodies.

## Exceptions and credentials

`.gitleaksignore` contains exact reviewed historical fingerprints for synthetic test keys, public
certificates, schema placeholders and source hashes. Entire test directories are **not** excluded.
A different secret in the same file still fails. Never silence a real secret: revoke it and review
its exposure before considering history cleanup.

Trivy exceptions, if necessary, belong in `security/trivy-ignore.yaml`, with exact identifiers,
affected paths/packages, a reason and an expiration. No global severity suppression or ignored
scanner error is permitted. Review and fix findings rather than repeatedly refreshing a baseline.
The current npm policy retains high-severity development advisories as visible warnings; optional
Lighthouse tooling has unresolved upstream advisories and must not process untrusted external sites.

## Codex costs and GitHub administration

CI runs no Codex Security scan and makes no model API call: the paid pull-request scan was removed.
The checks above use local tools and have no model API charge; CI compute/storage still consume
resources. Full Codex scans run only locally through ChatGPT sign-in, before a release.

A repository administrator should verify these settings in each public repository:

1. Enable secret scanning, push protection and private vulnerability reporting under Security settings.
2. Require the CI security and CodeQL checks in the main-branch ruleset, restrict bypasses and require review.
3. Protect release tags; keep Actions token permissions read-only by default and use pinned actions.
4. Review Dependabot updates for application dependencies, base images and Actions. Scanner binary/rule
   pins in `security/tools.json` need deliberate checksum-reviewed updates.

Workflow files cannot enable these repository settings. They require authenticated GitHub administrator
access. The release gate requires completed local subscription scans of the exact API and UI
revisions, review of findings and coverage, passing tests and verified images. See `AGENTS.md`.

## Build cache and image promotion

Production images are built and checked on native `ubuntu-24.04` (AMD64) and
`ubuntu-24.04-arm` (ARM64) runners. Each platform has its own BuildKit GHA cache,
exported with `mode=max` so intermediate dependency and compilation layers survive.
The scopes are stable across commits; BuildKit hashes each layer's actual inputs
rather than discarding the whole cache whenever the Dockerfile or a lockfile changes.

- `ui-assets-linux-amd64`: Node dependencies and the frontend build.
- `ui-production-linux-amd64` and `ui-production-linux-arm64`: nginx runtime images.

The `build-output` Docker target exports one `dist` artifact for browser tests and both
platforms. The `prebuilt` target consumes that artifact, so image publication does not
run npm or rebuild the frontend. Source maps remain in the test/error-reporting artifact
and are removed from each shipping image. The default `production` target still supports
a standalone build from source. Tests, workflows, and documentation do not invalidate
frontend dependency/build layers because the Dockerfile copies explicit build inputs.

Native jobs test images locally with read-only permissions. Trusted builds retain the exact
OCI archives, including provenance and SBOM attestations, as short-lived Actions artifacts.
Once the application and security checks pass, the publisher assembles those archives in
a registry bound to the runner's loopback interface. It scans both architectures by digest,
then copies the same index and attestations to GHCR. Each platform builds once.
ARM64 uses the separately checksum-pinned Trivy binary; severity policy and
complete reports/SBOMs are unchanged.

Only `main` publishes. A release tag runs no test and builds nothing: the release workflow
takes the index that `main` published for the tagged commit, checks that both architectures
carry that commit's revision label, scans the index again and gives it the version tag with its
digest and attestations preserved. The released image is therefore the tested one, bit for bit.
A tag on a commit that is not on `main`, or that `main` has not published, fails. A version
tag that exists is never moved. The release job is the only writer besides the publisher.

The first run after changing cache scopes is cold. Later runs reuse unchanged layers.
npm/Composer cache mounts also help on a reused local builder; their mutable download
contents are not themselves exported by the GHA layer cache. To inspect actual cache hits,
use `docker build --progress=plain` and look for `CACHED` on the expensive steps.

## Session replacement and image-job permissions

Browser `/me` identities carry a non-authenticating `sessionId` registry reference. It changes
on each sign-in, including two sign-ins as the same account within one second, while cookie
renewal and lifted restrictions preserve it. The UI includes it in cache and pending-write
ownership, so another tab's replacement session clears earlier private state and cannot replay
an earlier session's write. API-key identities omit this browser-session reference.

The publisher alone receives `packages: write` on trusted main or release-tag events.
Image builds on all events use the same native matrix and per-platform caches.

SSO and password-reset callback responses send `Cache-Control: no-store` in both root and `/ng/`
layouts, including trailing-slash variants. The image smoke check verifies those headers with
credential-shaped query parameters as well as ensuring the routes do not log them.
