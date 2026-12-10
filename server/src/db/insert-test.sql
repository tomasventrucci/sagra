-- DATI DI PROVA SAGRASOFT
-- Eseguire dopo init.sql su un database appena inizializzato.
-- Crea menu, utenti, ordini dimostrativi e statistiche. Non invia stampe.

BEGIN;

-- ============================================================================
-- 4. DATI INIZIALI DI ESEMPIO (SEED DATA)
-- ============================================================================

-- 4.1 Evento Attivo
INSERT INTO events (name, is_active) VALUES 
('Festa della Birra 2026', TRUE);

INSERT INTO print_profiles (event_id, name) VALUES
(1, 'Interno'),
(1, 'Esterno');

-- 4.2 Utenti (Admin, Camerieri Palmare, Monitor Cucina)
INSERT INTO users (name, pin_code, role) VALUES 
('Capo Sagra (Admin)', '0000', 'ADMIN'),
('Cassa Centrale', '1111', 'OPERATOR'),
('Giulia (Palmare 1)', '1234', 'OPERATOR'),
('Marco (Palmare 2)', '2222', 'OPERATOR'),
('Luca (Palmare 3)', '3333', 'OPERATOR'),
('Monitor Cucina', '9999', 'KITCHEN');

INSERT INTO order_modes (event_id,name,requires_table,requires_customer,requires_covers,requires_pager,sort_order) VALUES
(1,'Tavolo',TRUE,TRUE,TRUE,FALSE,1),
(1,'Banco',FALSE,FALSE,FALSE,FALSE,2),
(1,'Asporto',FALSE,FALSE,FALSE,TRUE,3);

INSERT INTO user_order_modes (event_id,user_id,order_mode_id,is_default)
SELECT 1,u.id,m.id,
       (u.name='Cassa Centrale' AND m.name='Banco') OR (u.name<>'Cassa Centrale' AND m.name='Tavolo')
FROM users u CROSS JOIN order_modes m
WHERE u.role IN ('OPERATOR','KITCHEN') AND m.event_id=1;

-- 4.3 Stampanti Sewoo di esempio (marca/modello selezionano il driver dedicato)
INSERT INTO printers (event_id, name, manufacturer, model, printer_ip, printer_port, codepage_byte, enable_buzzer, profile_id) VALUES
(1, 'Stampante Cucina', 'SEWOO', 'SLK-TS100', '192.168.1.201', 9100, 19, TRUE, (SELECT id FROM print_profiles WHERE event_id=1 AND name='Interno')),
(1, 'Stampante Griglia', 'SEWOO', 'LK-T32EB', '192.168.1.202', 9100, 19, TRUE, (SELECT id FROM print_profiles WHERE event_id=1 AND name='Interno')),
(1, 'Stampante Bar', 'SEWOO', 'SLK-TS100', '192.168.1.203', 9100, 19, TRUE, (SELECT id FROM print_profiles WHERE event_id=1 AND name='Interno'));

-- 4.4 Reparti e stampante associata
INSERT INTO departments (event_id, name, printer_id, print_covers) VALUES
(1, 'Cucina', 1, FALSE),
(1, 'Griglia', 2, FALSE),
(1, 'Bar', 3, TRUE), -- Bar stampa sempre i COPERTI in grande
(1, 'Contorni', 1, FALSE); -- Condivide la stampante della cucina

-- 4.5 Categorie Menu
INSERT INTO categories (event_id, name, color_hex, sort_order, is_beverage) VALUES
(1, 'Primi Piatti', '#EF4444', 1, FALSE),   -- Rosso
(1, 'Secondi & Griglia', '#F97316', 2, FALSE), -- Arancione
(1, 'Contorni', '#22C55E', 3, FALSE),       -- Verde
(1, 'Bevande & Bar', '#3B82F6', 4, TRUE),   -- Blu (is_beverage = TRUE per Omaggio Bere)
(1, 'Dolci & Caffè', '#A855F7', 5, FALSE);  -- Viola

