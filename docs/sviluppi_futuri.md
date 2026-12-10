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

## 5. Annullamento di un ordine confermato

**Stato: sviluppo futuro, non implementato.** Il database prevede lo stato `CANCELLED` e le statistiche e la coda cucina escludono gli ordini con questo stato, ma non esistono un comando nell'interfaccia o un'API per annullare un ordine già confermato.

Prima dell'implementazione definire chi può annullare un ordine e con quali conferme e motivazioni; come ripristinare le giacenze e registrare l'operazione; come gestire l'incasso e l'eventuale rimborso; come informare i reparti quando le comande sono già state stampate o gli articoli sono già stati preparati o consegnati. Valutare inoltre la visibilità dell'annullamento nello storico, nelle statistiche e nella coda cucina, assicurando aggiornamenti coerenti e simultanei su tutti i dispositivi.

L'idea discussa prevede un comando nello storico operatore e la stampa di una comanda di annullo chiaramente identificabile, indirizzata ai reparti interessati e contenente i rispettivi articoli e variazioni. La stampa da sola non garantisce che l'avviso sia letto prima dell'inizio della preparazione. Valutare quindi una richiesta in attesa con segnalazione persistente in cucina e risposte dei reparti (annullo accettato oppure preparazione già avviata), oppure una verifica verbale da parte dell'operatore prima dell'annullo definitivo. Per reparti senza schermata cucina serve comunque un coordinamento operativo; una stampa fallita deve essere segnalata. Queste alternative sono proposte da approfondire, non decisioni già prese.

## 6. Tavoli e conto aperto in stile ristorante

**Stato: analisi per sviluppo futuro, non implementato.** L'obiettivo è consentire l'apertura di un tavolo, l'invio di più comande durante il servizio e la chiusura del conto con incasso finale. La proposta va progettata considerando anche pagamenti multipli, divisioni e spostamenti, senza assumere che queste funzionalità siano escluse dalla versione definitiva. Flussi, nomi e scelte ancora da confermare non sono requisiti già approvati.

### Coesistenza con il funzionamento attuale

- Conservare le modalità esistenti, nelle quali il pagamento è registrato prima della conferma e della stampa; introdurre un flusso di **conto aperto** configurabile e assegnabile agli utenti abilitati dall'admin.
- Oggi `orders` rappresenta la comanda e contiene direttamente tavolo, coperti, sconti e metodo di pagamento; `UNPAID` è previsto nello schema, ma la sua presenza non implementa un conto aperto. Occorrerà separare il ciclo delle comande da quello del conto e degli incassi, adeguando validazioni, interfaccia e report.
- L'aggiunta a un tavolo citata in analisi funzionale è qui da intendere come sviluppo futuro: non equivale a una gestione già disponibile dei conti aperti.

### Flusso e interfaccia proposti

1. L'operatore abilitato apre un conto per la sagra attiva, indicando numero tavolo, cliente e coperti secondo le regole configurate. La schermata **Tavoli** presenta una griglia di conti aperti, con numero, cliente e totale; valutare una piantina solo come estensione successiva.
2. L'operatore aggiunge articoli e invia una comanda ai reparti senza incassare; può tornare sullo stesso conto e inviare altre comande. Ogni invio crea righe e stampe proprie e alimenta la coda cucina una sola volta.
3. Il dettaglio mostra comande e conto complessivo, importi già pagati e saldo; valutare anteprima/stampa del conto prima dell'incasso e riepilogo dopo il pagamento.
4. Alla chiusura si registrano uno o più pagamenti, fino al saldo del conto, con ricevuta configurabile e calcolo del resto per il contante. Il riepilogo non va presentato come documento fiscale: la sua eventuale funzione fiscale richiede un'analisi separata.
5. Dopo la chiusura, una nuova occupazione dello stesso numero crea un conto distinto. I coperti appartengono all'occupazione e non vanno conteggiati nuovamente per ogni comanda aggiunta; definire come gestire variazioni successive dei coperti.

### Modello dati da approfondire

