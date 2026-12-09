# Sviluppi futuri

Raccolta di decisioni e proposte concordate da tenere per sviluppi successivi. Le voci indicate come future non sono implementate, salvo diversa indicazione.

## 1. Gestione delle funzionalità configurabili

**Stato: proposta registrata; refactor non necessario per l'applicazione attuale.** Oggi non esiste un catalogo generale di funzionalità: le opzioni sono esplicite nei rispettivi ambiti. Esempi: `users.cash_change_enabled` è per operatore; requisiti e assegnazioni delle modalità sono per sagra e utente/sagra; `products.variation_required` è una regola dell'articolo; `is_active` descrive lo stato dell'entità. Le variabili d'ambiente (`process.env`) configurano aspetti di deployment, non autorizzazioni per utente o sagra.

Non convertire automaticamente tutti i booleani in feature flag. Le regole di dominio, i permessi, le assegnazioni e lo stato delle entità devono restare modellati nel loro contesto.

Se si accumulano diverse funzionalità opzionali configurabili dall'admin per utente e/o sagra, valutare un refactor ibrido:

1. Catalogo tipizzato nel server: chiave stabile, ambiti ammessi (sistema, sagra, utente o utente+sagra), default e descrizione per l'interfaccia admin. Il codice resta la fonte delle funzionalità e delle loro regole.
2. Database per i soli override di configurazione, con ambito esplicito e validazione delle chiavi contro il catalogo; evitare un contenitore JSON libero o chiavi arbitrarie non verificate.
3. Resolver server-side del valore effettivo. Quando una funzione richiede sia disponibilità per sagra sia permesso per utente, entrambi devono consentirla; un utente non può superare un blocco della sagra. I client ricevono lo stato effettivo per visualizzare i controlli, mentre le API ripetono i controlli lato server.
4. Variabili d'ambiente riservate a un interruttore globale di emergenza per disabilitare una funzione o a configurazioni di deployment.
5. Se viene introdotto il catalogo, usare `cash_change_enabled` come primo caso da migrare gradualmente, senza cambiare il comportamento visibile agli operatori. Tenere `variation_required`, `is_active` e i requisiti delle modalità fuori dal catalogo, salvo una motivazione specifica.

Fino a quando non emerge tale necessità, per una nuova opzione configurabile seguire la convenzione esistente: ambito dichiarato, default esplicito, gestione admin e controllo backend. Rivalutare il catalogo quando crescono il numero di impostazioni simili e il costo di mantenerle in percorsi separati.

## 2. Database separato per ogni Pro Loco

**Stato: soluzione preferita per l'eventuale gestione multi-Pro Loco, da implementare in futuro.** Mantenere un database centrale `sagrasoft_control` con account SuperAdmin, anagrafica Pro Loco e Pro Loco attiva. Creare un database applicativo dedicato per ogni Pro Loco con i relativi account Admin/operatori, sagre, listini, stampanti, ordini e statistiche. Il SuperAdmin seleziona la Pro Loco attiva; il cambio invalida le sessioni operative precedenti. Prevedere backup e ripristino indipendenti per ogni database cliente e backup separato del database centrale.

L'applicazione oggi usa un solo pool PostgreSQL condiviso. Per implementare la soluzione occorre introdurre un registro dei pool per Pro Loco, instradare ogni sessione verso il database corretto, coordinare il cambio di contesto con richieste e stampe in corso e aggiornare lo schema di tutti i database cliente. Durante la fase di test `server/src/db/init.sql` ricrea lo schema e `insert-test.sql` inserisce i dati di esempio; un eventuale rilascio multi-Pro Loco richiederà di valutare un processo versionato di aggiornamento.

## 3. Backup automatici PostgreSQL su USB

**Stato: proposta concordata da tenere per implementazione futura; non è attualmente configurata un'attività automatica.** Per il database attualmente in uso, pianificare su Windows un `pg_dump` in formato compresso ogni 15 minuti durante il servizio, con dump scritto prima su disco locale temporaneo e poi copiato sulla USB. Pubblicare il file con nome data/ora solo dopo il completamento corretto, verificare l'esito e mantenere una retention indicativa di 7 giorni. Registrare errori e avvisare se il supporto manca o è pieno. Eseguire periodicamente una prova di ripristino su un database temporaneo.

Il dump PostgreSQL produce una vista coerente e normalmente non blocca gli ordini; il carico atteso è soprattutto lettura disco e CPU, da tenere basso e verificare sulla macchina reale. La USB collegata allo stesso PC non protegge da perdita o guasto del computer: mantenere anche una copia periodica su un secondo supporto conservato separatamente. La strategia andrà adattata in futuro per produrre e ripristinare un backup distinto per ogni database Pro Loco e per `sagrasoft_control`.

## 4. Log applicativi su Windows

**Stato: proposta concordata da tenere per implementazione futura; logging su file non ancora configurato.** Salvare i log locali del server in `C:\SagraSoft\logs`, con file giornalieri separati per applicazione, ordini/stampe, sicurezza e backup. La cartella deve avere permessi di scrittura per il processo server, restare esclusa da Git e non essere esposta tramite il server web. Prevedere rotazione e retention per limitare la crescita.

Registrare errori applicativi e database, identificativi ordine/sagra/operatore e risultati di stampa, login riusciti/falliti, azioni amministrative e l'esito dei backup. Non registrare PIN, token, password o stringhe di connessione; evitare di duplicare nei log tecnici i dati personali e l'intero contenuto degli ordini. I log restano sul disco locale e non devono bloccare ordini o stampe se la USB dei backup è assente.
