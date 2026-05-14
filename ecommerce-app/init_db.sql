-- ShopFlow E-Commerce Database Schema
CREATE TABLE IF NOT EXISTS users (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email       TEXT UNIQUE NOT NULL,
    username    TEXT UNIQUE NOT NULL,
    hashed_pwd  TEXT NOT NULL,
    is_active   BOOLEAN DEFAULT TRUE,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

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

CREATE TABLE IF NOT EXISTS notifications (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL,
    channel     TEXT NOT NULL DEFAULT 'email',
    subject     TEXT,
    body        TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'queued',
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Seed products
INSERT INTO products (name, description, price, category, stock) VALUES
    ('Laptop Pro 15',      'High-performance laptop with 16GB RAM',    1299.99, 'electronics', 50),
    ('Wireless Headset',   'Noise-cancelling Bluetooth headset',        199.99, 'electronics', 200),
    ('Running Shoes X',    'Lightweight trail runners',                  89.99, 'sports',      150),
    ('Coffee Maker V3',    'Programmable drip coffee maker',             59.99, 'home',        100),
    ('Python Cookbook',     '3rd edition, 800 pages',                     44.99, 'books',       300),
    ('Smart Speaker',      'Voice-controlled AI assistant',             129.99, 'electronics',  75),
    ('Yoga Mat Premium',   'Non-slip eco-friendly mat',                  34.99, 'sports',      220),
    ('Desk Lamp LED',      'Adjustable brightness desk lamp',            29.99, 'home',        180),
    ('USB-C Hub 7-in-1',   'Multi-port adapter',                         49.99, 'electronics', 320),
    ('Water Bottle 1L',    'Insulated stainless steel',                  24.99, 'sports',      500),
    ('Mechanical Keyboard','Cherry MX switches, RGB backlit',           149.99, 'electronics',  60),
    ('Design Patterns',    'GoF classic, 395 pages',                     39.99, 'books',       180)
ON CONFLICT DO NOTHING;
