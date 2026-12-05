# Documento di Analisi Tecnica (Rev. 2.1): Software Gestionale per Sagre

| Attributo | Dettaglio |
|---|---|
| Versione | 2.1 (Modalità d’ordine per edizione, permessi operatore e cercapersone) |
| Stack Frontend | React 18+ (TypeScript), Vite, Tailwind CSS, Zustand (State + Persist), Socket.io-client |
| Stack Backend | Node.js (LTS), Express / Fastify, TypeScript, Socket.io, pg (node-postgres) |
| Database | PostgreSQL 15+ (con supporto transazioni ACID e Row-Level Locking) |
| Infrastruttura | PC Windows 10 (Server Locale + Cassa Fissa) + Router Wi-Fi LAN + Stampanti Termiche TCP/IP (Porta 9100) |

---

## 1. Architettura di Sistema (Offline-First LAN Unificata)

L'intero ecosistema gira all'interno della rete locale della sagra, eliminando qualsiasi dipendenza da internet. Il backend Node.js compila e serve direttamente i file statici del frontend React (`dist/`) sulla stessa porta HTTP, semplificando la rete ed eliminando problematiche CORS.

> Mostra codice  
> Scarica SVG del diagramma

## 2. Schema del Database (PostgreSQL)

La tabella `print_profiles` memorizza per ogni edizione profili nominati e modificabili, con i testi `header_text` e `footer_text`. Ogni stampante referenzia un profilo della stessa edizione tramite `profile_id`; il vincolo impedisce la cancellazione di un profilo ancora usato. I profili iniziali Interno ed Esterno possono essere modificati o rimossi se non assegnati.

Le restrizioni di menu sono per utente ed edizione: `user_category_settings` abilita la modalità limitata e `user_category_permissions` elenca le categorie permesse. In assenza di una modalità limitata l'utente vede tutte le categorie; gli amministratori vedono sempre il menu completo. Menu e creazione ordine applicano entrambi il controllo.

Per garantire precisione contabile al centesimo, tutti gli importi monetari sono salvati come `NUMERIC(10, 2)`. I prezzi unitari e i flag di categoria vengono copiati nelle righe d'ordine al momento della vendita per preservare l'integrità storica in caso di modifiche future al listino.

### 2.1 Modalità d’ordine e campi condizionali

`order_modes` definisce le modalità della singola edizione e i flag `requires_table`, `requires_customer`, `requires_covers` e `requires_pager`. `user_order_modes` associa modalità abilitate e predefinita a ciascun utente per edizione; un indice parziale garantisce una sola modalità predefinita. Il menu consegna al client solo le modalità attive assegnate alla sessione autenticata e la creazione ordine verifica nuovamente l'associazione lato server.

Gli ordini registrano `order_mode_id`, lo snapshot `order_mode_name` e `pickup_code`. Tavolo e cliente sono nullable perché non richiesti in tutte le modalità; `covers` è intero con default `0` e vincolo `>= 0`. Il cercapersone è memorizzato come testo di sole cifre (1-12) per conservare eventuali zeri iniziali. Ordini e modalità sono collegati anche tramite `event_id`, così il riferimento non può attraversare edizioni; una modalità usata nello storico è disattivabile ma non eliminabile.

La configurazione delle modalità è disponibile all’admin per sagra; l’assegnazione agli operatori è gestita nella scheda Utenti. Le modalità copiate nella creazione di una nuova edizione mantengono anche i permessi e la modalità predefinita dei singoli utenti.

