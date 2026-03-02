---
created: 2026-03-02T06:07:20.445Z
title: Create distributable deployment script without LDAP
area: tooling
files:
  - docker-compose.yml
  - backend/Dockerfile
  - frontend/Dockerfile
---

## Problem

The current `docker-compose.yml` includes an LDAP service (`osixia/openldap`) and hardcodes port 80 for the frontend. For production/distribution, users need:

1. A deployment bundle/script that does NOT include the LDAP test server — LDAP should be an optional external service configured via `config.yaml`, not bundled
2. The ability to choose which port to publish on at deployment time (not hardcoded to 80)

The current compose file is oriented toward development with the bundled LDAP container and fixed ports.

## Solution

Create a production-ready deployment artifact (e.g., `deploy/docker-compose.prod.yml` or a deploy script) that:

- Excludes the LDAP service container (LDAP config still available via `config.yaml` pointing to an external server)
- Parameterizes the published port (e.g., via `.env` variable like `PUBLISH_PORT=8080`)
- Includes clear setup instructions (secrets, config.yaml, .env)
- Optionally: a `deploy.sh` script that guides first-time setup (copy example files, generate secrets directory, prompt for port)
