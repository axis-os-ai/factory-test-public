# factory-test-public

Smoke-test target for hosted-mode Factory pipelines. Public, intentionally
small, intentionally containing nothing important — pipelines run against
this repo to prove the deploy chain end-to-end without committing changes
to a real working repo.

## What's here

- `.factory/factory.yaml` — Factory pipeline config
- `.factory/pipelines/v0/` — the v0 (local-mode) pipeline definitions
- `.factory/pipelines/v1-hosted/` — hosted-mode design specs

## What this repo is not

- Not a place to land production work. Real pipelines should target real
  product repos (e.g. an axis service repo), not this one.
- Not a Factory mirror. The .factory/ contents may drift from the actual
  Factory repo over time as smoke-test scaffolding evolves.
