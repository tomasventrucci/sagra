# Changelog - Sagra POS

Tutte le modifiche rilevanti, le scelte architetturali e i moduli implementati nel progetto sono documentati in questo file.

## - 2026-12-04 (Dati di test statistiche)
* Aggiunto `server/src/db/test-statistiche.sql`, che crea un'edizione dimostrativa non attiva con operatori, articoli, variazioni e ordini su più date, pagamenti e sconti.
* Lo script è rieseguibile senza duplicare gli ordini generati e non modifica l'edizione attiva né invia stampe.

## - 2026-12-04 (Export Excel statistiche)
* L'esportazione della selezione corrente produce un file `.xlsx` con i fogli **Articoli** e **Operatori**.
* Il foglio Articoli mostra sempre il totale di ogni articolo e le relative righe di variazione; la dashboard mantiene la vista aggregata di default e il flag per il dettaglio.
* Aggiunta la voce totale **Coperti** nel foglio Articoli.
* Il foglio Operatori include ordini, coperti, lordo, sconti/omaggi, incassi contanti/POS, totale incassato e importi non pagati.

## - 2026-12-04 (Variazioni obbligatorie per articolo)
* Aggiunta nel listino l'opzione indipendente **Variazione obbligatoria** per ogni articolo; resta disattivata per impostazione iniziale e richiede almeno una variazione attiva.
* Nel POS, selezionando un articolo configurato come obbligatorio, si apre la scelta delle variazioni e l'articolo viene inserito nel carrello solo dopo la selezione.
* Aggiunta la validazione server per impedire ordini senza variazione obbligatoria; esportazione/importazione CSV e duplicazione delle edizioni conservano la configurazione.

## - 2026-12-04 (Popup admin standardizzati)
* Introdotto un componente condiviso per i popup di modifica con titolo contestuale, chiusura `X` in alto a destra e azioni **Annulla** / **Salva** in basso a destra.
* Applicato a stampanti, profili, utenti, articoli, categorie e sagre.

## - 2026-12-04 (Schede Articoli e categorie)
* Riorganizzate le schede in Reparti, Categorie, Articoli e Listino.
* Spostata la gestione categorie nella scheda dedicata; modifica tramite popup e cancellazione protetta quando sono presenti articoli associati.

## - 2026-12-04 (Popup di modifica anagrafiche)
* La modifica di utenti e articoli avviene in popup interni all'app, separati dai moduli di creazione.
* Aggiunta la modifica del nome sagra tramite popup; l'azione Configura continua a selezionare l'edizione da amministrare e Attiva determina quella usata dagli operatori.

## - 2026-12-04 (Abilitazione categorie per utente)
* In Gestione Utenti è possibile configurare le categorie consentite per ogni utente e sagra; inizialmente tutte le categorie sono abilitate.
* Le categorie filtrate vengono applicate sia al menu dell'operatore sia alla validazione server degli ordini. Gli amministratori mantengono accesso completo.

## - 2026-12-04 (Schede e gestione profili stampante)
* Separata la sezione Stampanti nelle schede **Stampanti** e **Profili stampa**.
* Aggiunti creazione, modifica ed eliminazione di stampanti e profili nominati; il backend blocca l'eliminazione di stampanti usate da reparti e profili associati a stampanti.
* Ogni stampante seleziona il profilo di stampa associato. I profili Interno ed Esterno iniziali sono modificabili e rimovibili se non utilizzati; se ne possono creare altri.
* La selezione **Configura** in Sagre ora spiega che sceglie l'edizione da amministrare, mentre **Attiva** cambia il menu operativo degli operatori.

## - 2026-12-04 (Profili di stampa)
* Aggiunti i profili Interno ed Esterno per ogni edizione: le comande interne non includono header/footer; il profilo pubblico permette di configurare entrambi i testi.
* La configurazione dei profili viene copiata insieme alle altre impostazioni quando si duplica un'edizione.

## - 2026-12-04 (Layout operatore PC e tablet)

* Aggiunta al login la scelta della visualizzazione PC o tablet/smartphone, memorizzata sul dispositivo e modificabile durante l'uso.
* La vista tablet/smartphone usa controlli touch più ampi e un carrello apribile dalla barra fissa inferiore.
* Nella vista tablet/smartphone sconti e omaggi sono raccolti in un pulsante richiudibile che indica lo sconto attivo.

## - 2026-12-04 (Sagre ed edizioni indipendenti)

