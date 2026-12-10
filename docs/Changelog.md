# Changelog - SagraSoft

Tutte le modifiche rilevanti, le scelte architetturali e i moduli implementati nel progetto sono documentati in questo file.

## - 2026-12-10 (Pagamento Satispay con QR statico)
* Configurazione del QR per sagra, conferma manuale dell'incasso e registrazione del metodo Satispay; aggiornati storico, statistiche, stampe ed export operatori.

## - 2026-12-10 (Compatibilità installer Windows)
* Corretta la trasmissione UTF-8 delle impostazioni al programma di configurazione quando il wizard usa Windows PowerShell 5.1.
* Corretta la lettura dei dati del wizard, che Windows PowerShell poteva serializzare come oggetti anziché come stringhe durante la verifica di PostgreSQL.

## - 2026-12-10 (Identità visiva)
* Integrati i loghi SagraSoft nel login, nel menu laterale, nell'icona del browser, nel wizard Windows e nel manuale utente.

## - 2026-12-09 (Wizard Windows sperimentale)
* Corretto il controllo dell'account PostgreSQL dedicato su sistemi privi del comando Get-LocalUser e la generazione del wizard con Windows PowerShell.
* Preparato un wizard Inno Setup per nuova installazione o aggiornamento, con variante leggera e variante con componenti inclusi, generabili con un comando senza npm.
* L'aggiornamento prevede arresto del servizio, controllo dello schema registrato, backup e tentativo di ripristino della versione precedente in caso di errore. Restano necessarie le verifiche di installazione e aggiornamento su Windows dedicato e le procedure per futuri cambiamenti di schema.

## - 2026-12-09 (Preparazione aggiornamenti Windows)
* L'inizializzazione registra l'impronta dello schema; il controllo preliminare di aggiornamento verifica la compatibilità e crea un backup PostgreSQL senza sovrascrivere file esistenti.
* Il payload applicativo include le sole dipendenze di produzione. Il wizard e l'aggiornamento automatico con modifiche allo schema restano da implementare e verificare.

## - 2026-12-09 (Preparazione installazione Windows)
* Avviata la preparazione dell'installer ibrido: risoluzione dei componenti da file locali o download esplicito, con versioni e checksum fissati, e inizializzazione protetta di un nuovo database con amministratore iniziale.
* La procedura guidata e la distribuzione installabile non sono ancora complete.

## - 2026-12-09 (Trasferimento bozza tra postazioni)
* Bozza sincronizzata sul server per utente e sagra e ripristinata nella nuova sessione; segnalazione se la vecchia postazione non conferma l'ultima sincronizzazione.
* Conferma ordine idempotente per identificativo bozza e rimozione della bozza nella transazione di creazione, con serializzazione del cambio sessione e delle operazioni dello stesso utente.

## - 2026-12-09 (Sessione unica per utente)
* Login con conferma per sostituire una sessione esistente, revoca e notifica della postazione precedente, logout server e sessione separata per scheda. Le bozze non inviate sono conservate localmente per il successivo accesso dello stesso utente.

## - 2026-12-09 (Report statistici stampati)
* Report con nome sagra, data e ora di stampa e importi allineati; il dettaglio articoli segue il flag variazioni e i filtri non vengono stampati.
* Rinominata la chiusura turno in riepilogo operatori, includendo anche gli operatori senza ordini e la dicitura sconti e omaggi.

## - 2026-12-09 (Filtro operatori nella stampa totali)
* Corretta la stampa dei totali attuali affinché rispetti gli operatori selezionati nelle statistiche, anche quando non è selezionato nessun operatore.

## - 2026-12-09 (Tab categorie cucina)
* Aggiunta una terza visualizzazione cucina con selezione delle categorie tramite tab, mantenendo la griglia completa e i gruppi per categoria.

## - 2026-12-09 (Visualizzazione cucina)
* Dal menu laterale l'utente cucina può passare dalla griglia completa agli articoli raggruppati per categoria; la scelta è memorizzata sul dispositivo.

## - 2026-12-09 (Articoli di prova cucina)
* Aggiunti 30 articoli di prova ripartiti tra cucina, contorni e griglia, con assegnazione alla postazione Monitor Cucina.

## - 2026-12-09 (Coda cucina)
* Schermata cucina con articoli assegnati per utente e sagra, colori categoria e pulsanti separati per variazione. La coda è condivisa e aggiornata in tempo reale; ogni utente può annullare la propria ultima consegna.
* Persistenza delle consegne sulle righe ordine, controlli per i tocchi concorrenti e separazione delle autorizzazioni dalla cassa; le assegnazioni sono incluse nella copia configurazione.