-- 4.6 Prodotti Menu
INSERT INTO products (event_id, category_id, department_id, name, price, track_stock, stock_qty, sort_order) VALUES
-- Primi (Cat 1 -> Reparto 1 Cucina)
(1, 1, 1, 'Tagliatelle al Ragù', 8.50, TRUE, 120, 1),
(1, 1, 1, 'Gnocchi al Pomodoro', 7.50, TRUE, 80, 2),
(1, 1, 1, 'Lasagne al Forno', 9.00, TRUE, 50, 3),

-- Secondi (Cat 2 -> Reparto 2 Griglia)
(1, 2, 2, 'Grigliata Mista', 13.00, TRUE, 90, 1),
(1, 2, 2, 'Tagliata di Manzo', 15.00, TRUE, 40, 2),
(1, 2, 2, 'Panino con Salamella', 6.00, FALSE, 0, 3),

-- Contorni (Cat 3 -> Reparto 4 Contorni)
(1, 3, 4, 'Patatine Fritte', 4.00, FALSE, 0, 1),
(1, 3, 4, 'Insalata Mista', 3.50, FALSE, 0, 2),

-- Bevande (Cat 4 -> Reparto 3 Bar - is_beverage = TRUE)
(1, 4, 3, 'Acqua Naturale 1L', 1.50, FALSE, 0, 1);

-- Altri 30 articoli di prova, distribuiti tra cucina, contorni e griglia.
INSERT INTO products (event_id,category_id,department_id,name,price,track_stock,stock_qty,sort_order) VALUES
(1,1,1,'Cappelletti al Ragù',10.00,FALSE,0,4),
(1,1,1,'Strozzapreti alla Salsiccia',9.50,FALSE,0,5),
(1,1,1,'Passatelli in Brodo',9.00,FALSE,0,6),
(1,1,1,'Tortelli di Patate',9.50,FALSE,0,7),
(1,1,1,'Risotto ai Funghi',9.00,FALSE,0,8),
(1,1,1,'Penne al Pomodoro',7.50,FALSE,0,9),
(1,1,1,'Tagliolini al Tartufo',11.00,FALSE,0,10),
(1,1,1,'Gnocchi al Ragù',8.50,FALSE,0,11),
(1,1,1,'Pasta al Forno',8.50,FALSE,0,12),
(1,1,1,'Cappellacci Ricotta e Spinaci',9.50,FALSE,0,13),
(1,3,4,'Patate al Forno',4.00,FALSE,0,3),
(1,3,4,'Verdure Grigliate',5.00,FALSE,0,4),
(1,3,4,'Pomodori Gratinati',4.50,FALSE,0,5),
(1,3,4,'Melanzane Grigliate',4.50,FALSE,0,6),
(1,3,4,'Zucchine Trifolate',4.00,FALSE,0,7),
(1,3,4,'Cipolle al Forno',4.00,FALSE,0,8),
(1,3,4,'Fagioli in Umido',4.50,FALSE,0,9),
(1,3,4,'Erbe di Campo',5.00,FALSE,0,10),
(1,3,4,'Peperoni Arrostiti',4.50,FALSE,0,11),
(1,3,4,'Insalata di Pomodori',4.00,FALSE,0,12),
(1,2,2,'Salsiccia alla Griglia',7.00,FALSE,0,4),
(1,2,2,'Costine di Maiale',9.00,FALSE,0,5),
(1,2,2,'Spiedini di Carne',8.00,FALSE,0,6),
(1,2,2,'Braciola di Maiale',8.50,FALSE,0,7),
(1,2,2,'Petto di Pollo alla Griglia',8.50,FALSE,0,8),
(1,2,2,'Hamburger alla Griglia',8.00,FALSE,0,9),
(1,2,2,'Galletto alla Griglia',12.00,FALSE,0,10),
(1,2,2,'Arrosticini',9.00,FALSE,0,11),
(1,2,2,'Bistecca di Manzo',16.00,FALSE,0,12),
(1,2,2,'Pancetta alla Griglia',7.50,FALSE,0,13);

