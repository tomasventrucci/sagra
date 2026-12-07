# AI_CONTEXT.md - Linee Guida di Sviluppo "Sagra POS"

Questo file fornisce il contesto architetturale, funzionale e tecnico del progetto per assistere l'IA nei futuri sviluppi. **Seguire rigorosamente queste specifiche prima di generare o modificare codice.**

---

## 1. Panoramica e Infrastruttura
* **Scopo:** Gestionale per sagre ed eventi gastronomici ottimizzato per presa ordini al tavolo tramite tablet (Android/iPad) via browser e cassa fissa.
* **Ambiente di Produzione:** PC **Windows 10** che funge contemporaneamente da server locale (Node.js + PostgreSQL) e da postazione cassa fissa (browser in modalità Kiosk).
* **Architettura Offline-First (LAN):** Nessuna dipendenza da servizi cloud esterni. Il backend Node.js serve i file statici compilati del frontend React (`client/dist`) sulla stessa porta HTTP/WebSocket (`3000`).
* **Hardware di Stampa:** Stampanti termiche **Sewoo SLK-TS100** e **Sewoo LK-T32EB** collegate in LAN via TCP/IP; il backend usa driver ESC/POS selezionati per marca e modello e un trasporto TCP separato.

---

## 2. Stack Tecnologico Vincolato
* **Frontend (`client/`):** React 18+, TypeScript, Vite, Tailwind CSS v4 (`@tailwindcss/vite`), Zustand (con `persist` su `localStorage`), `socket.io-client`, `lucide-react`.
* **Backend (`server/`):** Node.js (LTS), Express, TypeScript, Socket.io, `pg` (node-postgres nativo, NO Prisma/ORM pesanti), `iconv-lite` (encoding `cp858` per simbolo `€` e accenti italiani).
* **Database:** PostgreSQL 15+ (importi monetari sempre in `NUMERIC(10, 2)`).

---

## 3. Regole di Business Critiche (Non Violare)
1. **Modalità e dati ordine:** Ogni ordine usa una modalità attiva nell’edizione e assegnata all’operatore. Tavolo, cliente, coperti e cercapersone sono validati in base alla modalità; `covers` ammette zero e il cercapersone accetta solo 1-12 cifre. Se una modalità richiede i coperti e il valore è zero, il POS chiede conferma esplicita: annullando si mantiene modificabile il carrello; confermando si procede con l'ordine.
2. **Gestione Sconti e Omaggi:**
   * `NONE`: Nessuno sconto.
   * `FREE_DRINKS`: Sconto 100% **solo** sugli articoli con `categories.is_beverage = TRUE`.
   * `FREE_ALL`: Sconto 100% sull'intero ordine (`net_total = 0.00`).
   * `PERCENTAGE`: Sconto percentuale (`1-100%`) sul totale lordo.
   * *Regola magazzino:* Gli omaggi e gli sconti **scalano comunque le giacenze** (`products.stock_qty`).
   * *Sicurezza:* Il calcolo esatto di `gross_total`, `discount_amount` e `net_total` viene sempre ricalcolato e validato lato backend dentro la transazione SQL.
3. **Concorrenza Giacenze:** La conferma ordine in `server/src/services/orderService.ts` usa transazioni ACID (`BEGIN ... COMMIT`) con row-level locking (`SELECT ... FOR UPDATE OF p`) per impedire giacenze negative in caso di ordini simultanei.
4. **Stampa multi-modello:** la logica ordine crea documenti ticket strutturati e non contiene comandi ESC/POS. `printerService.ts` seleziona il driver da marca/modello e converte il documento in byte; il trasporto TCP resta separato. Ogni profilo distingue layout di comanda interna e riepilogo cliente; quest'ultimo mostra Tavolo e Coperti sulla stessa riga, eventuali sconti/omaggi e il solo totale pagato. La modalità d’ordine sceglie la stampante del riepilogo e, facoltativamente, quale comanda di reparto sostituire.
5. **Stato stampanti LAN:** il server interroga le stampanti attive della sagra attiva ogni 30 secondi con `DLE EOT 1–4`; dopo creazione/modifica controlla immediatamente solo la stampante salvata e attende l'esito prima di rispondere, notificando eventuali errori anche se già presenti. Polling e stampe sono serializzati per endpoint IP/porta. `/api/printers/status` restituisce lo snapshot all'utente autenticato. Admin e operatori ricevono popup con nome configurato e IP al login, ai cambi di stato e ai problemi rilevati durante un controllo di configurazione. Gli stati carta vanno interpretati insieme a quello del coperchio: sulle due unità testate l'apertura del coperchio faceva risultare anche il sensore carta come assente.
   * Verifiche LAN: Sewoo SLK-TS100 `192.168.1.192` e LK-T32EB `192.168.1.194` rispondono a `DLE EOT 1–4`; coperchio aperto → offline/coperchio aperto; richiuso → stato normale. La SLK-TS100 ha inviato ASB spontaneo dopo `GS a 0E`; test concluso con `GS a 00`. Il monitor attuale usa polling e non lascia ASB abilitato.
