# SlotFlow — short commands for the things you run all the time.
# Every target is a thin wrapper over an npm script; `make help` lists them.

.DEFAULT_GOAL := help
.PHONY: help install setup run web worker migrate seed test test-watch lint typecheck api i18n check build

help: ## show this list
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

install: ## install dependencies
	npm install

setup: install ## first run: install and create .env.local
	@test -f .env.local || cp .env.example .env.local
	@echo "Set ENCRYPTION_KEY and DATABASE_URL in .env.local, then run: make migrate"

run: ## web on :3000 + worker (same as npm run dev:all)
	npm run dev:all

web: ## web app only
	npm run dev

worker: ## worker only
	npm run worker

migrate: ## apply forward-only SQL migrations from db/migrations/
	npm run db:migrate

seed: ## create a sample bot and print its admin link
	npm run db:seed

test: ## vitest (needs Postgres database slotflow_test)
	npm test

test-watch: ## vitest in watch mode
	npm run test:watch

lint: ## eslint
	npm run lint

typecheck: ## next typegen + tsc --noEmit
	npm run typecheck

api: ## regenerate src/lib/api-types.ts from docs/specs/openapi.yaml
	npm run api:types

i18n: ## en/kk/ru dictionaries must have identical keys
	npm run i18n:check

check: typecheck lint i18n test ## everything CI checks before a PR (contract drift included)
	npm run api:check
	npm run docs:data-model
	@git diff --quiet docs/specs/DATA_MODEL.md || (echo "DATA_MODEL.md is stale: commit the regenerated file" && exit 1)

build: ## production build
	npm run build