-- La postazione di prova segue articoli di categorie e reparti diversi.
INSERT INTO kitchen_user_products (event_id,user_id,product_id)
SELECT p.event_id,u.id,p.id FROM products p JOIN users u ON u.name='Monitor Cucina' AND u.role='KITCHEN'
WHERE p.event_id=1 AND p.department_id IN (1,2,4);

INSERT INTO product_variations (product_id, name, sort_order) VALUES
(1, 'Senza formaggio', 1), (1, 'Porzione abbondante', 2), (1, 'Da asporto', 3),
(2, 'Senza formaggio', 1), (2, 'In bianco', 2),
(3, 'Ben calda', 1), (3, 'Da asporto', 2),
(4, 'Ben cotta', 1), (4, 'Senza salsiccia', 2), (4, 'Senza costine', 3),
(5, 'Al sangue', 1), (5, 'Media cottura', 2), (5, 'Ben cotta', 3), (5, 'Rucola e grana', 4),
(6, 'Con cipolla', 1), (6, 'Senza cipolla', 2), (6, 'Con peperoni', 3), (6, 'Ketchup/Maio', 4),
(7, 'Senza sale', 1), (7, 'Bustine maionese', 2), (7, 'Bustine ketchup', 3),
(8, 'Condita', 1), (8, 'Scondita', 2),
(9, 'Fresca', 1), (9, 'Fuori frigo', 2);

-- Dati dimostrativi per provare la dashboard Statistiche e lo storico ordini.
-- Dati per statistiche e storico, inclusi nel caricamento dei dati di prova.
-- Crea/usa una sagra di test NON attiva per le statistiche e inserisce tre ordini
-- di test nella sagra attiva per renderli visibili nello storico dell'operatore.
-- Non invia stampe. L'intero file è destinato a un database appena inizializzato.


INSERT INTO events (name, is_active)
VALUES ('TEST - Statistiche', FALSE)
ON CONFLICT (name) DO UPDATE SET is_active = FALSE;

INSERT INTO order_modes (event_id,name,requires_table,requires_customer,requires_covers,requires_pager,sort_order,is_active)
SELECT e.id,'Tavolo',TRUE,TRUE,TRUE,FALSE,1,TRUE FROM events e WHERE e.name='TEST - Statistiche'
ON CONFLICT (event_id,name) DO UPDATE SET requires_table=TRUE,requires_customer=TRUE,requires_covers=TRUE,requires_pager=FALSE,sort_order=1,is_active=TRUE;

INSERT INTO print_profiles (event_id, name)
SELECT e.id, 'Profilo test'
FROM events e
WHERE e.name = 'TEST - Statistiche'
  AND NOT EXISTS (
    SELECT 1 FROM print_profiles p
    WHERE p.event_id = e.id AND lower(btrim(p.name)) = lower('Profilo test')
  );

INSERT INTO printers (event_id, name, printer_ip, printer_port, codepage_byte, enable_buzzer, profile_id)
SELECT e.id, 'Stampante test statistiche', '192.0.2.10', 9100, 19, FALSE, pp.id
FROM events e
JOIN print_profiles pp ON pp.event_id = e.id AND pp.name = 'Profilo test'
WHERE e.name = 'TEST - Statistiche'
ON CONFLICT (event_id, name) DO UPDATE
SET printer_ip = EXCLUDED.printer_ip,
    printer_port = EXCLUDED.printer_port,
    codepage_byte = EXCLUDED.codepage_byte,
    enable_buzzer = EXCLUDED.enable_buzzer,
    profile_id = EXCLUDED.profile_id,
    is_active = TRUE;

INSERT INTO departments (event_id, name, printer_id, print_covers)
SELECT e.id, d.name, p.id, d.print_covers
FROM events e
JOIN printers p ON p.event_id = e.id AND p.name = 'Stampante test statistiche'
CROSS JOIN (VALUES ('Reparto test cucina', FALSE), ('Reparto test bar', TRUE)) AS d(name, print_covers)
WHERE e.name = 'TEST - Statistiche'
ON CONFLICT (event_id, name) DO UPDATE
SET printer_id = EXCLUDED.printer_id, print_covers = EXCLUDED.print_covers, is_active = TRUE;

