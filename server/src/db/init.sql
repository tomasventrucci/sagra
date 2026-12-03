-- ============================================================================
-- SCRIPT DI INIZIALIZZAZIONE DATABASE GESTIONALE SAGRE (PostgreSQL 15+)
-- Include: Schema completo, Indici, Viste Reportistica e Dati di Test (Seed)
-- ============================================================================

BEGIN;

-- Pulizia preventiva (utile in fase di sviluppo/test)
DROP VIEW IF EXISTS v_order_financial_summary CASCADE;
DROP TABLE IF EXISTS print_jobs CASCADE;
DROP TABLE IF EXISTS order_items CASCADE;
DROP TABLE IF EXISTS orders CASCADE;
DROP TABLE IF EXISTS products CASCADE;
DROP TABLE IF EXISTS categories CASCADE;
DROP TABLE IF EXISTS departments CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS events CASCADE;

-- ============================================================================
-- 1. CREAZIONE TABELLE
-- ============================================================================

-- 1.1 Sessioni / Serate della Sagra
CREATE TABLE events (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    opened_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMP WITH TIME ZONE
);

-- Garantisce che ci sia al massimo UN solo evento attivo contemporaneamente
CREATE UNIQUE INDEX idx_single_active_event ON events (is_active) WHERE (is_active = TRUE);

-- 1.2 Utenti / Operatori
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    pin_code VARCHAR(4) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('ADMIN', 'OPERATOR', 'KITCHEN')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- 1.3 Reparti e Stampanti Termiche LAN (es. Custom Kube / Q3X / TL80)
CREATE TABLE departments (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    printer_ip VARCHAR(15) NOT NULL,
    printer_port INTEGER NOT NULL DEFAULT 9100,
    codepage_byte INTEGER NOT NULL DEFAULT 19, -- 19 = 0x13 (CP858 per € e accenti su Custom)
    enable_buzzer BOOLEAN NOT NULL DEFAULT TRUE, -- Cicalino acustico su stampanti Custom
    print_covers BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE per Bar/Sala (per preparare i bicchieri)
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 1.4 Categorie Menu
CREATE TABLE categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    color_hex VARCHAR(7) NOT NULL DEFAULT '#3B82F6',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_beverage BOOLEAN NOT NULL DEFAULT FALSE -- TRUE per applicare "OMAGGIO BERE"
);

-- 1.5 Prodotti e Giacenze
CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    name VARCHAR(100) NOT NULL,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    track_stock BOOLEAN NOT NULL DEFAULT FALSE,
    stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    quick_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 1.6 Testata Ordini
CREATE TABLE orders (
    id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    daily_number INTEGER NOT NULL,
    table_number VARCHAR(20) NOT NULL,
    customer_name VARCHAR(80) NOT NULL,
    covers INTEGER NOT NULL DEFAULT 1 CHECK (covers >= 1),
    
    -- Gestione Economica e Sconti
    gross_total NUMERIC(10, 2) NOT NULL CHECK (gross_total >= 0),
    discount_type VARCHAR(20) NOT NULL DEFAULT 'NONE' 
        CHECK (discount_type IN ('NONE', 'FREE_DRINKS', 'FREE_ALL', 'PERCENTAGE')),
    discount_percentage NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (discount_percentage >= 0 AND discount_percentage <= 100),
    discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    discount_reason VARCHAR(100),
    net_total NUMERIC(10, 2) NOT NULL CHECK (net_total >= 0),
    
    -- Stato e Pagamento
    payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH' CHECK (payment_method IN ('CASH', 'POS', 'UNPAID')),
    status VARCHAR(20) NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'COMPLETED', 'CANCELLED')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    
    CONSTRAINT uq_event_daily_number UNIQUE (event_id, daily_number)
);

-- 1.7 Righe Dettaglio Ordine
CREATE TABLE order_items (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    product_name VARCHAR(100) NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
    quantity INTEGER NOT NULL CHECK (quantity >= 1),
    is_beverage BOOLEAN NOT NULL DEFAULT FALSE,
    notes VARCHAR(150),
    kds_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (kds_status IN ('PENDING', 'DONE'))
);

-- 1.8 Coda e Log di Stampa (per Ristampe e Audit)
CREATE TABLE print_jobs (
    id SERIAL PRIMARY KEY,
    order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE, -- NULL se stampa report amministrativo
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    job_type VARCHAR(20) NOT NULL DEFAULT 'ORDER_TICKET' 
        CHECK (job_type IN ('ORDER_TICKET', 'CUSTOMER_RECEIPT', 'ADMIN_REPORT')),
    raw_payload BYTEA, -- Buffer binario ESC/POS pronto per l'invio TCP
    preview_text TEXT NOT NULL, -- Testo leggibile per debug o anteprima web
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PRINTED', 'FAILED')),
    error_message TEXT,
    is_reprint BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    printed_at TIMESTAMP WITH TIME ZONE
);

-- ============================================================================
-- 2. INDICI PER PRESTAZIONI (REPORT E STORICO OPERATORE)
-- ============================================================================

