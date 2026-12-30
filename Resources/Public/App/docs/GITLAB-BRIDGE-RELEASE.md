# GitLab bridge release: existing public artifact-only distribution

Status: preparation/verification only, no publication. The existing private
GitHub-source publisher and its private-distribution guard are unchanged.

## Verified current compatibility contract

- Source/build: private GitLab project 8, soeren/kiosky. Do not copy its Git
  history or source checkout to the public distribution.
- Existing distribution: GitHub repository **soerenelvers/kiosky-distribution**,
  numeric ID **1316830190**, public, main. The observed legacy v3.64.9 tag
  and main both serve the same latest.json (annotated tag object
  36eac1cd2f16a92ae87290d7b68e46a02fc85f43; SHA-256
  50c545cfcd111ef17a695eb2632aa2acfa5ec18ec4fe20ce43d3cc6f6c989336).
  Do not change visibility. Never write to the private GitHub development repo
  as part of this bridge.
- All three real v3.64.9 packages have the same default manifest:
  https://api.github.com/repos/soerenelvers/kiosky-distribution/contents/latest.json?ref=main
  Their matching release-manifest ZIP URLs are the public Contents API
  /contents/dist/<canonical-zip>?ref=v3.64.9. The root TYPO3 Composer extension
  and existing docs are part of the actual public distribution; existing Pi
  tags/releases must remain untouched. Retain all immutable tags.
- Real old public checksum file also refers to two historical alias archives
  under release/3.64.9/ that are not in its public dist/ directory. The bridge
  publishes only the canonical three package ZIPs, root extension and five
  canonical checksums; private CI aliases have a separate checksum.

## Candidate build and read-only publication plan

Run the protected CI ref explicitly with KIOSKY_BRIDGE_ARTIFACT=1. This is
not the full bridge-verification-gate: it builds and runs all application
tests, creates the legacy URLs at packaging time, verifies actual player
packages and feeds, checks dependency/credential security, runs the real
CMS upgrade fixture, and verifies the exact staged plan and checksums. No
GitHub credentials, publication, deployment or GitHub Actions are used.
The ordinary KIOSKY_BRIDGE_VERIFY mode remains intentionally non-routable and
continues to require the complete native/PHP/other gates.

The private candidate artifact contains NOT-FOR-PUBLICATION.txt,
BRIDGE-PLAN.json and CI-SHA256SUMS.txt. The plan is digest-only. Its intended
tree is derived only from the validated TYPO3 ZIP and canonical package
archives plus release.json, latest.json, SHA256SUMS.txt and release-notes.md,
never from a Git source checkout. Every target path, mode and digest is
validated. The bridge-only staging build excludes .map files; the public
package verifier refuses source maps, inline maps, unintended source/config
paths, credential-pattern matches, wrong source SHA, wrong version or wrong
update URLs. Existing compiled runtime, PHP extension and installer assets
remain intact. The old public archive did contain debugging maps, including
an auth map with embedded source text; a narrow pattern scan found no actual
credential/private-key patterns in that file. Historical artifacts are
unchanged; any old-source exposure cleanup is a separate owner decision.

The optional inspectBridgeTarget() is read-only and requires a separately
scoped distribution-only GitHub client to reliably see drafts. It checks the
exact repository ID/name/public/main, absent new tag/release/draft, unchanged legacy rollback tag, latest
manifest byte hash, exact main head and complete safe tree. Existing docs
are preserved as blob IDs. It must be repeated immediately before a future
publication; a changed manifest/head or an ambiguous tag/draft is a stop.
This preparation deliberately supplies no publication command or credentials.

## Transport and license compatibility

- Authentic v3.64.9 WordPress updater requests raw GitHub Contents even
  without a token; the CMS fixture tests that old updater unchanged.
- The older Standalone and TYPO3 direct Contents clients without a token may
  receive the GitHub JSON/Base64 wrapper instead of raw manifest bytes. Their
  already configured valid, same-origin GitHub read token preserves their
  existing supported legacy update path. If tokenless discovery fails, one
  manual in-place ZIP/Composer upgrade using checksum-verified artifacts and
  a backup is necessary; do not reinstall or discard settings/data.
  Composer VCS tag upgrades are separately tested against the authentic old
  extension, and classic TYPO3 ZIP upgrades are covered by CMS fixtures.
- New clients request raw Contents with/without an origin-bound GitHub token,
  never reinterpret a GitHub access token as a Kiosky license, never send
  credentials to another origin, and refuse credentialed redirects.
- Native/registered Player updates remain served by the paired Kiosky
  installation, using per-platform manifests and package hashes. Existing
  pairing/configuration remains in place and the real Player tests verify
  corruption/downgrade/recovery and multi-instance updates.
- Central RSA module licenses, GitHub artifact read tokens and the optional
  separate update-service's ksk_ keys are distinct. The latter is stored
  hashed and grants product rights; its HMAC-signed temporary download
  URLs check revocation/expiry. No verified mapping from old GitHub tokens
  or module licenses exists. Do not forward or migrate those credentials.
  The bridge artifact deliberately keeps the legacy public feed; the actual
  GitLab-backed update service/issuer and entitlement migration must be
  established and verified separately before changing client defaults or
  existing routes. No claim that all old installations are remotely switched
  to GitLab until this contract succeeds.

## Release gate and later promotion

1. Verify exact protected source SHA in CI and download only the corresponding
   successful private GitLab artifact; reproduce plan and all hashes. Require
   full application/security/CMS verification on the actual bridge artifact.
   Previous independently passed Mac/Windows/PHP gates can only be cited with
   their exact SHA, full logs and an explicit reviewed diff proving no affected
   code/fixtures since then; do not label a mixed-SHA result as a single green
   full pipeline or waive any gate. If relevant code changed, rerun it.
2. Repeat authenticated read-only distribution preflight, including drafts,
   confirm immutable version available, and separately verify live Plesk and
   current license/Player/feed URLs, backups and tested rollback. Confirm
   approved artifact-only contents, distribution-only publish permission and
   no private source/credential disclosure. Do not use the former publisher
   against a public repo or private-source GitHub tag.
3. After explicit release approval, stage only these validated blob bytes and
   retained docs in the existing distribution repo. Verify the complete
   staged tree against the plan, immutable version/tag and prior main HEAD.
   A tag must precede switching main/latest.json. Use a fast-forward only;
   do not force or rewrite tags; if verification fails leave the previous
   main feed intact. Never mirror the private source repository or use paid
   GitHub Actions. A newer stable version or unexpected tag/draft blocks
   publication and requires a fresh review.
4. Verify emitted Contents manifest in raw mode (tokenless and an approved
   same-origin synthetic/read-only fixture if available), all canonical ZIP
   hashes and Composer version, then actual controlled client update and
   rollback on the already-backed-up instance before changing production.
   Future GitLab-backed feed migration requires its own compatible license
   entitlement contract and signed-download verification.

No deployment, tag, release, feed change, visibility or permission change is
performed by this preparation.