INSERT INTO categories (event_id, name, color_hex, sort_order, is_beverage)
SELECT e.id, c.name, c.color_hex, c.sort_order, c.is_beverage
FROM events e
CROSS JOIN (VALUES
  ('Test - Cucina', '#EF4444', 1, FALSE),
  ('Test - Bevande', '#3B82F6', 2, TRUE)
) AS c(name, color_hex, sort_order, is_beverage)
WHERE e.name = 'TEST - Statistiche'
ON CONFLICT (event_id, name) DO UPDATE
SET color_hex = EXCLUDED.color_hex, sort_order = EXCLUDED.sort_order, is_beverage = EXCLUDED.is_beverage;

INSERT INTO users (name, pin_code, role, is_active)
SELECT u.name, '0000', 'OPERATOR', TRUE
FROM (VALUES ('TEST Statistiche - Giulia'), ('TEST Statistiche - Marco'), ('TEST Statistiche - Luca')) AS u(name)
WHERE NOT EXISTS (
  SELECT 1 FROM users existing WHERE existing.name = u.name AND existing.role = 'OPERATOR'
);

-- Profilo dedicato per accedere allo storico: TEST Storico - Operatore / PIN 0000.
INSERT INTO users (name, pin_code, role, is_active)
SELECT 'TEST Storico - Operatore', '0000', 'OPERATOR', TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM users WHERE name = 'TEST Storico - Operatore' AND role = 'OPERATOR'
);
UPDATE users SET pin_code = '0000', is_active = TRUE
WHERE name = 'TEST Storico - Operatore' AND role = 'OPERATOR';

DELETE FROM user_order_modes a
USING events e, users u
WHERE a.event_id=e.id AND e.is_active=TRUE AND a.user_id=u.id
  AND u.name='TEST Storico - Operatore' AND u.role='OPERATOR';
INSERT INTO user_order_modes (event_id,user_id,order_mode_id,is_default)
SELECT e.id,u.id,m.id,TRUE
FROM events e JOIN users u ON u.name='TEST Storico - Operatore' AND u.role='OPERATOR'
JOIN order_modes m ON m.event_id=e.id AND m.name='Tavolo' AND m.is_active
WHERE e.is_active=TRUE;

INSERT INTO products (event_id, category_id, department_id, name, price, track_stock, stock_qty, variation_required, sort_order, is_active)
SELECT e.id, c.id, d.id, x.name, x.price, x.track_stock, x.stock_qty, x.variation_required, x.sort_order, TRUE
FROM events e
JOIN (VALUES
  ('Test - Tagliere misto', 12.00::numeric, FALSE, 0, FALSE, 1, 'Test - Cucina', 'Reparto test cucina'),
  ('Test - Polenta', 6.00::numeric, FALSE, 0, FALSE, 2, 'Test - Cucina', 'Reparto test cucina'),
  ('Test - Acqua naturale', 1.50::numeric, FALSE, 0, TRUE, 3, 'Test - Bevande', 'Reparto test bar'),
  ('Test - Vino', 4.00::numeric, FALSE, 0, FALSE, 4, 'Test - Bevande', 'Reparto test bar')
) AS x(name, price, track_stock, stock_qty, variation_required, sort_order, category_name, department_name) ON TRUE
JOIN categories c ON c.event_id = e.id AND c.name = x.category_name
JOIN departments d ON d.event_id = e.id AND d.name = x.department_name
WHERE e.name = 'TEST - Statistiche'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.event_id = e.id AND p.name = x.name);

UPDATE products p
SET category_id = c.id,
    department_id = d.id,
    price = x.price,
    track_stock = x.track_stock,
    stock_qty = x.stock_qty,
    variation_required = x.variation_required,
    sort_order = x.sort_order,
    is_active = TRUE