6. **UX Mobile Tablet (iPad/Android):** Gli `<input>` devono mantenere `font-size >= 16px` (`text-base` Tailwind) per evitare lo zoom automatico di Safari su iPadOS.
7. **Calcolo resto per utente:** `users.cash_change_enabled` abilita per il singolo operatore il popup di incasso contanti: viene mostrato solo su pagamento CASH e totale positivo, dopo il click su Conferma e stampa. Ricevuto/resto sono temporanei; il server valida in centesimi che il contante copra il netto, senza conservarlo o stamparlo. POS e Annulla non avviano il flusso di stampa.

---

## 4. Mappa dei File Attuali
* `server/src/db/init.sql`: Schema SQL multi-sagra: `events` identifica sagre/edizioni; stampanti, profili, reparti, categorie, prodotti e modalità d’ordine sono per `event_id`. Le modalità possono configurare stampante del riepilogo e reparto eventualmente sostituito. Le tabelle `user_category_settings`/`user_category_permissions` e `user_order_modes` applicano categorie e modalità per utente/edizione.
* `server/src/db/index.ts`: Pool di connessione PostgreSQL (`pg`) con caricamento esplicito di `server/.env` (porta container `5435` / `5432`).
* `server/src/services/printerService.ts`: interfaccia driver, base ESC/POS, driver registrati per Sewoo SLK-TS100, Sewoo LK-T32EB e generico ESC/POS, costruzione ticket e trasporto TCP.
* `server/src/services/printerHealthService.ts`: polling ogni 30 secondi con interpretazione di raggiungibilità, offline, carta, coperchio e guasti ESC/POS, con broadcast Socket.io sui cambi di stato.
* `server/src/services/orderService.ts`: Transazione creazione ordine, calcolo sconti, split comande per reparto, eventuale riepilogo completo cliente e creazione dei documenti ticket indipendenti dal driver.
* `server/src/server.ts`: Server Express 5 + Socket.io (`GET /api/users`, `POST /api/auth/login`, menu dell’edizione con modalità autorizzate, CRUD admin modalità/assegnazioni, ordini e ristampa autenticati) + erogazione statica `client/dist` (`/{*splat}`).
* `client/src/store/useOrderStore.ts`: Stato globale sessione utente, modalità display PC/tablet persistita sul dispositivo, ordine in corso persistente su `localStorage` e calcolo totali/sconti client-side.
* `client/src/components/LoginView.tsx`: Selezione profilo, scelta layout PC/tablet e tastierino PIN a 4 cifre con invio automatico.
* `client/src/components/TableHeader.tsx`: Selettore modalità per ordine e campi condizionali per tavolo, cliente, coperti e cercapersone numerico.
* `client/src/components/CartSidebar.tsx`: Riepilogo ordine, variazioni per riga/porzione, sconti richiudibili su tablet, metodo pagamento, popup di conferma coperti zero e invio.
* `client/src/components/MessageDialog.tsx`: Popup standard per messaggi informativi ed errori con azione OK, più conferma informativa con azioni Annulla/Prosegui.
* `client/src/components/PosView.tsx`: Vista POS PC o tablet/smartphone con categorie, griglia prodotti touch e carrello laterale oppure drawer inferiore.
* `client/src/components/HistoryView.tsx`: Vista storico senza aggiornamento live, filtrata per operatore, con tavolo e cliente in evidenza, riepilogo cumulativo della sagra attiva e ristampa per reparto.
* `client/src/components/AdminProductsView.tsx`: Gestione admin per edizione di categorie, reparti e articoli: creazione/modifica, ricerca, visibilità, giacenze e variazioni selezionabili nel carrello.
* `client/src/components/AdminUsersView.tsx`: Gestione admin degli utenti, PIN, ruoli, attivazione, cancellazione e permessi modalità/categorie per sagra.
* `client/src/components/AdminOrderModesView.tsx`: CRUD delle modalità d’ordine dell’edizione, requisiti dei campi e routing del riepilogo cliente per stampante/reparto.
* `client/src/components/AdminPrintersView.tsx`: Schede Stampanti e Profili stampa, CRUD LAN e profili nominati associabili a una stampante, export CSV e layout distinti per comanda interna e riepilogo cliente.
* `client/src/components/AdminEventsView.tsx`: Creazione di nuove edizioni da una sagra sorgente, selezione per la gestione e attivazione del menu visibile agli operatori.
* `client/src/App.tsx`: Instrada i profili `ADMIN` in un pannello di configurazione dedicato (Articoli, Stampanti, Utenti, Modalità ordine, Statistiche), senza viste Cassa o Storico; mantiene la navigazione POS per gli operatori e mostra i popup per gli stati delle stampanti a tutti gli utenti autenticati.