## - 2026-12-09 (Menu laterale)
* Introdotto un menu laterale comune, aperto dal pulsante nella barra superiore: per l'operatore contiene navigazione, dimensione del testo, visualizzazione e uscita; per l'admin contiene l'uscita.

## - 2026-12-09 (Dimensione testi operatore)
* Controlli per regolare i testi dal 90% al 130% e ripristinare il 100%; la preferenza personale è salvata nel database e non influenza le stampe.

## - 2026-12-09 (Pagamento e ricerca listino)
* La scelta del pagamento è richiudibile e mostra sempre il metodo selezionato; contanti è il valore iniziale per i nuovi ordini.
* Spostata la ricerca articoli prima dei pulsanti di importazione ed esportazione CSV nel listino.

## - 2026-12-09 (Script di inizializzazione e dati di prova)
* Separati struttura e dati di esempio in `server/src/db/init.sql` e `server/src/db/insert-test.sql`. I dati di prova includono le fixture per statistiche e storico; rimossi gli script di aggiornamento separati.
* Durante la fase di test lo schema viene modificato direttamente in `init.sql`, senza migrazioni o retrocompatibilità con dati e strutture precedenti.

## - 2026-12-09 (Descrizione articoli)
* Descrizione facoltativa fino a 500 caratteri, gestibile dall'admin e consultabile dal menu operatore tramite pulsante informazioni; non viene stampata.
* La descrizione è inclusa nell'import/export CSV e nella copia delle sagre.

## - 2026-12-09 (Codici articolo e anteprima compatta)
* I codici generati automaticamente sono progressivi per sagra nel formato ART-000001; le righe invariate dell'anteprima sono richiudibili e inizialmente chiuse.

## - 2026-12-09 (Anteprima importazione listino)
* L'anteprima mostra prezzi, giacenze e variazioni; controlla il formato CSV e il server rifiuta modifiche se l'articolo è cambiato dopo l'anteprima.
* Introdotto un codice articolo stabile per sagra, generato se omesso e conservato nella copia delle edizioni.
* Il nuovo CSV usa il codice articolo; l'anteprima evidenzia righe nuove e da aggiornare, errori e associazioni categoria/reparto. La conferma invia il listino al server per un salvataggio in un'unica transazione.

## - 2026-12-08 (Maiuscolo per settore di stampa)
* Ogni settore di comanda interna e riepilogo cliente può essere stampato in maiuscolo tramite un'opzione nel profilo, inizialmente disattivata. Le ristampe usano il profilo attuale.

## - 2026-12-08 (Dati configurabili sui ticket)
* I profili consentono di scegliere i dati ordine visibili separatamente su comanda e riepilogo cliente; le ristampe conservano i contenuti del documento originale.

## - 2026-12-08 (Font nei profili di stampa)
* Configurazione Font A/B per header, dati ordine, articoli e footer, separatamente per comanda e riepilogo. Font A è il valore iniziale; i profili copiati conservano le impostazioni.
* Verificata la stampa dei font A e B sulle unità Sewoo SLK-TS100 e LK-T32EB.

## - 2026-12-08 (Allineamento prezzi configurabile)
* I profili di stampa consentono di scegliere l'allineamento a sinistra o destra delle righe di calcolo del riepilogo cliente; la scelta è copiata nelle nuove edizioni.
* Ridotti a 42 caratteri i separatori dei ticket, da verificare sulla carta e sui modelli effettivamente utilizzati.

## - 2026-12-08 (Allineamento prezzi riepilogo cliente)
* Le righe di calcolo degli articoli nel riepilogo cliente sono allineate a destra, con la virgola decimale e il totale incolonnato.

## - 2026-12-08 (Supplementi delle variazioni)
* Configurazione del supplemento per variazione, calcolo nel carrello e nell'ordine, snapshot su riga e aggiornamento di stampe, storico e statistiche.
* I supplementi sono inclusi nel lordo e mostrati separatamente nelle statistiche e nell'esportazione Excel. Import/export CSV e copia delle edizioni conservano la configurazione.

## - 2026-12-07 (Aiuto resto configurabile per operatore)
* Aggiunto il flag `cash_change_enabled` sul profilo operatore, modificabile dalla gestione utenti e disattivo per default.
* Se abilitato, un ordine in contanti con totale positivo apre dopo il primo click su Conferma e stampa un popup con importo esatto, tagli suggeriti, inserimento manuale e resto calcolato.
* Annulla lascia ordine e carrello modificabili; Conferma invia e stampa. POS e importo totale zero proseguono senza popup.
* L'importo ricevuto è validato dal server in centesimi ma non viene salvato, stampato o incluso in statistiche.
* Aggiornate AF, AT e contesto. Lo schema è definito in `server/src/db/init.sql`.