* L'amministratore può creare una nuova edizione vuota oppure scegliere di duplicare menu, variazioni, reparti, stampanti e categorie; le giacenze vengono azzerate quando si copia.
* Aggiunta la creazione e modifica delle categorie per configurare da zero un'edizione senza copia.
* Aggiunti il pulsante **Configura** e l'eliminazione con conferma per le sagre non attive; la sagra attiva e l'ultima sagra vengono protette.
* Può scegliere un'edizione da gestire e attivarne una sola. L'attivazione modifica il menu visibile a tutti gli operatori e l'edizione a cui sono associati i nuovi ordini.
* Articoli, categorie, reparti, stampanti, giacenze e statistiche sono isolati tramite `event_id`; utenti e PIN rimangono condivisi.
* Il cambio di sagra avvisa i client collegati e svuota i carrelli aperti; lo schema multiedizione è definito direttamente in `server/src/db/init.sql` senza migrazione dei dati di test.

## - 2026-12-04 (Statistiche admin)

* Attivata la dashboard statistiche prevista dall'AF con filtri combinabili per serata, fascia temporale e uno o più operatori, aggiornamento live dopo nuovi ordini.
* Aggiunti KPI economici, distinzione tra incassi contanti/POS e importi non pagati, sconti per tipologia, coperti, ordini e scontrino medio.
* Il venduto è raggruppato per categoria, articolo e variazione, con quantità, valore lordo e giacenza attuale; ordini annullati esclusi.
* Implementati stampa termica dei totali e ticket di chiusura turno con conteggio, sconti/omaggi e contanti per operatore.

## - 2026-12-04 (Stampanti per reparto e CSV listino)

* Le stampanti hanno una configurazione dedicata in tabella `printers`; ogni reparto seleziona una stampante configurata tramite `printer_id`.
* La sezione Stampanti permette creazione, modifica e disattivazione; non si disattiva una stampante assegnata a reparti attivi.
* Il listino si esporta e importa in CSV con riferimenti per nome a categoria e reparto e variazioni in JSON; categorie, reparti e stampanti si esportano separatamente per il ripristino completo della configurazione.
* Lo schema aggiornato è in `server/src/db/init.sql`; non è prevista migrazione dei dati di test.

## - 2026-12-04 (Schede Reparti e Gestione Utenti)

* La gestione articoli è organizzata nelle schede **Reparti**, **Nuovo articolo** e **Listino**. Reparti permette di creare e modificare destinazione IP/porta stampante, stampa coperti e cicalino.
* La sezione Utenti ora supporta creazione, modifica di nome/PIN/ruolo, attivazione, disattivazione e cancellazione.
* `DELETE /api/admin/users/:id` elimina anche gli ordini collegati tramite `ON DELETE CASCADE`, coerentemente con il database di test.

## - 2026-12-04 (Variazioni per articolo)

* Sostituite le note rapide configurabili con l'elenco di variazioni per articolo (es. Fresca, Fuori frigo).
* L'operatore può toccare la riga nel carrello e assegnare una variazione a una porzione; la quantità residua resta sulla riga originale e viene creata/accorpata una riga per la variazione scelta.
* Il backend valida le variazioni rispetto a quelle configurate e le stampa esplicitamente come `VARIAZIONE` sui ticket di reparto.
* Normalizzate le variazioni nella tabella `product_variations`, collegata a `products`; `order_items.variation_id` permette le statistiche per variazione. Lo schema è definito direttamente in `server/src/db/init.sql` senza migrazione dei dati esistenti.

## - 2026-12-03 (Menu dedicato Amministrazione)

* I profili `ADMIN` entrano in un pannello separato e non visualizzano Cassa né I Miei Ordini.
* Aggiunte le voci Articoli, Stampanti, Utenti e Statistiche. Articoli è operativo; le altre sezioni mostrano chiaramente che sono in sviluppo.
* Gli operatori mantengono le proprie viste Cassa e I Miei Ordini.

## - 2026-12-03 (Gestione articoli menu - Admin)

### Nuove Funzionalità
* **Gestione articoli:** Aggiunta vista admin per creare e modificare articoli con nome, prezzo, categoria, reparto, giacenza controllata, note rapide e visibilità.
* **Ricerca e visibilità:** Aggiunta ricerca nel listino e filtro per includere gli articoli nascosti. Nascondi/riattiva conserva i riferimenti storici degli ordini.
* **Aggiornamento palmari:** Dopo una modifica admin il backend emette `menu:updated` e i client ricaricano il menu.
* **Sessione admin:** Il login PIN emette un token casuale richiesto dalle API di gestione articoli; il server verifica il ruolo collegato alla sessione.