```sql
-- 1. Sessioni / Serate della Sagra
CREATE TABLE events (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL, -- es. "Venerdì 14 Agosto - Cena"
    is_active BOOLEAN DEFAULT FALSE,
    opened_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    closed_at TIMESTAMP WITH TIME ZONE
);

-- 2. Utenti / Operatori
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    pin_code VARCHAR(4) NOT NULL, -- PIN rapido 4 cifre
    role VARCHAR(20) NOT NULL CHECK (role IN ('ADMIN', 'OPERATOR', 'KITCHEN')),
    is_active BOOLEAN DEFAULT TRUE
);

-- 3. Reparti e Stampanti LAN
CREATE TABLE departments (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL, -- es. "Cucina", "Griglia", "Bar"
    printer_ip VARCHAR(15) NOT NULL, -- es. "192.168.1.201"
    printer_port INTEGER DEFAULT 9100,
    print_covers BOOLEAN DEFAULT FALSE -- TRUE per Bar/Sala (per preparare i bicchieri)
);

-- 4. Categorie Menu
CREATE TABLE categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    color_hex VARCHAR(7) DEFAULT '#3B82F6',
    sort_order INTEGER DEFAULT 0,
    is_beverage BOOLEAN DEFAULT FALSE -- Flag fondamentale per "OMAGGIO BERE"
);

-- 5. Prodotti e Giacenze
CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    category_id INTEGER REFERENCES categories(id) ON DELETE RESTRICT,
    department_id INTEGER REFERENCES departments(id) ON DELETE RESTRICT,
    name VARCHAR(100) NOT NULL,
    price NUMERIC(10, 2) NOT NULL,
    track_stock BOOLEAN DEFAULT FALSE,
    stock_qty INTEGER DEFAULT 0, -- Porzioni disponibili
    variation_required BOOLEAN NOT NULL DEFAULT FALSE, -- Obbligo configurabile per singolo articolo
    is_active BOOLEAN DEFAULT TRUE
);

-- 6. Variazioni associate agli articoli
CREATE TABLE product_variations (
    id SERIAL PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    name VARCHAR(150) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_product_variations_name ON product_variations (product_id, lower(btrim(name)));

-- 7. Testata Ordini
CREATE TABLE orders (
    id SERIAL PRIMARY KEY,
    event_id INTEGER REFERENCES events(id) NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL, -- L'ordine di test viene rimosso cancellando l'utente
    order_mode_id INTEGER NOT NULL,
    order_mode_name VARCHAR(50) NOT NULL, -- Snapshot della modalità al momento dell'ordine
    pickup_code VARCHAR(12), -- Codice cercapersone numerico, con zeri iniziali preservati
    daily_number INTEGER NOT NULL, -- Progressivo giornaliero (#1, #2...)
    table_number VARCHAR(20), -- Obbligatorio solo quando la modalità lo richiede
    customer_name VARCHAR(80), -- Obbligatorio solo quando la modalità lo richiede
    covers INTEGER NOT NULL DEFAULT 0 CHECK (covers >= 0),

    -- Gestione Economica e Sconti
    gross_total NUMERIC(10, 2) NOT NULL, -- Totale lordo prima degli sconti
    discount_type VARCHAR(20) NOT NULL DEFAULT 'NONE' 
        CHECK (discount_type IN ('NONE', 'FREE_DRINKS', 'FREE_ALL', 'PERCENTAGE')),
    discount_percentage NUMERIC(5, 2) DEFAULT 0, -- Valorizzato se discount_type = 'PERCENTAGE'
    discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0, -- Valore assoluto scontato in €
    discount_reason VARCHAR(100), -- es. "Staff", "Musicisti"
    net_total NUMERIC(10, 2) NOT NULL, -- Totale effettivo dovuto (gross_total - discount_amount)

    -- Stato e Pagamento
    payment_method VARCHAR(20) CHECK (payment_method IN ('CASH', 'POS', 'UNPAID')),
    status VARCHAR(20) NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'COMPLETED', 'CANCELLED')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 8. Righe Dettaglio Ordine
CREATE TABLE order_items (
    id SERIAL PRIMARY KEY,
    order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER REFERENCES products(id) NOT NULL,
    department_id INTEGER REFERENCES departments(id) NOT NULL,
    product_name VARCHAR(100) NOT NULL, -- Snapshot del nome
    unit_price NUMERIC(10, 2) NOT NULL, -- Snapshot del prezzo
    quantity INTEGER NOT NULL,
    is_beverage BOOLEAN NOT NULL DEFAULT FALSE, -- Snapshot per ricalcoli report
    variation_id INTEGER REFERENCES product_variations(id) ON DELETE RESTRICT,
    kds_status VARCHAR(20) DEFAULT 'PENDING' CHECK (kds_status IN ('PENDING', 'DONE'))
);

-- 9. Coda e Log di Stampa (per Ristampe e Audit)
CREATE TABLE print_jobs (
    id SERIAL PRIMARY KEY,
    order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
    department_id INTEGER REFERENCES departments(id), -- NULL se scontrino riepilogativo
    payload_text TEXT NOT NULL,
    status VARCHAR(20) DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PRINTED', 'FAILED')),
    is_reprint BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indici per velocizzare le query di reportistica e storico operatore
CREATE INDEX idx_orders_event_user ON orders(event_id, user_id);
CREATE INDEX idx_orders_created_at ON orders(created_at);
CREATE INDEX idx_order_items_order_id ON order_items(order_id);
CREATE INDEX idx_order_items_variation_id ON order_items(variation_id);
```

