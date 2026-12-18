.DEFAULT_GOAL := help
.PHONY: help up down reset logs services check

help: ## List the commands
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  make %-9s %s\n", $$1, $$2}'

up: ## Build and start everything with demo data
	docker compose up --build --detach
	@echo "Dashboard: http://localhost:8080   Mailpit: http://localhost:8025"

down: ## Stop everything, keeping the data
	docker compose down

reset: ## Stop everything and delete the data (demo data returns on the next `make up`)
	docker compose down --volumes

logs: ## Follow the API and worker logs
	docker compose logs --follow api worker

services: ## Start only Postgres and Mailpit, for running the apps with npm
	docker compose up --detach --wait db mailpit

check: ## Run what CI runs
	npm run lint && npm run format:check && npm run typecheck && npm test && npm run build