CREATE INDEX idx_orders_event_user ON orders(event_id, user_id);
CREATE INDEX idx_orders_created_at ON orders(created_at);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_order_items_order_id ON order_items(order_id);
CREATE INDEX idx_order_items_product_id ON order_items(product_id);
CREATE INDEX idx_print_jobs_status ON print_jobs(status) WHERE status IN ('PENDING', 'FAILED');

-- ============================================================================
-- 3. VISTE DI SUPPORTO PER STATISTICHE ADMIN
-- ============================================================================

CREATE OR REPLACE VIEW v_order_financial_summary AS
SELECT 
    o.id AS order_id,
    o.event_id,
    e.name AS event_name,
    o.user_id,
    u.name AS operator_name,
    o.daily_number,
    o.table_number,
    o.customer_name,
    o.covers,
    o.gross_total,
    o.discount_type,
    o.discount_percentage,
    o.discount_amount,
    o.discount_reason,
    o.net_total,
    o.payment_method,
    o.status,
    o.created_at
FROM orders o
JOIN events e ON o.event_id = e.id
JOIN users u ON o.user_id = u.id
WHERE o.status <> 'CANCELLED';

-- ============================================================================
-- 4. DATI INIZIALI DI ESEMPIO (SEED DATA)
-- ============================================================================

-- 4.1 Evento Attivo
INSERT INTO events (name, is_active) VALUES 
('Venerdì Sera - Apertura Sagra', TRUE);

-- 4.2 Utenti (Admin, Camerieri Palmare, Monitor Cucina)
INSERT INTO users (name, pin_code, role) VALUES 
('Capo Sagra (Admin)', '0000', 'ADMIN'),
('Cassa Centrale', '1111', 'OPERATOR'),
('Giulia (Palmare 1)', '1234', 'OPERATOR'),
('Marco (Palmare 2)', '2222', 'OPERATOR'),
('Luca (Palmare 3)', '3333', 'OPERATOR'),
('Monitor Cucina', '9999', 'KITCHEN');

-- 4.3 Reparti e Stampanti Custom LAN
INSERT INTO departments (name, printer_ip, printer_port, codepage_byte, enable_buzzer, print_covers) VALUES 
('Cucina', '192.168.1.201', 9100, 19, TRUE, FALSE),
('Griglia', '192.168.1.202', 9100, 19, TRUE, FALSE),
('Bar', '192.168.1.203', 9100, 19, TRUE, TRUE); -- Bar stampa sempre i COPERTI in grande

-- 4.4 Categorie Menu
INSERT INTO categories (name, color_hex, sort_order, is_beverage) VALUES 
('Primi Piatti', '#EF4444', 1, FALSE),   -- Rosso
('Secondi & Griglia', '#F97316', 2, FALSE), -- Arancione
('Contorni', '#22C55E', 3, FALSE),       -- Verde
('Bevande & Bar', '#3B82F6', 4, TRUE),   -- Blu (is_beverage = TRUE per Omaggio Bere)
('Dolci & Caffè', '#A855F7', 5, FALSE);  -- Viola

-- 4.5 Prodotti Menu (con Giacenze e Note Rapide JSONB)
INSERT INTO products (category_id, department_id, name, price, track_stock, stock_qty, quick_notes, sort_order) VALUES 
-- Primi (Cat 1 -> Reparto 1 Cucina)
(1, 1, 'Tagliatelle al Ragù', 8.50, TRUE, 120, '["Senza formaggio", "Porzione abbondante", "Da asporto"]', 1),
(1, 1, 'Gnocchi al Pomodoro', 7.50, TRUE, 80, '["Senza formaggio", "In bianco"]', 2),
(1, 1, 'Lasagne al Forno', 9.00, TRUE, 50, '["Ben calda", "Da asporto"]', 3),

-- Secondi (Cat 2 -> Reparto 2 Griglia)
(2, 2, 'Grigliata Mista', 13.00, TRUE, 90, '["Ben cotta", "Senza salsiccia", "Senza costine"]', 1),
(2, 2, 'Tagliata di Manzo', 15.00, TRUE, 40, '["Al sangue", "Media cottura", "Ben cotta", "Rucola e grana"]', 2),
(2, 2, 'Panino con Salamella', 6.00, FALSE, 0, '["Con cipolla", "Senza cipolla", "Con peperoni", "Ketchup/Maio"]', 3),

-- Contorni (Cat 3 -> Reparto 1 Cucina)
(3, 1, 'Patatine Fritte', 4.00, FALSE, 0, '["Senza sale", "Bustine maionese", "Bustine ketchup"]', 1),
(3, 1, 'Insalata Mista', 3.50, FALSE, 0, '["Condita", "Scondita"]', 2),

-- Bevande (Cat 4 -> Reparto 3 Bar - is_beverage = TRUE)
(4, 3, 'Acqua Naturale 1L', 1.50, FALSE, 0, '["Ambiente", "Fresca"]', 1),
