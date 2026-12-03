# Changelog - Sagra POS

Tutte le modifiche rilevanti, le scelte architetturali e i moduli implementati nel progetto sono documentati in questo file.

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
