# AI_CONTEXT.md - Linee Guida di Sviluppo "Sagra POS"

Questo file fornisce il contesto architetturale, funzionale e tecnico del progetto per assistere l'IA nei futuri sviluppi. **Seguire rigorosamente queste specifiche prima di generare o modificare codice.**

---

## 1. Panoramica e Infrastruttura
* **Scopo:** Gestionale per sagre ed eventi gastronomici ottimizzato per presa ordini al tavolo tramite tablet (Android/iPad) via browser e cassa fissa.
* **Ambiente di Produzione:** PC **Windows 10** che funge contemporaneamente da server locale (Node.js + PostgreSQL) e da postazione cassa fissa (browser in modalità Kiosk).
* **Architettura Offline-First (LAN):** Nessuna dipendenza da servizi cloud esterni. Il backend Node.js serve i file statici compilati del frontend React (`client/dist`) sulla stessa porta HTTP/WebSocket (`3000`).
* **Hardware di Stampa:** Stampanti termiche **Custom** (serie Kube/Q3X/TL80) collegate in LAN via TCP/IP sulla porta `9100`, pilotate tramite buffer binari grezzi **ESC/POS** (`net.Socket`).

---

## 2. Stack Tecnologico Vincolato
* **Frontend (`client/`):** React 18+, TypeScript, Vite, Tailwind CSS v4 (`@tailwindcss/vite`), Zustand (con `persist` su `localStorage`), `socket.io-client`, `lucide-react`.
* **Backend (`server/`):** Node.js (LTS), Express, TypeScript, Socket.io, `pg` (node-postgres nativo, NO Prisma/ORM pesanti), `iconv-lite` (encoding `cp858` per simbolo `€` e accenti italiani).
* **Database:** PostgreSQL 15+ (importi monetari sempre in `NUMERIC(10, 2)`).

---

## 3. Regole di Business Critiche (Non Violare)
1. **Dati Obbligatori Ordine:** Ogni ordine deve avere `table_number`, `customer_name` e `covers` (coperti). Il campo `covers` serve operativamente al reparto Bar/Sala per preparare il numero esatto di bicchieri e posate (stampato in grande se `departments.print_covers = TRUE`).
2. **Gestione Sconti e Omaggi:**
   * `NONE`: Nessuno sconto.
   * `FREE_DRINKS`: Sconto 100% **solo** sugli articoli con `categories.is_beverage = TRUE`.
   * `FREE_ALL`: Sconto 100% sull'intero ordine (`net_total = 0.00`).
   * `PERCENTAGE`: Sconto percentuale (`1-100%`) sul totale lordo.
   * *Regola magazzino:* Gli omaggi e gli sconti **scalano comunque le giacenze** (`products.stock_qty`).
   * *Sicurezza:* Il calcolo esatto di `gross_total`, `discount_amount` e `net_total` viene sempre ricalcolato e validato lato backend dentro la transazione SQL.
3. **Concorrenza Giacenze:** La conferma ordine in `server/src/services/orderService.ts` usa transazioni ACID (`BEGIN ... COMMIT`) con row-level locking (`SELECT ... FOR UPDATE OF p`) per impedire giacenze negative in caso di ordini simultanei.
4. **Specifiche Stampanti Custom:** I ticket ESC/POS devono includere codepage `CP858` (`ESC t 19`), cicalino opzionale (`ESC B`) e 4 righe vuote prima del taglio parziale (`\n\n\n\n GS V 66 0`).
5. **UX Mobile Tablet (iPad/Android):** Gli `<input>` devono mantenere `font-size >= 16px` (`text-base` Tailwind) per evitare lo zoom automatico di Safari su iPadOS.

---