- Una sessione/occupazione tavolo, ad esempio `table_sessions`, con ID, sagra, numero tavolo, cliente, coperti, apertura, chiusura e stato. Il numero identifica il tavolo fisico; l'ID identifica una specifica occupazione. Prevedere un vincolo per evitare due conti aperti sullo stesso numero nella stessa sagra, salvo diversa scelta funzionale.
- Le comande `orders` rimangono distinte e sono collegate facoltativamente alla sessione tavolo; ogni riga conserva nome, prezzo e variazione applicati. La progettazione deve chiarire l'identità delle righe quando si spostano, dividono o correggono articoli.
- Pagamenti come registrazioni autonome, con importo, metodo, data, operatore e stato; valutare allocazioni esplicite a conti, clienti o righe per supportare pagamenti misti, parziali e separati. Prevedere importi in centesimi o decimali esatti e regole per arrotondamenti e saldo residuo.
- Sconti e omaggi possono riguardare righe, singole comande o l'intero conto: definire prima la ripartizione tra pagamenti parziali e come preservare i valori applicati. Conservare traccia di trasferimenti, correzioni, annulli, pagamenti e relativi operatori.
- Le bozze restano distinte dalle comande inviate. Estendere l'attuale identificativo idempotente e la sincronizzazione delle bozze per collegarle al conto corretto, impedendo che un ripristino o un reinvio duplichi articoli, comande, pagamenti o stampe.

### Operazioni da progettare

- **Conto diviso e pagamenti multipli:** definire se si divide per importo, per persona o per singole quantità; come si assegnano variazioni, coperti, sconti e resti di arrotondamento; gestire anche combinazioni contanti/POS.
- **Spostamento e unione:** definire trasferimento dell'intero conto o di singole righe, unione di tavoli e relativa tracciabilità. Verificare che un trasferimento non generi una nuova preparazione o conteggi due volte il venduto; stabilire se e come i reparti vengono avvisati del nuovo tavolo.
- **Correzione e annullo:** coordinarsi con la sezione 5. Una comanda già stampata o in preparazione non va modificata silenziosamente; definire conferme, avvisi ai reparti, giacenze, stato cucina, importi già pagati e rimborsi. Distinguere variazioni della bozza da modifiche a righe inviate.
- **Tavolo chiuso o parzialmente pagato:** definire chi può riaprirlo, correggerlo o rimborsarlo e come tracciare le operazioni; decidere se sono consentite nuove comande dopo un pagamento parziale.
- **Più operatori:** consentire la consultazione condivisa, ma serializzare lato server invii, pagamenti, spostamenti e chiusura del medesimo conto. Prevenire doppie operazioni e impedire aggiunte durante una chiusura in corso; gestire conflitti e richieste ripetute con transazioni, vincoli e chiavi idempotenti.

### Stampe, cucina e statistiche

Ogni comanda deve identificare conto/tavolo e progressivo e stampare solo le righe appena inviate, seguendo i profili e le destinazioni della sagra. Il riepilogo del conto deve aggregare correttamente righe, variazioni, prezzi, sconti, pagamenti e saldo, senza ristampare comande di preparazione. Definire le regole specifiche per le modalità che oggi sostituiscono una comanda con il riepilogo cliente. Conservare e segnalare l'esito delle singole stampe, evitando di attribuire alla stampa riuscita la certezza che il reparto abbia letto il ticket.

La cucina continua a ricevere solo le nuove righe confermate; correzioni e trasferimenti devono rispettare quanto già preparato o consegnato. Le statistiche dovranno distinguere **venduto/comandato**, **incassato** e **saldo aperto**, attribuire l'incasso all'operatore e al momento del pagamento, conteggiare una sola volta i coperti e gestire annulli e rimborsi. Valutare l'effetto sulle stampe amministrative e sull'export Excel, che oggi leggono importi e metodi di pagamento dagli ordini.

### Decisioni aperte e percorso

Prima di implementare, concordare le modalità di divisione e pagamento, le regole per conti parzialmente pagati, chi può chiudere/spostare/annullare, comportamento a fine serata e al cambio sagra con conti aperti, politica di stampa e gestione delle disconnessioni. Definire come presentare ai dispositivi i conflitti e come recuperare una risposta persa senza ripetere l'operazione.

Progettare il modello complessivo prima di suddividere il lavoro in passi verificabili: conto e comande; pagamenti e saldo; operazioni tra tavoli; correzioni e annulli; infine reportistica e verifiche operative. La suddivisione è tecnica e non stabilisce un perimetro funzionale ridotto. In fase di test modificare direttamente `init.sql`, come da convenzione attuale; verificare poi concorrenza, ripristino, stampe, pagamenti parziali, variazioni e coperti su più dispositivi.

## 7. Licenza offline per l'installazione

**Stato: proposta condivisa per sviluppo futuro, non implementata.** Prevedere una licenza firmata, verificabile senza Internet e legata all'installazione sul PC server. Tablet, smartphone e altri dispositivi della rete utilizzano il server autorizzato senza una licenza individuale. L'intestatario può essere una Pro Loco; la durata è configurabile per ogni licenza.

### Emissione e attivazione proposte