---

## 5. Roadmap Funzionalità Rimanenti (Da Sviluppare)
1. ~~**Autenticazione Operatori (`/login`):**~~ *(Completato in v0.2.0)*
2. **Storico Operatore:** Ristampa e riepilogo cumulativo per l'evento attivo implementati. Resta futuro "Aggiungi al Tavolo", che dovrà precompilare tavolo, cliente e coperti. La chiusura per turno richiederà prima una gestione esplicita dei turni.
3. **Dashboard Admin e Reportistica (`/admin` - visibile se `userRole === 'ADMIN'`):**
   * Filtri combinabili per evento/fascia oraria e selezione multipla operatori (checkbox).
   * Dashboard KPI per serata, fascia temporale e selezione multipla operatori; dettaglio pagamenti, sconti, venduto per articolo/variazione e giacenze (`GET /api/admin/reports/summary`).
   * Stampa su rotolo 80mm Custom dei report **Totali Attuali** e **Chiusura Turno Operatore/i** (`POST /api/admin/reports/print`).
   * ~~Gestione articoli del menu~~ *(implementata: `AdminProductsView.tsx`, API `/api/admin/products`)*.
   * Rifornimento giacenze live (`PATCH /api/products/:id/stock`) e apertura/chiusura serata.
4. **KDS Reparto (`/kds/:departmentId`):** Monitor web opzionale per cucina/bar.

---

## 6. Decisione architetturale futura: funzionalità configurabili

**Stato: proposta registrata, refactor non necessario per l'applicazione attuale e non implementato.** Oggi non esiste un catalogo generale di funzionalità: le opzioni sono esplicite nei rispettivi ambiti. Esempi: `users.cash_change_enabled` è per operatore; requisiti e assegnazioni delle modalità sono per sagra e utente/sagra; `products.variation_required` è una regola dell'articolo; `is_active` descrive lo stato dell'entità. Le variabili d'ambiente (`process.env`) configurano aspetti di deployment, non autorizzazioni per utente o sagra.

Non convertire automaticamente tutti i booleani in feature flag. Le regole di dominio, i permessi, le assegnazioni e lo stato delle entità devono restare modellati nel loro contesto.

Se si accumulano diverse funzionalità opzionali configurabili dall'admin per utente e/o sagra, valutare un refactor ibrido:

1. Catalogo tipizzato nel server: chiave stabile, ambiti ammessi (sistema, sagra, utente o utente+sagra), default e descrizione per l'interfaccia admin. Il codice resta la fonte delle funzionalità e delle loro regole.
2. Database per i soli override di configurazione, con ambito esplicito e validazione delle chiavi contro il catalogo; evitare un contenitore JSON libero o chiavi arbitrarie non verificate.
3. Resolver server-side del valore effettivo. Quando una funzione richiede sia disponibilità per sagra sia permesso per utente, entrambi devono consentirla; un utente non può superare un blocco della sagra. I client ricevono lo stato effettivo per visualizzare i controlli, mentre le API ripetono i controlli lato server.
4. Variabili d'ambiente riservate a un interruttore globale di emergenza per disabilitare una funzione o a configurazioni di deployment; non usarle come configurazione ordinaria modificabile dall'admin, perché non hanno granularità utente/sagra e normalmente richiedono riavvio.
5. Se viene introdotto il catalogo, usare `cash_change_enabled` come primo caso da migrare gradualmente, senza cambiare il comportamento visibile agli operatori. Tenere `variation_required`, `is_active` e i requisiti delle modalità fuori dal catalogo, salvo una motivazione specifica.

Fino a quando non emerge tale necessità, per una nuova opzione configurabile seguire la convenzione esistente: ambito dichiarato, default esplicito, gestione admin e controllo backend. Rivalutare il catalogo quando crescono il numero di impostazioni simili e il costo di mantenerle in percorsi separati.