> Usa il codice con cautela.

## 3. Logica Critica Lato Backend (Node.js)

### 3.1 Transazione di Creazione Ordine, Calcolo Sconti e Scalo Giacenze

La conferma di un ordine viene eseguita in un'unica transazione PostgreSQL (`BEGIN ... COMMIT`). Per evitare race condition sulle ultime porzioni disponibili tra cassa fissa e camerieri, si utilizza il blocco a livello di riga `SELECT ... FOR UPDATE`.

**Algoritmo di calcolo sconti (eseguito lato Server):**

1. Si calcola il `gross_total` sommando `unit_price * quantity` di tutte le righe.
2. Si calcola `beverage_total` sommando solo le righe appartenenti a categorie con `is_beverage = TRUE`.
3. In base al `discount_type` ricevuto:
   - `NONE`: `discount_amount = 0`
   - `FREE_DRINKS`: `discount_amount = beverage_total`
   - `FREE_ALL`: `discount_amount = gross_total`
   - `PERCENTAGE`: `discount_amount = ROUND(gross_total * (discount_percentage / 100), 2)`
4. `net_total = gross_total - discount_amount`.

```typescript
await db.query('BEGIN');
try {
  // 1. Verifica e blocco giacenze prodotti coinvolti
  for (const item of payload.items) {
    const res = await db.query(
      'SELECT stock_qty, track_stock, price, name FROM products WHERE id = $1 FOR UPDATE',
      [item.productId]
    );
    const prod = res.rows[0];
    if (prod.track_stock && prod.stock_qty < item.quantity) {
      throw new Error(`Giacenza insufficiente per ${prod.name}`);
    }
    if (prod.track_stock) {
      await db.query('UPDATE products SET stock_qty = stock_qty - $1 WHERE id = $2', [item.quantity, item.productId]);
    }
  }

  // 2. Calcolo numero progressivo serata e inserimento Ordine + Righe
  // ... (INSERT INTO orders ... RETURNING id, daily_number)

  // 3. Generazione job di stampa raggruppati per department_id
  // ... (INSERT INTO print_jobs ...)

  await db.query('COMMIT');

  // 4. Emissione eventi WebSocket e avvio stampa asincrona
  io.emit('stock:updated', updatedProducts);
  io.emit('order:created', newOrder);
  printSpooler.processQueue(); // Invia pacchetti TCP alle stampanti LAN

} catch (err) {
  await db.query('ROLLBACK');
  throw err;
}
```

### 3.2 Servizio di Stampa Termica LAN (Hardware Custom - ESC/POS)
Il backend comunica direttamente con le stampanti termiche **Custom** (es. serie Kube, Q3X, TL80) tramite socket TCP grezzo (`net` di Node.js) sulla porta `9100`, utilizzando il set di comandi **ESC/POS** in emulazione nativa Custom.

* **Prerequisiti Hardware Custom:** Verificare tramite scontrino di autotest (accensione con tasto `FEED` premuto) che l'emulazione sia impostata su `ESC/POS`, che il DHCP sia disabilitato (IP statico assegnato) e che la velocità di stampa sia adeguata alla carta termica utilizzata.
* **Accorgimenti Specifici:**
  * Inserimento di 4 avanzamenti riga (`\n\n\n\n`) prima del comando di taglio per allineare correttamente il testo alla lama della taglierina Custom.
  * Supporto al cicalino interno (buzzer) per segnalare acusticamente l'arrivo della comanda in cucina e al bar.

