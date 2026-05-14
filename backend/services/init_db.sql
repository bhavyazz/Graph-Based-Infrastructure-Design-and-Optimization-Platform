-- Enable pgvector extension for architecture similarity search
CREATE EXTENSION IF NOT EXISTS vector;

-- ─── Users ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email       TEXT UNIQUE NOT NULL,
    username    TEXT UNIQUE NOT NULL,
    hashed_pwd  TEXT NOT NULL,
    is_active   BOOLEAN DEFAULT TRUE,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── Products ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS products (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        TEXT NOT NULL,
    description TEXT,
    price       NUMERIC(12,2) NOT NULL CHECK (price >= 0),
    category    TEXT NOT NULL DEFAULT 'general',
    stock       INT NOT NULL DEFAULT 0 CHECK (stock >= 0),
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);

-- ─── Orders ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS orders (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL,
    status      TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','paid','shipped','delivered','cancelled')),
    total       NUMERIC(12,2) NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id    UUID NOT NULL REFERENCES orders(id),
    product_id  UUID NOT NULL,
    quantity    INT NOT NULL CHECK (quantity > 0),
    unit_price  NUMERIC(12,2) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);

-- ─── Payments ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payments (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id    UUID NOT NULL,
    amount      NUMERIC(12,2) NOT NULL,
    status      TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','processing','completed','failed','refunded')),
    provider    TEXT NOT NULL DEFAULT 'stripe',
    provider_ref TEXT,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);

-- ─── Notifications ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL,
    channel     TEXT NOT NULL DEFAULT 'email'
                    CHECK (channel IN ('email','sms','push')),
    subject     TEXT,
    body        TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'queued'
                    CHECK (status IN ('queued','sent','failed')),
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notif_status ON notifications(status);

-- ─── Architecture cache (pgvector) ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS architecture_embeddings (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    design_id       TEXT NOT NULL,
    requirement_hash TEXT NOT NULL,
    embedding       VECTOR(256),
    graph_json      JSONB NOT NULL,
    metrics_json    JSONB,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_arch_emb_req ON architecture_embeddings(requirement_hash);

-- ─── Evolution ledger (mirror of SQLite ledger, for reporting) ────────────────
CREATE TABLE IF NOT EXISTS evolution_steps (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    design_id   TEXT NOT NULL,
    episode     INT NOT NULL,
    step        INT NOT NULL,
    action_taken TEXT NOT NULL,
    graph_hash  TEXT NOT NULL,
    metrics     JSONB,
    reward      FLOAT,
    seed        INT,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evo_design ON evolution_steps(design_id);

-- ─── Seed data ────────────────────────────────────────────────────────────────
INSERT INTO products (name, description, price, category, stock) VALUES
    ('Laptop Pro 15',   'High-performance laptop',      1299.99, 'electronics', 50),
    ('Wireless Headset','Noise-cancelling Bluetooth',    199.99, 'electronics', 200),
    ('Running Shoes X', 'Lightweight trail runners',      89.99, 'sports',      150),
    ('Coffee Maker V3', 'Programmable drip coffee maker', 59.99, 'home',        100),
    ('Python Cookbook', '3rd edition, 800 pages',         44.99, 'books',       300)
ON CONFLICT DO NOTHING;
