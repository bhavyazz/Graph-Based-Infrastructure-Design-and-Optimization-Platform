#!/usr/bin/env bash
# One-shot environment setup for the GNN+RL infrastructure optimization platform.
# Run once after cloning: bash scripts/setup.sh
set -euo pipefail

PYTHON=${PYTHON:-python3}
VENV=".venv"

echo "[setup] Checking Python..."
$PYTHON --version

echo "[setup] Creating virtual environment at $VENV..."
$PYTHON -m venv "$VENV"
source "$VENV/bin/activate"

echo "[setup] Upgrading pip..."
pip install --quiet --upgrade pip

echo "[setup] Installing project (editable)..."
pip install --quiet -e ".[dev]"

echo "[setup] Installing pre-commit hooks..."
pre-commit install || echo "[warn] pre-commit install failed — skipping"

echo "[setup] Copying example env..."
if [ ! -f .env ]; then
    cat > .env <<'EOF'
DATABASE_URL=postgresql+asyncpg://infra:infrapass@localhost:5432/infradb
REDIS_URL=redis://localhost:6379/0
OTLP_ENDPOINT=http://localhost:4317
ANTHROPIC_API_KEY=
DEPLOYER_URL=http://localhost:8020
EOF
    echo "[setup] Created .env — fill in ANTHROPIC_API_KEY if you want LLM explanations"
else
    echo "[setup] .env already exists — skipping"
fi

echo "[setup] Initialising storage databases..."
$PYTHON -c "from storage.init_db import init_all; import asyncio; asyncio.run(init_all())" 2>/dev/null || \
    echo "[warn] Storage init skipped (DB not running — run 'make dev-up' first)"

echo "[setup] Installing frontend dependencies..."
if command -v npm &>/dev/null; then
    (cd frontend && npm install --silent)
else
    echo "[warn] npm not found — install Node.js then run: cd frontend && npm install"
fi

echo ""
echo "[setup] Done. Quick start:"
echo "  make dev-up     # start all containers"
echo "  make demo       # run end-to-end demo"
echo "  make dev-down   # stop containers"