## - 2026-12-07 (Identificazione errori stampante)
* Gli errori e i timeout di invio stampa indicano il nome assegnato alla stampante e mantengono indirizzo IP e porta.
* Verificati dal vivo `DLE EOT 1–4` su una Sewoo SLK-TS100 e una LK-T32EB, compresi gli stati di coperchio aperto, carta esaurita e ripristino.
* Verificato sulla SLK-TS100 l'invio spontaneo ASB con `GS a 0E`; il test si è concluso inviando `GS a 00` per disabilitarlo.
* Implementato il monitoraggio server ogni 30 secondi, l'endpoint autenticato per lo stato iniziale e gli avvisi popup agli utenti al login e ai cambi di stato. Polling e stampe vengono serializzati per stampante.
* Creazione e modifica stampante attendono un controllo immediato mirato alla stampante salvata; il risultato viene incluso nella risposta e gli eventuali errori sono notificati anche se già rilevati in precedenza.
* Aggiornate Analisi Funzionale e Tecnica con il comportamento, i limiti e le prove hardware.

## - 2026-12-07 (Riepilogo cliente compatto)
* Nel riepilogo cliente Tavolo e Coperti vengono stampati sulla stessa riga.
* Rimossi il totale lordo e il metodo di pagamento; resta il totale finale **TOTALE PAGATO**, con l'eventuale dettaglio di sconti/omaggi.
* Aggiornati gli esempi di ticket, le Analisi Funzionale e Tecnica e il contesto di progetto.

## - 2026-12-07 (Riepiloghi cliente configurabili per modalità)
* Aggiunto per ogni sagra e modalità d’ordine il routing di un riepilogo completo: stampante di destinazione e scelta del reparto di cui sostituire la comanda.
* La comanda interna degli altri reparti resta invariata; senza reparto sostituito, comanda e riepilogo sono ticket separati. La ristampa include anche il riepilogo originale e usa la stampante registrata nel job.
* Ogni profilo ora definisce layout indipendenti per comanda interna e riepilogo cliente, con header, footer e dimensioni carattere proprie.
* Aggiornati `init.sql`, API, schermate admin, servizio ESC/POS, ristampa e documentazione AF/AT/Context. Per applicare il nuovo schema, ricreare il database di test tramite `init.sql`.

## - 2026-12-06 (Popup operativi e conferma coperti a zero)
* Gli errori della cassa che impediscono la conferma dell'ordine, inclusi campi mancanti, coperti non validi, variazioni obbligatorie e problemi di invio, sono mostrati in un popup rosso con il solo pulsante **OK**.
* Aggiunti i componenti condivisi `MessageDialog`, `InfoDialog` ed `ErrorDialog`; le notifiche operative in `App` usano popup informativi o di errore.
* Con coperti pari a zero in una modalità che li richiede, il sistema chiede conferma prima di inviare l'ordine: **Annulla** lascia il carrello modificabile, mentre **Conferma e stampa** procede con l'ordine.
* Aggiornate le Analisi Funzionale, Tecnica e il contesto di progetto.

## - 2026-12-06 (Dimensioni ticket nei profili stampa)
* Aggiunte ai profili le dimensioni indipendenti di header, dati riepilogativi ordine, lista articoli e footer, selezionabili tra normale, doppia altezza e doppia altezza/larghezza.
* Header e footer del profilo sono ora inclusi nei ticket solo quando contengono testo; le dimensioni si applicano anche a prove di stampa, report e ristampe.
* La ristampa usa le impostazioni del profilo attualmente associato alla stampante. Copiare una sagra duplica anche le nuove preferenze dei profili.
* Aggiornati `init.sql`, l'Analisi Funzionale, l'Analisi Tecnica e il contesto di progetto.

## - 2026-12-06 (Stampa ESC/POS multi-modello)
* Introdotto `printerService.ts` con documento ticket strutturato, interfaccia driver, base ESC/POS e trasporto TCP separato.
* Registrati driver per Sewoo SLK-TS100, Sewoo LK-T32EB e stampanti generiche ESC/POS; i driver Sewoo usano inizialmente il dialetto comune e possono specializzare i comandi per firmware/modello.
* Aggiunti marca e modello alla configurazione stampanti e alla schermata admin; l'edizione copiata conserva anche questi dati.
* Comande, ristampe, stampa di prova e report passano dal servizio di stampa. `print_jobs` conserva il documento JSON per ristampe indipendenti dai comandi ESC/POS.
* Aggiornata l'Analisi Tecnica e il contesto di progetto. Codepage, buzzer e taglio dei due modelli vanno confermati con prove sulle stampanti fisiche.

