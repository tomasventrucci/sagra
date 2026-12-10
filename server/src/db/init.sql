-- ============================================================================
-- SCRIPT DI INIZIALIZZAZIONE DATABASE GESTIONALE SAGRE (PostgreSQL 15+)
-- Include: schema completo, indici e viste. I dati di prova sono in insert-test.sql.
-- ============================================================================

BEGIN;

-- Pulizia preventiva (utile in fase di sviluppo/test)
DROP VIEW IF EXISTS v_order_financial_summary CASCADE;
DROP TABLE IF EXISTS print_jobs CASCADE;
DROP TABLE IF EXISTS app_schema_metadata CASCADE;
DROP TABLE IF EXISTS kitchen_deliveries CASCADE;
DROP TABLE IF EXISTS kitchen_user_products CASCADE;
DROP TABLE IF EXISTS order_drafts CASCADE;
DROP TABLE IF EXISTS order_items CASCADE;
DROP TABLE IF EXISTS orders CASCADE;
DROP TABLE IF EXISTS product_variations CASCADE;
DROP TABLE IF EXISTS products CASCADE;
DROP TABLE IF EXISTS user_order_modes CASCADE;
DROP TABLE IF EXISTS order_modes CASCADE;
DROP TABLE IF EXISTS user_category_permissions CASCADE;
DROP TABLE IF EXISTS user_category_settings CASCADE;
DROP TABLE IF EXISTS categories CASCADE;
DROP TABLE IF EXISTS departments CASCADE;
DROP TABLE IF EXISTS printers CASCADE;
DROP TABLE IF EXISTS print_profiles CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS events CASCADE;

-- ============================================================================
-- 1. CREAZIONE TABELLE
-- ============================================================================