## 4. Mappa dei File Attuali
* `server/src/db/init.sql`: Schema SQL multi-sagra: `events` identifica sagre/edizioni; stampanti, profili, reparti, categorie e prodotti sono per `event_id`, con FK composite per impedire riferimenti tra edizioni. Le tabelle `user_category_settings` e `user_category_permissions` applicano categorie permesse per utente/edizione. Variazioni restano collegate agli articoli e le righe ordine includono `event_id`.
* `server/src/db/index.ts`: Pool di connessione PostgreSQL (`pg`) con caricamento esplicito di `server/.env` (porta container `5435` / `5432`).
* `server/src/services/customPrinter.ts`: Driver TCP ESC/POS per stampanti Custom (codepage `CP858`, buzzer, taglio parziale).
* `server/src/services/orderService.ts`: Transazione creazione ordine, calcolo sconti, split comande per reparto e invio stampe.
* `server/src/server.ts`: Server Express 5 + Socket.io (`GET /api/users`, `POST /api/auth/login`, menu della sagra attiva, API admin sagre/edizioni, articoli/reparti/stampanti/utenti/statistiche, `GET /api/orders/my`, `POST /api/orders`) + erogazione statica `client/dist` (`/{*splat}`).
* `client/src/store/useOrderStore.ts`: Stato globale sessione utente, modalità display PC/tablet persistita sul dispositivo, ordine in corso persistente su `localStorage` e calcolo totali/sconti client-side.
* `client/src/components/LoginView.tsx`: Selezione profilo, scelta layout PC/tablet e tastierino PIN a 4 cifre con invio automatico.
* `client/src/components/TableHeader.tsx`: Input tavolo, cliente e contatore coperti (bicchieri).
* `client/src/components/CartSidebar.tsx`: Riepilogo ordine, variazioni per riga/porzione, sconti richiudibili su tablet, metodo pagamento e invio.
* `client/src/components/PosView.tsx`: Vista POS PC o tablet/smartphone con categorie, griglia prodotti touch e carrello laterale oppure drawer inferiore.
* `client/src/components/HistoryView.tsx`: Vista "I Miei Ordini" filtrata per operatore loggato.
* `client/src/components/AdminProductsView.tsx`: Gestione admin per edizione di categorie, reparti e articoli: creazione/modifica, ricerca, visibilità, giacenze e variazioni selezionabili nel carrello.
* `client/src/components/AdminUsersView.tsx`: Gestione admin degli utenti, PIN, ruoli, attivazione e cancellazione.
* `client/src/components/AdminPrintersView.tsx`: Schede Stampanti e Profili stampa, CRUD LAN e profili nominati associabili a una stampante, export CSV e intestazione/piè di pagina configurabili.
* `client/src/components/AdminEventsView.tsx`: Creazione di nuove edizioni da una sagra sorgente, selezione per la gestione e attivazione del menu visibile agli operatori.
* `client/src/App.tsx`: Instrada i profili `ADMIN` in un pannello di configurazione dedicato (Articoli, Stampanti, Utenti, Statistiche), senza viste Cassa o Storico; mantiene la navigazione POS per gli operatori.

---

## 5. Roadmap Funzionalità Rimanenti (Da Sviluppare)
1. ~~**Autenticazione Operatori (`/login`):**~~ *(Completato in v0.2.0)*
2. **Azioni Avanzate Storico Operatore (`HistoryView.tsx`):**
   * Ristampa comanda (`POST /api/orders/:id/reprint` con dicitura `*** RISTAMPA ***`).
   * Funzione "Aggiungi al Tavolo" (precompila tavolo e cliente nel carrello partendo da un ordine esistente).
   * Riepilogo contante nel borsello a fine turno per l'operatore loggato.
3. **Dashboard Admin e Reportistica (`/admin` - visibile se `userRole === 'ADMIN'`):**
   * Filtri combinabili per evento/fascia oraria e selezione multipla operatori (checkbox).
   * Dashboard KPI per serata, fascia temporale e selezione multipla operatori; dettaglio pagamenti, sconti, venduto per articolo/variazione e giacenze (`GET /api/admin/reports/summary`).
   * Stampa su rotolo 80mm Custom dei report **Totali Attuali** e **Chiusura Turno Operatore/i** (`POST /api/admin/reports/print`).
   * ~~Gestione articoli del menu~~ *(implementata: `AdminProductsView.tsx`, API `/api/admin/products`)*.
   * Rifornimento giacenze live (`PATCH /api/products/:id/stock`) e apertura/chiusura serata.
4. **KDS Reparto (`/kds/:departmentId`):** Monitor web opzionale per cucina/bar.