FROM events e
JOIN (VALUES
  ('Test - Tagliere misto', 12.00::numeric, FALSE, 0, FALSE, 1, 'Test - Cucina', 'Reparto test cucina'),
  ('Test - Polenta', 6.00::numeric, FALSE, 0, FALSE, 2, 'Test - Cucina', 'Reparto test cucina'),
  ('Test - Acqua naturale', 1.50::numeric, FALSE, 0, TRUE, 3, 'Test - Bevande', 'Reparto test bar'),
  ('Test - Vino', 4.00::numeric, FALSE, 0, FALSE, 4, 'Test - Bevande', 'Reparto test bar')
) AS x(name, price, track_stock, stock_qty, variation_required, sort_order, category_name, department_name) ON TRUE
JOIN categories c ON c.event_id = e.id AND c.name = x.category_name
JOIN departments d ON d.event_id = e.id AND d.name = x.department_name
WHERE e.name = 'TEST - Statistiche'
  AND p.event_id = e.id AND p.name = x.name;

INSERT INTO product_variations (product_id, name, sort_order, is_active)
SELECT p.id, v.name, v.sort_order, TRUE
FROM events e
JOIN products p ON p.event_id = e.id AND p.name = 'Test - Acqua naturale'
CROSS JOIN (VALUES ('Fresca', 1), ('Fuori frigo', 2)) AS v(name, sort_order)
WHERE e.name = 'TEST - Statistiche'
  AND NOT EXISTS (
    SELECT 1 FROM product_variations existing
    WHERE existing.product_id = p.id AND lower(btrim(existing.name)) = lower(v.name)
  );

UPDATE product_variations v
SET is_active = TRUE, sort_order = x.sort_order
FROM products p
JOIN events e ON e.id = p.event_id
JOIN (VALUES ('Fresca', 1), ('Fuori frigo', 2)) AS x(name, sort_order) ON TRUE
WHERE e.name = 'TEST - Statistiche'
  AND p.name = 'Test - Acqua naturale'
  AND v.product_id = p.id AND lower(btrim(v.name)) = lower(x.name);

-- Rimuove solo gli ordini creati da questo script, lasciando intatte eventuali
-- prove manuali effettuate sulla sagra di test.
DELETE FROM orders o
USING events e
WHERE o.event_id = e.id
  AND e.name = 'TEST - Statistiche'
  AND o.customer_name LIKE 'TEST STATISTICHE - %';

-- Questi ordini sono volutamente nell'edizione attiva, perché lo storico mostra
-- solo l'edizione corrente. Non vengono creati print_jobs e quindi non partono stampe.
DELETE FROM orders o
USING events e
WHERE o.event_id = e.id
  AND e.is_active = TRUE
  AND o.user_id = (SELECT id FROM users WHERE name = 'TEST Storico - Operatore' AND role = 'OPERATOR' ORDER BY id LIMIT 1)
  AND (o.customer_name LIKE 'TEST STORICO - %' OR o.table_number IN ('21', '22', '23'));