### API
* Aggiunti `GET /api/admin/menu`, `POST /api/admin/products` e `PUT /api/admin/products/:id` con validazione dei campi e accesso admin.

## - 2026-12-03 (Autenticazione PIN & Setup Ambiente Locale)

### Nuove Funzionalità
* **Autenticazione Operatori con PIN:** Implementata schermata `LoginView.tsx` touch-friendly con selezione profilo e tastierino numerico a 4 cifre (invio automatico alla 4ª cifra).
* **Gestione Sessione e Logout:** Aggiornato lo store `useOrderStore.ts` con persistenza della sessione utente (`isAuthenticated`, `userId`, `operatorName`, `userRole`) e funzione `logoutUser()` (pulsante "Esci" nell'header per il cambio rapido cameriere con pulizia preventiva del carrello).
* **Endpoint Autenticazione Backend:** Aggiunte rotte `GET /api/users` (lista profili attivi senza esposizione PIN) e `POST /api/auth/login` (verifica credenziali).

### Correzioni e Ottimizzazioni Infrastrutturali
* **Compatibilità Express 5 & TypeScript 7:** Aggiornata la rotta wildcard SPA in `server.ts` da `'*'` a `'/{*splat}'` e rimossa l'opzione deprecata `moduleResolution` in `server/tsconfig.json`.
* **Build Frontend & Grafica:** Configurato plugin `@tailwindcss/vite` in `client/vite.config.ts` e importazione esplicita dei tipi (`verbatimModuleSyntax`) nei componenti React.
* **Connessione Database Container (Docker):** Configurato `server/src/db/index.ts` per caricare sempre il percorso esplicito di `server/.env` su `127.0.0.1` e porta esposta del container (`5435`), con log diagnostico all'avvio.
* **Sicurezza Rete Locale (Windows 10):** Documentata configurazione regole in entrata Windows Defender Firewall sulla porta TCP `3000` (profilo Privato).

---

## - 2026-12-03 (MVP Base Funzionante)

### Analisi e Progettazione
* **Analisi Funzionale (Rev. 2.0):** Definiti attori (Admin, Operatore/Cameriere, Reparto), flusso di presa ordine al tavolo (Tavolo, Cliente, Coperti/Bicchieri), gestione sconti/omaggi (`Omaggio Bere`, `Omaggio Totale`, `Sconto %`), storico operatore e reportistica admin multi-operatore con stampa termica.
* **Analisi Tecnica (Rev. 2.0):** Definita architettura offline-first LAN su server **Windows 10** (cassa fissa + server unificato su porta `3000`), accesso browser per tablet Android/iPad e driver ESC/POS per stampanti termiche **Custom**.

### Database (`PostgreSQL 15+`)
* Creato script `init.sql` con 8 tabelle relazionali (`events`, `users`, `departments`, `categories`, `products`, `orders`, `order_items`, `print_jobs`).
* Implementato vincolo univoco `idx_single_active_event` per garantire una sola serata attiva alla volta.
* Creata vista `v_order_financial_summary` per l'aggregazione contabile escludendo gli ordini annullati.
* Inseriti dati iniziali di test (seed) con utenti, reparti Custom, categorie e listino piatti/bevande.

### Backend (`Node.js + Express + Socket.io`)
* Implementato pool di connessione PostgreSQL (`server/src/db/index.ts`).
* Implementato driver di stampa LAN `customPrinter.ts` con supporto protocollo ESC/POS, encoding `CP858` (`€` e accenti), buzzer acustico e taglio carta con avanzamento per hardware **Custom**.
* Implementato servizio transazionale ACID `orderService.ts` con blocco concorrenza giacenze (`FOR UPDATE`), calcolo server-side degli sconti, progressivo giornaliero, split comande per reparto e coda di stampa asincrona.
* Configurato server unificato `server.ts` con endpoint REST (`GET /api/menu`, `GET /api/orders/my`, `POST /api/orders`), eventi WebSocket real-time (`stock:updated`, `order:created`, `print:failed`) ed erogazione statica del frontend compilato.

### Frontend (`React + TypeScript + Tailwind + Zustand`)
* Configurato `index.html` con viewport anti-zoom per ottimizzazione touch su iPadOS e Android.
* Creato store `useOrderStore.ts` con persistenza automatica su `localStorage` e calcolo real-time di lordo, sconto e netto.
* Implementata interfaccia modulare: `TableHeader.tsx`, `PosView.tsx`, `CartSidebar.tsx`, `HistoryView.tsx` e `App.tsx`.