1. L'installazione mostra un codice identificativo del server.
2. Il titolare del software usa uno strumento privato separato per generare una licenza associando codice installazione, intestatario, identificativo univoco e date di decorrenza e scadenza. Eventuali abilitazioni di funzionalità sono da valutare in futuro.
3. La licenza viene consegnata come file e importata nell'applicazione. Il server verifica firma, prodotto, installazione e periodo di validità prima di abilitare l'uso operativo ai client della rete.
4. Un rinnovo sostituisce la licenza tramite lo stesso flusso. Prevedere riemissione e assistenza quando il PC è sostituito o riparato; non basare il codice su un singolo componente che può cambiare facilmente.

### Protezione e funzionamento

- Usare una firma digitale asimmetrica: lo strumento di emissione conserva la chiave privata, mentre nell'applicazione distribuita è presente solo la chiave pubblica di verifica. La chiave privata non deve entrare nell'installer, nel repository o nel database consegnato al cliente. Definire custodia, backup e sostituzione delle chiavi.
- Verificare la licenza nel **server**, non solo nell'interfaccia, includendo API e connessioni operative. La schermata di attivazione e rinnovo deve restare accessibile anche senza licenza valida, senza esporre le operazioni protette.
- Mostrare all'admin intestatario, stato e scadenza, con avvisi prima della scadenza. Valutare soglie indicative di 30, 7 e 1 giorno e un periodo di tolleranza configurabile: evitare interruzioni improvvise durante il servizio richiede di definire quando e come applicare un eventuale blocco.
- Una licenza scaduta, assente o non valida non deve cancellare dati o backup. Definire l'accesso consentito per rinnovo, esportazione e ripristino e le informazioni mostrate agli operatori.
- La verifica completamente offline non consente una revoca remota immediata e dipende dall'orologio locale. Rilevare eventuali anomalie può aiutare, ma non garantisce protezione assoluta contro modifiche deliberate a orologio, installazione o codice. Valutare in futuro controlli periodici online con tolleranza offline, solo se compatibili con l'uso durante le sagre.
- La licenza autorizza l'uso del software: non sostituisce l'isolamento dei dati tra Pro Loco, da progettare separatamente come descritto nella sezione 2.

Prima dello sviluppo definire il formato della licenza, il legame con la macchina e la sua tolleranza ai cambi hardware, le durate, il flusso di emissione e recupero, le soglie di avviso, il comportamento durante il servizio, le operazioni accessibili a licenza non valida e il trattamento dei dati identificativi dell'installazione. Verificare installazione, rinnovo, scadenza, orologio anomalo, sostituzione hardware e funzionamento senza Internet.

## 8. Satispay: integrazione automatica e QR dinamico

**Stato: sviluppo futuro.** Il QR statico con verifica manuale è implementato.

In una fase successiva si può valutare l'integrazione ufficiale Satispay Business con QR dinamico associato all'importo, verifica dell'esito lato server, credenziali protette e ambiente sandbox. Occorrerà gestire identificativi e stati dei pagamenti, annullamenti, esiti incerti, eventuali rimborsi, ripristino dopo disconnessioni o riavvii, evitare duplicazioni e riconciliare gli incassi. L'integrazione richiede connettività Internet e una progettazione specifica delle situazioni in cui il pagamento riesce ma la stampa fallisce. Fonti: [QR Business](https://support.satispay.com/it/articles/qr-code-business), [pagamento con codice dinamico](https://developers.satispay.com/docs/payment-dynamic-code) e [credenziali e sandbox](https://developers.satispay.com/docs/credentials).

## 9. Stampe fallite e ristampa della comanda per reparto

**Stato: sviluppo futuro prioritario.**

Durante il servizio, una schermata per gli operatori abilitati deve mostrare le stampe fallite della sagra attiva con numero d'ordine, reparto, stampante, orario ed esito dell'ultimo tentativo. L'operatore deve poter vedere che l'ordine è stato acquisito e capire quale comanda richiede un intervento.

- Consentire la ristampa della singola comanda per il reparto interessato, usando i dati dell'ordine originale e identificando il biglietto come ristampa. L'operazione lascia invariati ordine, incasso e giacenze e riguarda soltanto la comanda selezionata.
- Registrare ogni tentativo con ordine, reparto, stampante, operatore, data e ora, esito ed eventuale errore. Rendere visibile lo storico nella schermata e aggiornare lo stato per tutte le postazioni.
- Gestire richieste simultanee da più casse e distinguere un errore accertato da un esito incerto, per ridurre il rischio che il reparto prepari due volte la stessa comanda.
- Verificare il flusso con 6–7 operatori e un carico rappresentativo di circa 1.000 ordini in cinque ore. Provare una stampante scollegata, una risposta persa durante la ristampa e due operatori che tentano di ristampare la stessa comanda.