WITH fixture (fixture_no, table_number, customer_name, covers, quantity, payment_method, minutes_ago) AS (
  VALUES
    (1, '21', 'Marco', 2, 1, 'CASH', 35),
    (2, '22', 'Tomas', 4, 2, 'POS', 20),
    (3, '23', 'Samuele', 3, 1, 'CASH', 5)
), active_setup AS (
  SELECT e.id AS event_id, u.id AS user_id, p.id AS product_id, p.department_id,
         p.name AS product_name, p.price, c.is_beverage, m.id AS order_mode_id, m.name AS order_mode_name,
         COALESCE((SELECT MAX(o.daily_number) FROM orders o WHERE o.event_id=e.id), 0) AS last_daily_number
  FROM events e
  JOIN LATERAL (SELECT id FROM users WHERE name='TEST Storico - Operatore' AND role='OPERATOR' ORDER BY id LIMIT 1) u ON TRUE
  JOIN LATERAL (SELECT p.* FROM products p WHERE p.event_id=e.id AND p.is_active=TRUE ORDER BY p.id LIMIT 1) p ON TRUE
  JOIN categories c ON c.id=p.category_id
  JOIN order_modes m ON m.event_id=e.id AND m.name='Tavolo' AND m.is_active
  WHERE e.is_active=TRUE
), inserted_history AS (
  INSERT INTO orders (event_id,user_id,order_mode_id,order_mode_name,pickup_code,daily_number,table_number,customer_name,covers,
      gross_total,discount_type,discount_percentage,discount_amount,net_total,payment_method,status,created_at)
  SELECT a.event_id, a.user_id, a.order_mode_id, a.order_mode_name, NULL, a.last_daily_number + f.fixture_no, f.table_number, f.customer_name, f.covers,
         (a.price * f.quantity)::numeric(10,2), 'NONE', 0, 0, (a.price * f.quantity)::numeric(10,2),
         f.payment_method, 'SENT', NOW() - make_interval(mins => f.minutes_ago)
  FROM fixture f CROSS JOIN active_setup a
  RETURNING id,event_id,customer_name
)
INSERT INTO order_items (event_id,order_id,product_id,department_id,product_name,unit_price,quantity,is_beverage)
SELECT h.event_id,h.id,a.product_id,a.department_id,a.product_name,a.price,f.quantity,a.is_beverage
FROM inserted_history h
JOIN fixture f ON f.customer_name=h.customer_name
JOIN active_setup a ON a.event_id=h.event_id;

CREATE TEMP TABLE fixture_order_headers (
  fixture_no INTEGER PRIMARY KEY,
  operator_name VARCHAR(80) NOT NULL,
  table_number VARCHAR(20) NOT NULL,
  covers INTEGER NOT NULL,
  discount_type VARCHAR(20) NOT NULL,
  discount_percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  discount_reason VARCHAR(100),
  payment_method VARCHAR(20) NOT NULL,
  order_status VARCHAR(20) NOT NULL DEFAULT 'SENT',
  created_at TIMESTAMPTZ NOT NULL
) ON COMMIT DROP;

INSERT INTO fixture_order_headers
  (fixture_no, operator_name, table_number, covers, discount_type, discount_percentage, discount_reason, payment_method, order_status, created_at)
VALUES
  (1,  'TEST Statistiche - Giulia', '1',  2, 'NONE',        0,  NULL,       'CASH', 'SENT',      date_trunc('day', NOW()) + interval '18 hours 05 minutes'),
  (2,  'TEST Statistiche - Marco',  '2',  3, 'NONE',        0,  NULL,       'POS',  'SENT',      date_trunc('day', NOW()) + interval '18 hours 30 minutes'),
  (3,  'TEST Statistiche - Giulia', '3',  2, 'FREE_DRINKS', 0,  'Staff',     'CASH', 'SENT',      date_trunc('day', NOW()) + interval '19 hours 05 minutes'),
  (4,  'TEST Statistiche - Luca',   '4',  4, 'PERCENTAGE', 10,  'Sconto test','POS',  'SENT',      date_trunc('day', NOW()) + interval '19 hours 30 minutes'),
  (5,  'TEST Statistiche - Marco',  '5',  2, 'FREE_ALL',    0,  'Ospiti',    'CASH', 'SENT',      date_trunc('day', NOW()) + interval '20 hours 05 minutes'),
  (6,  'TEST Statistiche - Luca',   '6',  3, 'NONE',        0,  NULL,       'CASH', 'SENT',      date_trunc('day', NOW()) + interval '20 hours 40 minutes'),
  (7,  'TEST Statistiche - Giulia', '7',  2, 'NONE',        0,  NULL,       'SATISPAY',  'SENT',  date_trunc('day', NOW()) + interval '21 hours 10 minutes'),
  (8,  'TEST Statistiche - Marco',  '8',  2, 'PERCENTAGE', 20,  'Sconto test','POS',  'SENT',      date_trunc('day', NOW()) - interval '1 day' + interval '19 hours 05 minutes'),
  (9,  'TEST Statistiche - Luca',   '9',  2, 'NONE',        0,  NULL,       'CASH', 'SENT',      date_trunc('day', NOW()) - interval '1 day' + interval '20 hours 10 minutes'),
  (10, 'TEST Statistiche - Giulia', '10', 2, 'NONE',        0,  NULL,       'CASH', 'CANCELLED', date_trunc('day', NOW()) + interval '21 hours 30 minutes'),
  (11, 'TEST Statistiche - Luca',   '11', 3, 'FREE_DRINKS', 0,  'Assaggio',  'CASH', 'SENT',      date_trunc('day', NOW()) + interval '21 hours 45 minutes');

