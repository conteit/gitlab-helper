---
status: resolved
trigger: "build-release-params: investigate and fix build-release.sh parameter issues"
created: 2026-03-02T00:00:00Z
updated: 2026-03-02T00:00:00Z
---

## Current Focus

hypothesis: confirmed resolved - all three issues fixed and user-verified
test: human verification checkpoint passed
expecting: n/a
next_action: archive session

## Symptoms

expected: build-release.sh should default --tag to the computed git version (APP_VERSION), should not accept --port (deployment-time concern), and docker-compose.yml should use IMAGE_BACKEND/IMAGE_FRONTEND vars so the script can pass registry-prefixed image names directly without a separate docker tag step
actual: --tag had no default, --port was accepted (wrong layer of concern), docker-compose.yml did not use IMAGE_BACKEND/IMAGE_FRONTEND env vars requiring a separate docker tag step, README token placeholder glpat-your-gitlab-token-here triggered false positive in security scan
errors: none (behavioral/design issues, not runtime errors)
reproduction: run build-release.sh without --tag; inspect --port flag; inspect docker-compose.yml; run security check against README
started: identified during phase 9 polish review

## Eliminated

- hypothesis: issues were in the deployment scripts rather than build-release.sh
  evidence: root cause confirmed in build-release.sh parameter handling and docker-compose.yml variable usage
  timestamp: 2026-03-02

## Evidence

- timestamp: 2026-03-02
  checked: build-release.sh --tag parameter
  found: no default value set; required user to always supply --tag explicitly
  implication: script should derive default from APP_VERSION (computed git version)

- timestamp: 2026-03-02
  checked: build-release.sh --port parameter
  found: --port was accepted by build-release.sh but port is a deployment-time concern, not a build concern
  implication: --port should be removed; compose handles port via ${PORT:-80}

- timestamp: 2026-03-02
  checked: docker-compose.yml image references
  found: did not use IMAGE_BACKEND / IMAGE_FRONTEND env vars; required a separate docker tag step after build-release.sh ran
  implication: docker-compose.yml should use ${IMAGE_BACKEND:-default} / ${IMAGE_FRONTEND:-default} so build-release.sh can pass registry-prefixed names directly

- timestamp: 2026-03-02
  checked: README token placeholder
  found: glpat-your-gitlab-token-here triggered false positive in security scan
  implication: shorten to glpat-YOUR_TOKEN to avoid false positive

## Resolution

root_cause: build-release.sh lacked a default for --tag, incorrectly included --port (deployment concern), and docker-compose.yml did not use IMAGE_BACKEND/IMAGE_FRONTEND vars requiring an unnecessary extra docker tag step; README placeholder string triggered security scanner
fix: (1) default --tag to APP_VERSION in build-release.sh, (2) remove --port from build-release.sh, (3) update docker-compose.yml to use ${IMAGE_BACKEND:-default}/${IMAGE_FRONTEND:-default}, (4) shorten README token placeholder to glpat-YOUR_TOKEN
verification: user confirmed all four issues resolved end-to-end
files_changed:
  - build-release.sh
  - docker-compose.yml
  - README.md