```typescript
import net from 'net';
import iconv from 'iconv-lite';

const ESC = '\x1B';
const GS = '\x1D';
const CMD = {
  INIT: `${ESC}@`,
  CODEPAGE_CP858: `${ESC}t\x13`, // Codepage 19 (CP858) per € e accenti su firmware Custom
  ALIGN_CENTER: `${ESC}a\x01`,
  ALIGN_LEFT: `${ESC}a\x00`,
  BOLD_ON: `${ESC}E\x01`,
  BOLD_OFF: `${ESC}E\x00`,
  DOUBLE_SIZE: `${GS}!\x11`,      // Doppia altezza e doppia larghezza
  NORMAL_SIZE: `${GS}!\x00`,
  BEEP: `${ESC}B\x03\x02`,        // 3 bip brevi (su modelli Custom dotati di buzzer)
  FEED_AND_CUT: `\n\n\n\n${GS}V\x42\x00` // Avanzamento carta + taglio parziale Custom
};

### 3.3 Template Ticket ESC/POS (80mm - 48 caratteri per riga)

**Esempio Ticket Reparto (Bar / Cucina):**

```text
================================================
[CARATTERE DOPPIO]
TAVOLO: 14
CLIENTE: MARCO ROSSI
COPERTI: 4
[CARATTERE NORMALE]
------------------------------------------------
Ordine #104 | Op: Giulia | 20:15
------------------------------------------------
[CARATTERE DOPPIO]
2x Acqua Naturale 1L
3x Birra Media
1x Coca Cola
   >> VARIAZIONE: Fuori frigo
[CARATTERE NORMALE]
================================================
```

> Usa il codice con cautela.

**Esempio Scontrino Riepilogativo Cassa / Cliente (con Sconto):**

```text
================================================
           SAGRA PAESANA - RIEPILOGO