CREATE TEMP TABLE fixture_order_lines (
  fixture_no INTEGER NOT NULL,
  product_name VARCHAR(100) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  variation_name VARCHAR(150) NOT NULL DEFAULT ''
) ON COMMIT DROP;

INSERT INTO fixture_order_lines (fixture_no, product_name, quantity, variation_name)
VALUES
  (1,  'Test - Tagliere misto', 1, ''), (1,  'Test - Acqua naturale', 2, 'Fresca'),
  (2,  'Test - Polenta', 2, ''),        (2,  'Test - Vino', 1, ''),
  (3,  'Test - Tagliere misto', 1, ''), (3,  'Test - Acqua naturale', 2, 'Fuori frigo'),
  (4,  'Test - Tagliere misto', 1, ''), (4,  'Test - Polenta', 1, ''), (4, 'Test - Acqua naturale', 1, 'Fresca'),
  (5,  'Test - Tagliere misto', 1, ''), (5,  'Test - Vino', 1, ''),
  (6,  'Test - Tagliere misto', 2, ''),
  (7,  'Test - Vino', 2, ''),           (7,  'Test - Acqua naturale', 1, 'Fresca'),
  (8,  'Test - Tagliere misto', 1, ''), (8,  'Test - Acqua naturale', 2, 'Fuori frigo'),
  (9,  'Test - Polenta', 1, ''),        (9,  'Test - Vino', 1, ''),
  (10, 'Test - Tagliere misto', 1, ''),
  (11, 'Test - Acqua naturale', 1, 'Fresca'), (11, 'Test - Acqua naturale', 2, 'Fuori frigo');

WITH order_totals AS (
  SELECT h.*, SUM(l.quantity * p.price)::NUMERIC(10,2) AS gross_total,
         SUM(l.quantity * p.price) FILTER (WHERE c.is_beverage)::NUMERIC(10,2) AS beverage_total
  FROM fixture_order_headers h
  JOIN fixture_order_lines l ON l.fixture_no = h.fixture_no
  JOIN events e ON e.name = 'TEST - Statistiche'
  JOIN products p ON p.event_id = e.id AND p.name = l.product_name
  JOIN categories c ON c.id = p.category_id
  GROUP BY h.fixture_no, h.operator_name, h.table_number, h.covers, h.discount_type,
           h.discount_percentage, h.discount_reason, h.payment_method, h.order_status, h.created_at
),
numbered_orders AS (
  SELECT t.*, COALESCE((SELECT MAX(o.daily_number) FROM orders o WHERE o.event_id = e.id), 0)
         + row_number() OVER (ORDER BY t.fixture_no)::INTEGER AS daily_number,
         CASE t.discount_type
           WHEN 'FREE_DRINKS' THEN COALESCE(t.beverage_total, 0)
           WHEN 'FREE_ALL' THEN t.gross_total
           WHEN 'PERCENTAGE' THEN round(t.gross_total * t.discount_percentage / 100, 2)
           ELSE 0
         END::NUMERIC(10,2) AS discount_amount,
         e.id AS event_id,
         u.id AS user_id,
         om.id AS order_mode_id,
         om.name AS order_mode_name
  FROM order_totals t
  JOIN events e ON e.name = 'TEST - Statistiche'
  JOIN users u ON u.name = t.operator_name AND u.role = 'OPERATOR'
  JOIN order_modes om ON om.event_id=e.id AND om.name='Tavolo' AND om.is_active
)
INSERT INTO orders (event_id, user_id, order_mode_id, order_mode_name, pickup_code, daily_number, table_number, customer_name, covers,
                    gross_total, discount_type, discount_percentage, discount_amount, discount_reason,
                    net_total, payment_method, status, created_at)
