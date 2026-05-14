.DEFAULT_GOAL := help
SHELL := /bin/bash

COMPOSE := docker compose
PYTHON := python3
SEED := 42

.PHONY: help setup demo dev-up dev-down train eval clean

help:
	@echo "infra-ai — Graph-Based Infrastructure Design and Optimization Platform"
	@echo ""
	@echo "Targets:"
	@echo "  make setup      Install Python deps, init DB, pull Docker images"
	@echo "  make demo       End-to-end demo: submit example.yaml, watch evolution, Pareto front"
	@echo "  make dev-up     Start all infra services in Docker"
	@echo "  make dev-down   Stop all infra services"
	@echo "  make train      Run RL training (simulator-only phase 5)"
	@echo "  make train-real Run RL training with real backend (phase 6)"
	@echo "  make eval       Run NSGA-II baseline comparison"
	@echo "  make test       Run pytest suite"
	@echo "  make lint       Run ruff + mypy"
	@echo "  make clean      Remove generated artifacts"

setup:
	@echo "==> Installing Python dependencies..."
	pip install -e ".[dev]" --quiet
	@echo "==> Setting up pre-commit hooks..."
	pre-commit install
	@echo "==> Pulling Docker images..."
	$(COMPOSE) pull --quiet
	@echo "==> Starting infra (postgres, redis, prometheus, jaeger)..."
	$(COMPOSE) up -d postgres redis prometheus jaeger
	@echo "==> Waiting for Postgres..."
	sleep 5
	@echo "==> Initializing database schema..."
	$(PYTHON) -c "from storage.init_db import init_all; init_all()"
	@echo "==> Setup complete."

dev-up:
	$(COMPOSE) up -d

dev-down:
	$(COMPOSE) down

demo:
	@echo "==> Starting required services..."
	$(COMPOSE) up -d postgres redis prometheus jaeger nginx backend-1 backend-2
	$(COMPOSE) up -d user-service product-service order-service payment-service notification-service
	@echo "==> Waiting for health checks..."
	sleep 8
	@echo "==> Running end-to-end demo..."
	$(PYTHON) scripts/demo.py --config configs/example.yaml --seed $(SEED)

train:
	@echo "==> Phase 5: RL training with NetworkX simulator..."
	$(COMPOSE) up -d postgres redis
	$(PYTHON) scripts/train.py --mode simulator --config configs/example.yaml --seed $(SEED)

train-real:
	@echo "==> Phase 6: RL training with real backend..."
	$(COMPOSE) up -d
	$(PYTHON) scripts/train.py --mode real --config configs/example.yaml --seed $(SEED)

eval:
	@echo "==> Running NSGA-II baseline..."
	$(PYTHON) evals/nsga2.py --config configs/example.yaml --seed $(SEED)
	@echo "==> Running RL vs NSGA-II comparison..."
	$(PYTHON) evals/comparison.py

test:
	pytest tests/ -v --cov=backend --cov=storage --cov=deployer --cov-report=term-missing

lint:
	ruff check backend/ storage/ deployer/ evals/ scripts/
	mypy backend/ storage/ deployer/ --ignore-missing-imports

clean:
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
	find . -type f -name "*.pyc" -delete 2>/dev/null || true
	rm -rf .pytest_cache .mypy_cache .ruff_cache
	rm -f storage/evolution_ledger.db
	rm -rf backend/trained_models/*.pt backend/trained_models/*.zip
	@echo "Clean done."