## - 2026-12-05 (Modalità d’ordine configurabili)
* Introdotte le modalità d’ordine per edizione con requisiti configurabili per tavolo, cliente, coperti e cercapersone.
* Aggiunti permessi e modalità predefinita per operatore/edizione, gestiti dall’admin; le assegnazioni vengono copiate quando si duplica la configurazione di una sagra.
* POS e backend applicano i campi richiesti in base alla modalità scelta per il singolo ordine; il cercapersone è numerico e viene salvato e stampato.
* `covers` ora ammette zero e ha default `0`; tavolo e cliente sono opzionali a livello dati e richiesti solo dalle modalità che li prevedono.
* Aggiornati `init.sql`, lo script statistiche e le analisi funzionale e tecnica.

## - 2026-12-05 (Compattezza riepilogo carrello PC)
* Rimosso il divisore sopra il totale e ridotta in modalità PC l'altezza dei controlli Sconti e omaggi, Contanti e POS/Carta.

## - 2026-12-05 (Pannello carrello PC a scorrimento interno)
* Vincolata al viewport l'altezza del pannello carrello PC; la lista articoli scorre internamente e i comandi di sconto, pagamento e conferma restano visibili.
* Rimosso il subtotale lordo dal riepilogo; la lista segue automaticamente l'ultima riga aggiunta o modificata.

## - 2026-12-05 (Sezione sconti richiudibile anche su PC)
* La sezione sconti e omaggi è nascosta inizialmente anche nella visualizzazione PC e si apre tramite il relativo pulsante.

## - 2026-12-05 (Posizione righe con variazione)
* Quando una singola unità viene spostata su una nuova variazione, la riga creata appare subito dopo la riga di origine nel carrello.

## - 2026-12-04 (Popup dettaglio ordine nello storico)
* Toccando un ordine nello storico si apre un popup consultativo con le sezioni **Coperti**, **Bere** e **Cibo**, quantità, variazioni e importi delle righe.
* L'API dello storico restituisce i dettagli articolo e la classificazione bevanda solo per gli ordini dell'operatore autenticato nell'edizione attiva.

## - 2026-12-04 (Storico operatore e ristampa)

### Nuove Funzionalità
* **Storico avanzato operatore:** Mostra tavolo e cliente in evidenza, con numero ordine secondario, orario, coperti, pagamento e sconti/omaggi; aggiunto il riepilogo personale per la sagra attiva.
* **Ristampa comande:** Aggiunta l'azione per reinviare i ticket ai reparti con la dicitura `*** RISTAMPA ***`; le copie sono registrate in `print_jobs` come ristampe e gli errori sono segnalati.
* **Controllo accessi storico e ristampa:** Le API ricavano l'identità dalla sessione e verificano che l'ordine appartenga all'operatore nella sagra attiva.

### Specifiche e Ambito
* Aggiornata l'AF: lo storico non richiede aggiornamento live; il riepilogo contanti è cumulativo per l'edizione attiva perché non sono ancora modellati i turni.
* "Aggiungi al Tavolo" resta futuro; quando sviluppato erediterà tavolo, cliente e coperti.

---

## - 2026-12-04 (Applicazione variazioni per quantità)
* Quando una riga con quantità maggiore di uno riceve una variazione, il carrello chiede se applicarla a tutta la quantità o a una sola unità.
* L'applicazione singola conserva le unità residue sulla riga originale; l'applicazione completa aggiorna la riga e accorpa eventuali righe con la stessa variazione.

## - 2026-12-04 (Focus campi presa ordine)
* All'apertura del POS il focus iniziale va al numero tavolo; **Invio/OK** porta in sequenza a Cliente e Coperti.

## - 2026-12-04 (Dati di test statistiche)
* Aggiunti dati di prova per statistiche e storico, oggi consolidati in `server/src/db/insert-test.sql`: un'edizione dimostrativa non attiva e tre ordini di oggi nella sagra attiva.
* Gli ordini di storico sono assegnati all'operatore demo `TEST Storico - Operatore` (PIN `0000`); lo script è rieseguibile senza duplicarli e non invia stampe.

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