================================================
Tavolo: 14 - Cliente: MARCO ROSSI (Coperti: 4)
Ordine #104 | Op: Giulia | 20:15
------------------------------------------------
2x Tagliatelle al Ragu'                  16,00 EUR
2x Grigliata Mista                       24,00 EUR
3x Birra Media                           12,00 EUR
2x Acqua Naturale 1L                      3,00 EUR
------------------------------------------------
TOTALE LORDO:                            55,00 EUR
SCONTO: OMAGGIO BERE                    -15,00 EUR
(Motivo: Staff / Musicisti)
------------------------------------------------
[CARATTERE DOPPIO]
TOTALE PAGATO: 40,00 EUR
[CARATTERE NORMALE]
Metodo: CONTANTI
================================================
```

> Usa il codice con cautela.

## 4. Specifiche API REST e WebSocket

### 4.1 Endpoint REST Principali

| Metodo | Endpoint | Ruolo | Descrizione |
|---|---|---|---|
| POST | `/api/auth/login` | Tutti | Login tramite `{ userId, pin }`. Restituisce JWT o token sessione. |
| GET | `/api/menu` | Operatore | Restituisce categorie, reparti, prodotti, giacenze e sole modalità abilitate per l’utente autenticato nell’edizione attiva, inclusa quella predefinita. |
| POST | `/api/orders` | Operatore | Verifica modalità assegnata e campi richiesti, crea l’ordine, applica sconti, scala giacenze e accoda stampe. |
| GET | `/api/orders/my` | Operatore | Storico e righe articolo (variazione e classificazione bevanda) dell'operatore ricavato dalla sessione Bearer, limitato all'evento attivo; non accetta un `userId` fornito dal client. |
| POST | `/api/orders/:id/reprint` | Operatore | Verifica proprietà e sagra attiva, registra una ristampa per ogni ticket di reparto e lo invia con dicitura `*** RISTAMPA ***`; gli esiti sono tracciati in `print_jobs.is_reprint`. |
| PATCH | `/api/products/:id/stock` | Admin | Rifornimento rapido giacenze durante la serata (+10, +20 porzioni). |
| GET | `/api/admin/menu` | Admin | Elenca categorie, reparti e tutti gli articoli, inclusi quelli nascosti. Richiede sessione admin. |
| POST | `/api/admin/products` | Admin | Crea un articolo con prezzo, categoria, reparto, giacenza, variazioni e visibilità; `variation_required` rende obbligatoria la scelta di una variazione attiva. |
| PUT | `/api/admin/products/:id` | Admin | Modifica un articolo; la disattivazione lo nasconde senza cancellarlo dallo storico. |
| GET / POST / PUT / DELETE | `/api/admin/printers[/:id]` | Admin | Gestisce le stampanti LAN e il profilo assegnato; impedisce di disattivare o cancellare una stampante usata da reparti attivi. |
| GET / POST / PUT / DELETE | `/api/admin/print-profiles[/:id]` | Admin | Elenca, crea, modifica ed elimina profili per edizione; rifiuta l'eliminazione quando il profilo è assegnato a una stampante. |
| GET / PUT | `/api/admin/users/:id/categories` | Admin | Legge e aggiorna le categorie abilitate per l'utente nell'edizione indicata; categorie e utenti di altre edizioni non sono associabili. |
| GET / PUT | `/api/admin/users/:id/order-modes` | Admin | Legge e aggiorna modalità consentite e predefinita per l’utente nell’edizione selezionata. |
| GET / POST / PUT / DELETE | `/api/admin/order-modes[/:id]` | Admin | Gestisce modalità e campi richiesti per l’edizione; impedisce di eliminare una modalità presente nello storico. |
| POST | `/api/admin/printers/:id/test` | Admin | Invia un ticket di prova ESC/POS alla stampante dell'edizione selezionata e segnala eventuali errori di connessione. |
| POST / PUT | `/api/admin/departments[/:id]` | Admin | Crea o modifica reparto, associandolo a `printer_id` e scegliendo la stampa coperti. |
| GET | `/api/admin/users` | Admin | Elenca utenti e tipologie senza esporre i PIN. |
| POST / PUT / DELETE | `/api/admin/users[/:id]` | Admin | Crea, modifica (PIN opzionale), disattiva o cancella un utente. La cancellazione rimuove anche i relativi ordini di test (`ON DELETE CASCADE`). |
| GET | `/api/admin/reports/meta` | Admin | Restituisce sagre/edizioni, operatori e stampanti disponibili per i filtri/report. |
| GET | `/api/admin/reports/summary` | Admin | Calcola KPI, pagamenti, sconti, venduto per articolo/variazione, stock e riepilogo operatori. Query: `?eventId=1&userIds=2,5,8&from=...&to=...`. Esclude ordini annullati; `UNPAID` è separato dagli incassi. |
| POST | `/api/admin/reports/print` | Admin | Invia alla stampante selezionata i report `TOTALS` o `SHIFT`, usando gli stessi filtri della dashboard. |
| GET | `/api/admin/events` | Admin | Elenca sagre/edizioni e indica quella attiva. |
| POST | `/api/admin/events` | Admin | Crea un'edizione vuota oppure, con `copyConfiguration: true` e `copyFromEventId`, duplica categorie, articoli, variazioni, reparti, stampanti e profili stampa azzerando le giacenze. |
| PUT | `/api/admin/events/:id/activate` | Admin | Attiva l'edizione selezionata e disattiva la precedente in una transazione. |
| DELETE | `/api/admin/events/:id` | Admin | Elimina edizione non attiva, ordini e configurazione. Impedisce di eliminare la sagra attiva o l'ultima rimasta. |

### 4.2 Eventi WebSocket (Socket.io)

- `stock:updated` (Server -> Client): Aggiorna istantaneamente il badge delle porzioni rimaste su tutti i tablet connessi.
- `order:created` (Server -> KDS / Admin): Invia il nuovo ordine ai monitor cucina e aggiorna la dashboard statistiche live.
- `print:failed` (Server -> Client): Avvisa immediatamente il tablet o la cassa centrale se una stampante LAN è offline o ha finito la carta, permettendo la ristampa immediata.
- `menu:updated` (Server -> Client): Richiede ai palmari connessi di ricaricare il menu dopo una modifica admin.

### CSV listino e configurazione stampanti

Il listino si esporta/importa dal pannello Articoli in CSV UTF-8 con BOM. Le colonne sono `id_articolo,nome,prezzo,categoria,reparto,attivo,gestisci_giacenza,giacenza,variazione_obbligatoria,variazioni_json`; categoria e reparto sono risolti per nome. L'ID aiuta ad aggiornare lo stesso articolo, mentre se non esiste si abbina per nome e categoria oppure si crea un nuovo articolo. `variazione_obbligatoria` è un booleano per articolo e vale falso se assente nei CSV precedenti; le variazioni sono un array JSON serializzato in una cella CSV. Non è possibile attivare l'obbligo senza almeno una variazione attiva.

Categorie, reparti e stampanti hanno esportazioni CSV distinte. Per un ripristino completo si configurano prima le categorie, stampanti e reparti, quindi si importa il listino; l'import CSV attualmente è previsto per gli articoli.

### Isolamento sagre ed edizioni

`events` rappresenta l'anagrafica delle sagre/edizioni e mantiene un solo record con `is_active=TRUE`. `printers`, `departments`, `categories` e `products` hanno `event_id`; vincoli univoci e FK composite impediscono di assegnare un articolo a categorie/reparti di un'altra edizione. `order_items.event_id` è vincolato sia all'ordine sia al prodotto/reparto della stessa edizione. Gli utenti restano condivisi. Il menu operatore e la creazione ordini usano sempre l'edizione attiva; la dashboard statistiche filtra una singola edizione.

Le variazioni sono record in `product_variations`, esposti dall'API come oggetti con ID e nome; `products.variation_required` controlla se la scelta è obbligatoria per quello specifico articolo. Il menu operatore espone il flag e solo le variazioni attive. Il client apre il selettore prima dell'inserimento nel carrello e impedisce l'invio di righe obbligatorie senza variazione; `orderService` ripete la validazione lato server, verificando che la variazione appartenga all'articolo e sia attiva. Le righe d'ordine salvano `variation_id`, che supporta le statistiche per variazione. I dati iniziali si creano direttamente da `init.sql`, che reinizializza il database e inserisce i seed.

La dashboard statistiche riceve dal report API le righe venduto separate per variazione. Il frontend le aggrega per articolo come visualizzazione predefinita; il flag **Mostra dettaglio variazioni** visualizza invece le righe separate. L'esportazione produce un file Excel `.xlsx` con i filtri correnti e due fogli: **Articoli**, con il totale coperti, una riga di totale articolo seguita dalle righe delle variazioni vendute, e **Operatori**, con numero ordini, coperti, lordo, sconti/omaggi, contanti, POS, totale incassato e non pagato. L'API `GET /api/admin/reports/summary` restituisce per operatore anche coperti e valore lordo.

Nel carrello, quando si assegna una variazione a una riga con quantità superiore a uno, il client propone di spostare l'intera quantità oppure una sola unità. L'azione singola mantiene la quantità residua sulla riga originale; le righe con lo stesso articolo e la stessa variazione vengono accorpate. Con quantità pari a uno la variazione viene applicata direttamente.

## 5. Architettura Frontend (React Browser-First)

### 5.1 Struttura delle Viste (Routing)

- `/login`: Griglia pulsanti con i nomi degli operatori attivi + tastierino numerico PIN a 4 cifre.
- `/pos` (Vista Operatore / Cassa Fissa):
  - Header ordine: selezione delle modalità permesse all’utente; visualizza e richiede solo i campi previsti, incluso il cercapersone con tastierino numerico. Tavolo richiede tavolo/cliente/coperti (default `0` ammesso); Banco non richiede dati aggiuntivi; Asporto richiede il codice numerico cercapersone.
  - Per Tavolo il focus iniziale va a Tavolo; **Invio/OK** sposta il focus su Cliente e Coperti.
  - Corpo centrale: Tab categorie colorate + griglia pulsanti prodotti touch-friendly.
  - Pannello Carrello PC: altezza vincolata al viewport; la lista righe scorre internamente e sconti, pagamento, totale e conferma restano visibili. Su tablet/smartphone il carrello mantiene il drawer scorrevole.
  - Pannello Carrello: assegnazione variazioni per porzione, selettore Sconto / Omaggio richiudibile e pulsante "Conferma e Stampa".
- `/my-orders` (Storico Operatore): Storico statico degli ordini della sagra attiva, tavolo e cliente in evidenza, riepilogo cumulativo e ristampa dei ticket di reparto; "Aggiungi al Tavolo" è futuro e precompilerà tavolo, cliente e coperti.
- `/kds/:departmentId` (Monitor Reparto): Schermata a colonne per cucina/bar con timer di attesa e tocco singolo per completare i piatti.
- `/admin/*` (Pannello Amministratore):
  - Gestione Menu, Giacenze Live, Stampanti, Utenti, modalità d’ordine per edizione, requisiti dei campi, assegnazioni e modalità predefinita per operatore.
  - La gestione degli articoli permette creazione, modifica, ricerca e nascondi/riattiva; richiede una sessione admin generata dal login PIN.
  - Dashboard Report: Checkbox multi-selezione operatori, filtri orari, tabelle venduto per articolo e pulsanti di stampa diretta su rotolo 80mm.

### 5.2 Ottimizzazioni Browser Mobile (Android & iPad) e Resilienza

- **Resilienza Offline (Zustand Persist):** Lo stato dell'ordine in corso viene salvato su `localStorage`. In caso di micro-disconnessioni Wi-Fi tra i tavoli, i dati restano intatti e l'invio viene ritentato automaticamente.
- **Compatibilità Safari (iPad) e Chrome (Android):**
  - Meta tag `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">` per evitare zoom accidentali durante i tocchi rapidi sui piatti.
  - Campi input con `font-size >= 16px` (`text-base` Tailwind) per impedire lo zoom automatico della tastiera virtuale su iPadOS.

## 6. Configurazione Infrastrutturale (Server Windows 10 + Browser Tablet)

### 6.1 Server Centrale e Cassa Fissa (PC Windows 10)

- **Erogazione Unificata:** Il backend Node.js serve direttamente i file statici compilati del frontend React (`dist/`) sulla porta TCP 3000, gestendo sulla stessa porta sia le API REST sia le connessioni WebSocket.
- **Continuità di Servizio:** Il processo Node.js viene registrato come servizio di sistema tramite PM2 (`pm2-windows-startup`) con avvio automatico al boot di Windows, evitando chiusure accidentali del terminale. Il servizio PostgreSQL è impostato su "Avvio Automatico".
- **Rete e Sicurezza Windows 10:**
  - Scheda di rete impostata su profilo Privato con IP statico (es. `192.168.1.100`).
  - Regola in entrata su Windows Defender Firewall per consentire connessioni TCP sulla porta 3000 nella rete locale.
  - Sospensione, ibernazione e spegnimento schermo di Windows completamente disattivate su alimentazione a rete.
- **Backup Automatico:** Task pianificato (Utilità di pianificazione di Windows) che esegue `pg_dump` ogni 15 minuti salvando il file `.sql` su una chiavetta USB esterna.

### 6.2 Accesso Client (Tablet Android, iPad e Cassa Fissa)

- **Cassa Fissa (PC Windows 10):** Accesso locale tramite browser in modalità Kiosk a schermo intero (`chrome.exe --kiosk http://localhost:3000`).
- **Camerieri (Tablet Android / iPad):** Accesso diretto tramite qualsiasi browser preinstallato (Chrome / Safari) digitando o scansionando il QR Code con l'URL `http://192.168.1.100:3000` (con possibilità di salvarlo sulla schermata Home tramite "Aggiungi a schermata Home" per nascondere la barra degli indirizzi).