SELECT event_id, user_id, order_mode_id, order_mode_name, NULL, daily_number, table_number, 'TEST STATISTICHE - ' || fixture_no, covers,
       gross_total, discount_type, discount_percentage, discount_amount, discount_reason,
       GREATEST(gross_total - discount_amount, 0), payment_method, order_status, created_at
FROM numbered_orders;

INSERT INTO order_items (event_id, order_id, product_id, department_id, product_name, unit_price, quantity, is_beverage, variation_id, variation_name, variation_price)
SELECT e.id, o.id, p.id, p.department_id, p.name, p.price, l.quantity, c.is_beverage, v.id, COALESCE(v.name, ''), COALESCE(v.price_delta, 0)
FROM fixture_order_lines l
JOIN fixture_order_headers h ON h.fixture_no = l.fixture_no
JOIN events e ON e.name = 'TEST - Statistiche'
JOIN orders o ON o.event_id = e.id AND o.customer_name = 'TEST STATISTICHE - ' || l.fixture_no
JOIN products p ON p.event_id = e.id AND p.name = l.product_name
JOIN categories c ON c.id = p.category_id
LEFT JOIN product_variations v ON v.product_id = p.id AND lower(btrim(v.name)) = lower(l.variation_name) AND l.variation_name <> '';

COMMIT;

-- Riepilogo: selezionare questa edizione nella sezione Statistiche.
SELECT e.name AS edizione, COUNT(o.id)::INTEGER AS ordini_non_annullati,
       COALESCE(SUM(o.gross_total), 0)::NUMERIC(12,2) AS lordo,
       COALESCE(SUM(o.discount_amount), 0)::NUMERIC(12,2) AS sconti,
       COALESCE(SUM(o.net_total) FILTER (WHERE o.payment_method IN ('CASH', 'POS', 'SATISPAY')), 0)::NUMERIC(12,2) AS incassato
FROM events e
LEFT JOIN orders o ON o.event_id = e.id AND o.status <> 'CANCELLED'
WHERE e.name = 'TEST - Statistiche'
GROUP BY e.id, e.name;

-- Per eliminare in modo ordinato i dati creati da questo script:
-- BEGIN;
-- DELETE FROM orders WHERE user_id = (SELECT id FROM users WHERE name='TEST Storico - Operatore' AND role='OPERATOR' ORDER BY id LIMIT 1) AND (customer_name IN ('Marco','Tomas','Samuele') OR customer_name LIKE 'TEST STORICO - %');
-- DELETE FROM orders WHERE event_id = (SELECT id FROM events WHERE name = 'TEST - Statistiche');
-- DELETE FROM product_variations WHERE product_id IN (SELECT id FROM products WHERE event_id = (SELECT id FROM events WHERE name = 'TEST - Statistiche'));
-- DELETE FROM products WHERE event_id = (SELECT id FROM events WHERE name = 'TEST - Statistiche');
-- DELETE FROM departments WHERE event_id = (SELECT id FROM events WHERE name = 'TEST - Statistiche');
-- DELETE FROM printers WHERE event_id = (SELECT id FROM events WHERE name = 'TEST - Statistiche');
-- DELETE FROM print_profiles WHERE event_id = (SELECT id FROM events WHERE name = 'TEST - Statistiche');
-- DELETE FROM categories WHERE event_id = (SELECT id FROM events WHERE name = 'TEST - Statistiche');
-- DELETE FROM events WHERE name = 'TEST - Statistiche';
-- DELETE FROM users WHERE role = 'OPERATOR' AND name IN ('TEST Statistiche - Giulia', 'TEST Statistiche - Marco', 'TEST Statistiche - Luca');
-- DELETE FROM users WHERE role = 'OPERATOR' AND name = 'TEST Storico - Operatore';
-- COMMIT;