-- 1.1 Sessioni / Serate della Sagra
CREATE TABLE app_schema_metadata (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    schema_sha256 CHAR(64) NOT NULL,
    initialized_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE events (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    satispay_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    satispay_qr BYTEA,
    satispay_qr_mime VARCHAR(10),
    opened_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT uq_events_name UNIQUE (name),
    CONSTRAINT ck_satispay_qr CHECK ((satispay_qr IS NULL AND satispay_qr_mime IS NULL AND NOT satispay_enabled) OR (satispay_qr IS NOT NULL AND satispay_qr_mime IN ('image/png','image/jpeg')))
);

-- Garantisce che ci sia al massimo UN solo evento attivo contemporaneamente
CREATE UNIQUE INDEX idx_single_active_event ON events (is_active) WHERE (is_active = TRUE);

-- 1.2 Profili di stampa configurabili per ogni edizione
CREATE TABLE print_profiles (
    id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name VARCHAR(50) NOT NULL,
    header_text TEXT NOT NULL DEFAULT '',
    footer_text TEXT NOT NULL DEFAULT '',
    header_size VARCHAR(20) NOT NULL DEFAULT 'normal' CHECK (header_size IN ('normal','doubleHeight','double')),
    order_info_size VARCHAR(20) NOT NULL DEFAULT 'double' CHECK (order_info_size IN ('normal','doubleHeight','double')),
    items_size VARCHAR(20) NOT NULL DEFAULT 'doubleHeight' CHECK (items_size IN ('normal','doubleHeight','double')),
    footer_size VARCHAR(20) NOT NULL DEFAULT 'normal' CHECK (footer_size IN ('normal','doubleHeight','double')),
    receipt_header_text TEXT NOT NULL DEFAULT '',
    receipt_footer_text TEXT NOT NULL DEFAULT '',
    receipt_header_size VARCHAR(20) NOT NULL DEFAULT 'normal' CHECK (receipt_header_size IN ('normal','doubleHeight','double')),
    receipt_order_info_size VARCHAR(20) NOT NULL DEFAULT 'double' CHECK (receipt_order_info_size IN ('normal','doubleHeight','double')),
    receipt_items_size VARCHAR(20) NOT NULL DEFAULT 'normal' CHECK (receipt_items_size IN ('normal','doubleHeight','double')),
    receipt_footer_size VARCHAR(20) NOT NULL DEFAULT 'normal' CHECK (receipt_footer_size IN ('normal','doubleHeight','double')),
    visible_fields JSONB NOT NULL DEFAULT '{"internal":{"service":true,"table":true,"customer":true,"covers":true,"pager":true,"operator":true,"orderNumber":true,"time":true},"receipt":{"service":true,"table":true,"customer":true,"covers":true,"pager":true,"operator":true,"orderNumber":true,"time":true}}'::jsonb,
    uppercase_sections JSONB NOT NULL DEFAULT '{"internal":{"header":false,"orderInfo":false,"items":false,"footer":false},"receipt":{"header":false,"orderInfo":false,"items":false,"footer":false}}'::jsonb,
    fonts JSONB NOT NULL DEFAULT '{"internal":{"header":"A","orderInfo":"A","items":"A","footer":"A"},"receipt":{"header":"A","orderInfo":"A","items":"A","footer":"A"}}'::jsonb,
    receipt_price_alignment VARCHAR(6) NOT NULL DEFAULT 'right' CHECK (receipt_price_alignment IN ('left','right')),
    CONSTRAINT uq_print_profiles_id_event UNIQUE (id, event_id)
);
CREATE UNIQUE INDEX uq_print_profiles_event_name ON print_profiles(event_id, lower(btrim(name)));

-- 1.3 Utenti / Operatori
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    pin_code VARCHAR(4) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('ADMIN', 'OPERATOR', 'KITCHEN')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    cash_change_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    font_scale SMALLINT NOT NULL DEFAULT 100 CHECK (font_scale IN (90, 100, 110, 120, 130)),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE order_drafts (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    draft_id VARCHAR(32) NOT NULL,
    data JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Modalità operative per edizione; le regole dei campi cambiano per ciascun flusso.
CREATE TABLE order_modes (
    id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name VARCHAR(50) NOT NULL,
    requires_table BOOLEAN NOT NULL DEFAULT FALSE,
    requires_customer BOOLEAN NOT NULL DEFAULT FALSE,
    requires_covers BOOLEAN NOT NULL DEFAULT FALSE,
    requires_pager BOOLEAN NOT NULL DEFAULT FALSE,
    receipt_printer_id INTEGER,
    receipt_replaces_department_id INTEGER,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
    CONSTRAINT uq_order_modes_event_id UNIQUE (event_id,id),
    CONSTRAINT uq_order_modes_event_name UNIQUE (event_id,name)
);

-- L'associazione è per utente ed edizione; una sola modalità può essere predefinita.
CREATE TABLE user_order_modes (
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    order_mode_id INTEGER NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (event_id,user_id,order_mode_id),
    CONSTRAINT fk_user_order_modes_mode FOREIGN KEY (event_id,order_mode_id)
      REFERENCES order_modes(event_id,id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX uq_user_order_modes_default ON user_order_modes(event_id,user_id) WHERE is_default=TRUE;

-- 1.4 Stampanti termiche LAN, con driver selezionato per marca e modello
CREATE TABLE printers (
    id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name VARCHAR(50) NOT NULL,
    manufacturer VARCHAR(30) NOT NULL DEFAULT 'GENERIC',
    model VARCHAR(40) NOT NULL DEFAULT 'ESC_POS',
    printer_ip VARCHAR(15) NOT NULL,
    printer_port INTEGER NOT NULL DEFAULT 9100,
    codepage_byte INTEGER NOT NULL DEFAULT 19, -- Parametro del driver ESC/POS selezionato
    enable_buzzer BOOLEAN NOT NULL DEFAULT TRUE,
    profile_id INTEGER NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_printers_event_id UNIQUE (event_id, id),
    CONSTRAINT uq_printers_event_name UNIQUE (event_id, name),
    CONSTRAINT fk_printers_profile_event FOREIGN KEY (profile_id, event_id) REFERENCES print_profiles(id, event_id)
);

-- 1.4 Reparti collegati a una stampante configurata
CREATE TABLE departments (
    id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name VARCHAR(50) NOT NULL,
    printer_id INTEGER NOT NULL,
    print_covers BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE per Bar/Sala (per preparare i bicchieri)
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_departments_event_id UNIQUE (event_id, id),
    CONSTRAINT uq_departments_event_name UNIQUE (event_id, name),
    CONSTRAINT fk_departments_printer_event FOREIGN KEY (printer_id, event_id) REFERENCES printers(id, event_id) ON DELETE RESTRICT
);

ALTER TABLE order_modes
    ADD CONSTRAINT fk_order_modes_receipt_printer_event
      FOREIGN KEY (event_id, receipt_printer_id) REFERENCES printers(event_id, id) ON DELETE RESTRICT,
    ADD CONSTRAINT fk_order_modes_receipt_department_event
      FOREIGN KEY (event_id, receipt_replaces_department_id) REFERENCES departments(event_id, id) ON DELETE RESTRICT,
    ADD CONSTRAINT ck_order_modes_receipt_routing
      CHECK (receipt_printer_id IS NOT NULL OR receipt_replaces_department_id IS NULL);

-- 1.5 Categorie Menu
CREATE TABLE categories (
    id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name VARCHAR(50) NOT NULL,
    color_hex VARCHAR(7) NOT NULL DEFAULT '#3B82F6',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_beverage BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE per applicare "OMAGGIO BERE"
    CONSTRAINT uq_categories_event_id UNIQUE (event_id, id),
    CONSTRAINT uq_categories_event_name UNIQUE (event_id, name)
);

-- Accesso categorie per utente ed edizione. Senza impostazioni, l'utente vede tutte le categorie.
CREATE TABLE user_category_settings (
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restrict_to_assigned BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (event_id, user_id)
);

CREATE TABLE user_category_permissions (
    event_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    PRIMARY KEY (event_id, user_id, category_id),
    CONSTRAINT fk_user_category_permissions_settings FOREIGN KEY (event_id, user_id)
      REFERENCES user_category_settings(event_id, user_id) ON DELETE CASCADE,
    CONSTRAINT fk_user_category_permissions_category FOREIGN KEY (event_id, category_id)
      REFERENCES categories(event_id, id) ON DELETE CASCADE
);

-- 1.6 Prodotti e Giacenze
CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    code VARCHAR(64) NOT NULL,
    category_id INTEGER NOT NULL,
    department_id INTEGER NOT NULL,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(500) NOT NULL DEFAULT '',
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    track_stock BOOLEAN NOT NULL DEFAULT FALSE,
    stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    variation_required BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_products_event_id UNIQUE (event_id, id),
    CONSTRAINT fk_products_category_event FOREIGN KEY (category_id, event_id) REFERENCES categories(id, event_id) ON DELETE RESTRICT,
    CONSTRAINT fk_products_department_event FOREIGN KEY (department_id, event_id) REFERENCES departments(id, event_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX uq_products_event_code ON products(event_id, upper(btrim(code)));

CREATE TABLE kitchen_user_products (
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL,
    PRIMARY KEY (event_id, user_id, product_id),
    FOREIGN KEY (event_id, product_id) REFERENCES products(event_id, id) ON DELETE CASCADE
);

CREATE OR REPLACE FUNCTION assign_product_code() RETURNS trigger AS $$
DECLARE next_code INTEGER;
BEGIN
    IF NEW.code IS NULL OR btrim(NEW.code) = '' THEN
        PERFORM pg_advisory_xact_lock(73843, NEW.event_id);
        SELECT COALESCE(MAX(substring(upper(btrim(code)) FROM '^ART-([0-9]{6})$')::integer), 0) + 1
          INTO next_code FROM products WHERE event_id = NEW.event_id AND upper(btrim(code)) ~ '^ART-[0-9]{6}$';
        IF next_code > 999999 THEN RAISE EXCEPTION 'Numerazione articoli esaurita per questa sagra'; END IF;
        NEW.code := 'ART-' || lpad(next_code::text, 6, '0');
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_assign_product_code BEFORE INSERT ON products FOR EACH ROW EXECUTE FUNCTION assign_product_code();

-- 1.7 Variazioni configurabili per articolo
CREATE TABLE product_variations (
    id SERIAL PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    name VARCHAR(150) NOT NULL,
    has_price BOOLEAN NOT NULL DEFAULT FALSE,
    price_delta NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price_delta >= 0),
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_product_variations_name ON product_variations (product_id, lower(btrim(name)));

-- 1.8 Testata Ordini
CREATE TABLE orders (
    id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    client_draft_id VARCHAR(32) UNIQUE,
    order_mode_id INTEGER NOT NULL,
    order_mode_name VARCHAR(50) NOT NULL,
    pickup_code VARCHAR(12) CHECK (pickup_code IS NULL OR pickup_code ~ '^[0-9]{1,12}$'),
    daily_number INTEGER NOT NULL,
    table_number VARCHAR(20),
    customer_name VARCHAR(80),
    covers INTEGER NOT NULL DEFAULT 0 CHECK (covers >= 0),
    
    -- Gestione Economica e Sconti
    gross_total NUMERIC(10, 2) NOT NULL CHECK (gross_total >= 0),
    discount_type VARCHAR(20) NOT NULL DEFAULT 'NONE' 
        CHECK (discount_type IN ('NONE', 'FREE_DRINKS', 'FREE_ALL', 'PERCENTAGE')),
    discount_percentage NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (discount_percentage >= 0 AND discount_percentage <= 100),
    discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    discount_reason VARCHAR(100),
    net_total NUMERIC(10, 2) NOT NULL CHECK (net_total >= 0),
    
    -- Stato e Pagamento
    payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH' CHECK (payment_method IN ('CASH', 'POS', 'SATISPAY', 'UNPAID')),
    status VARCHAR(20) NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'COMPLETED', 'CANCELLED')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    
    CONSTRAINT uq_event_daily_number UNIQUE (event_id, daily_number),
    CONSTRAINT uq_orders_event_id UNIQUE (event_id, id),
    CONSTRAINT fk_orders_order_mode_event FOREIGN KEY (event_id,order_mode_id)
      REFERENCES order_modes(event_id,id) ON DELETE RESTRICT
);

-- 1.9 Righe Dettaglio Ordine
CREATE TABLE order_items (
    id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    order_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    department_id INTEGER NOT NULL,
    product_name VARCHAR(100) NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
    quantity INTEGER NOT NULL CHECK (quantity >= 1),
    delivered_quantity INTEGER NOT NULL DEFAULT 0 CHECK (delivered_quantity >= 0 AND delivered_quantity <= quantity),
    is_beverage BOOLEAN NOT NULL DEFAULT FALSE,
    variation_id INTEGER REFERENCES product_variations(id) ON DELETE RESTRICT,
    variation_name VARCHAR(150) NOT NULL DEFAULT '',
    variation_price NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (variation_price >= 0),
    kds_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (kds_status IN ('PENDING', 'DONE')),
    CONSTRAINT fk_order_items_order_event FOREIGN KEY (event_id, order_id) REFERENCES orders(event_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_order_items_product_event FOREIGN KEY (event_id, product_id) REFERENCES products(event_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_order_items_department_event FOREIGN KEY (event_id, department_id) REFERENCES departments(event_id, id) ON DELETE RESTRICT
);

CREATE TABLE kitchen_deliveries (
    id BIGSERIAL PRIMARY KEY,
    order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    undone_at TIMESTAMP WITH TIME ZONE
);

-- 1.10 Coda e Log di Stampa (per Ristampe e Audit)
CREATE TABLE print_jobs (
    id SERIAL PRIMARY KEY,
    order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE, -- NULL se stampa report amministrativo
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    printer_id INTEGER REFERENCES printers(id) ON DELETE SET NULL,
    job_type VARCHAR(20) NOT NULL DEFAULT 'ORDER_TICKET' 
        CHECK (job_type IN ('ORDER_TICKET', 'CUSTOMER_RECEIPT', 'ADMIN_REPORT')),
    raw_payload BYTEA, -- Buffer binario ESC/POS pronto per l'invio TCP
    preview_text TEXT NOT NULL, -- Anteprima testuale per debug e ristampa
    document_json JSONB, -- Ticket strutturato, indipendente dai comandi specifici del driver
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
CREATE INDEX idx_orders_event_mode ON orders(event_id,order_mode_id);
CREATE INDEX idx_order_items_order_id ON order_items(order_id);
CREATE INDEX idx_order_items_product_id ON order_items(product_id);
CREATE INDEX idx_order_items_variation_id ON order_items(variation_id);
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

COMMIT;
