# Documento di Analisi Funzionale (Rev. 2.5): Software Gestionale per Sagre

| Attributo | Dettaglio |
| :--- | :--- |
| **Versione** | 2.5 (Supporto operativo al calcolo del resto) |
| **Stack Target** | React (Frontend) + Node.js (Backend) + PostgreSQL (DB) |
| **Infrastruttura** | Rete Locale (LAN) Offline-First + Stampanti Termiche ESC/POS 80mm |

---

## 1. Obiettivo del Progetto e Contesto Operativo
Realizzare un'applicazione web mobile-first e touch-friendly per la gestione completa delle comande, dei pagamenti, degli omaggi/sconti, dei flussi di preparazione (cucina/bar) e della rendicontazione durante sagre ed eventi gastronomici.

Il sistema opera interamente in **rete locale (LAN)** per garantire continuità operativa totale anche in assenza di connessione internet. È progettato per essere utilizzato da volontari con formazione minima, privilegiando rapidità d'inserimento, prevenzione degli errori e chiarezza nelle stampe termiche.

---

## 2. Attori e Profili Utente
L'accesso al sistema avviene tramite selezione rapida del profilo e inserimento di un PIN numerico a 4 cifre.

Ogni utente può avere una sola sessione attiva. Dopo la verifica del PIN, se è già connesso, un popup permette di annullare oppure scollegare la sessione precedente e accedere. La bozza dell'operatore è sincronizzata sul server per utente e sagra e viene ripristinata sulla nuova postazione; prima del cambio si tenta di sincronizzare l'ultima versione. Se la vecchia postazione non conferma la sincronizzazione, la nuova mostra un avviso: potrebbero mancare modifiche non ricevute dal server. Al successivo accesso sulla vecchia scheda, un'eventuale copia locale non sincronizzata può essere scelta esplicitamente al posto della bozza sul server; se risulta già confermata viene riconosciuta e non riproposta. Gli articoli e le variazioni non più disponibili sono segnalati. Il logout chiude la sessione sul server. Dopo il riavvio del server è richiesto un nuovo accesso.

* **Amministratore (Capo Sagra):** Accede a un pannello di configurazione dedicato, senza funzioni di cassa. Gestisce sagre ed edizioni, menu, giacenze, stampanti e utenti; consulta le statistiche e stampa i report.
* **Operatore Cassa / Cameriere (Palmare):** Raccoglie gli ordini direttamente ai tavoli tramite smartphone o tablet, applica eventuali omaggi o sconti, gestisce l'incasso, monitora lo storico delle proprie comande ed effettua ristampe o aggiunte ai tavoli.
* **Addetto Reparto (Cucina, Griglia, Bar, Pizzeria):** Riceve le comande smistate per competenza (su stampante termica LAN e/o monitor KDS) e gestisce la preparazione dei piatti e dei coperti.

---

## 3. Requisiti Funzionali per Modulo

Ogni articolo può avere una descrizione facoltativa fino a 500 caratteri, consultabile dall'operatore tramite un pulsante informazioni sul menu. La descrizione non viene stampata ed è inclusa nel CSV e nella copia delle edizioni.

Ogni operatore può regolare la dimensione dei testi dell'interfaccia dal 90% al 130% tramite il menu laterale aperto dal pulsante nella barra superiore; il valore centrale ripristina il 100%. La preferenza è personale e viene ritrovata anche accedendo da un altro dispositivo. Non modifica le stampe. Il menu laterale offre anche cassa, storico, cambio visualizzazione e uscita; per l'amministratore contiene la sola uscita.

Gli utenti cucina accedono a una griglia dedicata, senza cassa: l'admin assegna loro singoli articoli per sagra. Le celle usano il colore della categoria e mostrano le quantità da consegnare, con pulsanti distinti per le variazioni. Il tocco registra una consegna; è possibile annullare la propria ultima consegna. La coda è condivisa in tempo reale tra gli utenti assegnati allo stesso articolo ed è distinta per sagra. La copia della configurazione copia anche le assegnazioni, non le consegne.

L'importazione del listino usa un codice articolo stabile e univoco nella sagra. L'anteprima mostra i dati, le creazioni, gli aggiornamenti, gli errori e le associazioni di categorie/reparti; la conferma applica il file intero o annulla tutte le modifiche. Un articolo modificato dopo l'anteprima richiede una nuova lettura. I vecchi CSV senza codice non sono supportati.

I profili di stampa configurano separatamente per comanda e riepilogo la visibilità di servizio, tavolo, cliente, coperti, cercapersone, operatore, numero ordine e ora. Articoli, variazioni, prezzi e totale del riepilogo restano presenti; le ristampe mantengono il contenuto originale.

Le variazioni possono avere un supplemento configurabile per articolo: il prezzo finale comprende il prezzo base e il supplemento. Sconti e omaggi si applicano al prezzo completo. Nome e supplemento applicati sono conservati nella riga ordine; le statistiche mostrano il valore lordo comprensivo e separatamente i supplementi, senza sommarli due volte.

### 3.1 Modulo Configurazione e Anagrafiche (Admin)
* **Pannello Admin:** Navigazione dedicata alle sezioni Sagre, Articoli, Stampanti, Utenti e Statistiche; il profilo amministratore non visualizza la cassa.
* **Gestione Sagre ed Edizioni:** L'amministratore può creare sagre indipendenti (es. SagraA, SagraB) e nuove edizioni annuali vuote oppure duplicando menu e configurazione da un'edizione precedente. La duplicazione è facoltativa e, se scelta, copia categorie, articoli, variazioni, reparti e stampanti azzerando le giacenze.
  * Ogni edizione mantiene ordini, statistiche, listino, categorie, reparti, stampanti e giacenze separati. Gli account e i PIN degli utenti restano condivisi.
  * L'amministratore può scegliere quale edizione gestire e attivarne una sola alla volta. Solo l'edizione attiva è visibile agli operatori e riceve i nuovi ordini; il cambio di edizione svuota i carrelli aperti per prevenire ordini sul menu precedente.
  * L'amministratore può eliminare un'edizione non attiva dopo conferma; la cancellazione rimuove anche ordini e configurazione. L'edizione attiva e l'ultima sagra non sono eliminabili.
  * Le statistiche possono consultare anche edizioni non attive senza mescolare i dati tra sagre.
* **Gestione Categorie e Reparti:**
  * Nel menu Articoli le schede sono **Reparti**, **Categorie**, **Articoli** e **Listino**. La scheda Categorie consente creazione, modifica tramite popup ed eliminazione; non si elimina una categoria che contiene articoli.
  * Ogni reparto sceglie una stampante già configurata; il reparto conserva l'opzione di stampa coperti, mentre IP, porta, code page e cicalino appartengono alla stampante.
  * L'amministratore può creare, modificare ed eliminare stampanti e profili di stampa. Ogni stampante è associata a un profilo; un profilo associato non può essere eliminato. Anche una stampante assegnata a un reparto non può essere eliminata finché il reparto non viene riassegnato.
  * Le schede **Stampanti** e **Profili stampa** sono disponibili nella sezione Stampanti. I profili predefiniti Interno ed Esterno possono essere modificati e rimossi come gli altri, se non sono associati a stampanti; si possono creare ulteriori profili.
  * Il server controlla periodicamente le stampanti attive della sagra attiva. Al login ogni utente vede un popup se una stampante non è raggiungibile o segnala carta, coperchio o guasti; durante l'uso riceve un popup quando lo stato cambia e un'informazione quando la stampante torna disponibile. L'avviso identifica la stampante con il nome configurato e l'IP.
  * Per ogni profilo si configurano due layout distinti: **Comanda interna** e **Riepilogo cliente**. Ciascun layout ha header, footer e dimensioni indipendenti per intestazione, dati ordine, articoli e piè di pagina; header e footer vengono stampati solo se contengono testo.
  * Il listino completo è importabile ed esportabile in CSV; l'import associa articoli a categorie e reparti tramite nome. Categorie, reparti e stampanti sono esportabili in CSV separati per la portabilità della configurazione.
  * Creazione di categorie di menu (es. Primi, Secondi, Contorni, Bevande, Dolci) con assegnazione di un **colore identificativo** e di un flag **"Categoria Bere/Bar"** (necessario per il calcolo automatico dell'Omaggio Bere).
  * Creazione e modifica dei reparti di produzione (es. Cucina, Griglia, Bar), con selezione di una stampante LAN configurata e opzione stampa coperti.
* **Gestione Utenti:** Creazione, modifica, cancellazione e disattivazione degli utenti; ogni profilo ha nome, PIN a 4 cifre e tipologia (Amministratore, Operatore, Reparto/Cucina). Per ogni utente non amministratore l'admin può abilitare o disabilitare le categorie disponibili nella singola edizione e attivare l'aiuto per il calcolo del resto. Per impostazione iniziale la gestione resto è disattivata e tutte le categorie sono abilitate; l'amministratore non è soggetto a restrizioni.
* **Anagrafica Prodotti e Variazioni:**
  * Inserimento di nome piatto, prezzo unitario, categoria, reparto di stampa e stato (attivo/nascosto).
  * Possibilità di nascondere e riattivare un articolo senza cancellarlo, così lo storico degli ordini conserva i riferimenti al prodotto.
  * **Gestione Giacenze (Contapezzi):** Flag per attivare il conteggio porzioni disponibili. L'admin imposta la quantità iniziale e può aggiungere rifornimenti "al volo" durante il servizio.
  * **Variazioni:** Configurazione delle variazioni selezionabili per singolo articolo (es. *Fresca*, *Fuori frigo*, *Ben cotta*, *Senza cipolla*). Per ogni articolo l'amministratore può attivare separatamente l'opzione **Variazione obbligatoria**; è consentita solo se è configurata almeno una variazione attiva. Quando un operatore seleziona un articolo con questa opzione, deve scegliere una variazione prima che la riga venga aggiunta al carrello. Gli altri articoli mantengono l'aggiunta diretta e la variazione resta facoltativa. Nel carrello, se la riga ha più unità, l'operatore sceglie se applicare la variazione a tutta la quantità o a una sola unità; in quest'ultimo caso il sistema crea o aggiorna una riga separata subito sotto la riga di origine e lascia le unità restanti su quest'ultima.
* **Permessi Sconti:** Possibilità per l'admin di abilitare l'uso degli sconti direttamente agli operatori o richiedere l'inserimento del PIN Amministratore per convalidarli.

### 3.2 Modulo Presa Ordine al Tavolo e Gestione Sconti (Operatore)
Interfaccia ottimizzata per l'uso mobile con una mano tra i tavoli.

* **Layout per dispositivo:** Nella schermata di login si può scegliere la visualizzazione PC o tablet/smartphone; la preferenza viene salvata sul dispositivo ed è modificabile anche dopo l'accesso. Le credenziali e le funzioni non cambiano.
  * PC mantiene menu e carrello affiancati. Tablet/smartphone usa controlli più grandi e un riepilogo carrello apribile dalla barra fissa in basso.
  * Nella visualizzazione tablet/smartphone la sezione sconti e omaggi è chiusa in un pulsante e si apre su richiesta; se è già applicato uno sconto, il pulsante ne mostra il tipo.

* **Modalità d’ordine per singolo ordine:** L’operatore sceglie la modalità prima della conferma. La modalità predefinita è assegnata dall’admin per utente ed edizione, ma l’operatore può passare a un’altra modalità tra quelle autorizzate per ogni ordine.
  * **Tavolo:** richiede numero tavolo, nome cliente e coperti. Il numero tavolo apre il tastierino numerico; **Invio/OK** porta in sequenza a Cliente e Coperti. I coperti partono da `0` e accettano qualsiasi intero maggiore o uguale a zero.
  * **Banco:** non richiede tavolo, cliente o coperti; adatta, per esempio, la vendita di una birra da ritirare direttamente al bar.
  * **Asporto:** richiede il numero del cercapersone, inseribile solo con cifre (da 1 a 12). Il codice viene salvato nell’ordine e stampato sui ticket dei reparti; l’attivazione della vibrazione richiederà un’integrazione con l’hardware dei cercapersone.
  * **Avvisi e validazione:** gli errori che impediscono la conferma (per esempio tavolo o cliente mancanti, coperti non validi, variazioni obbligatorie non selezionate o problemi nell'invio) sono mostrati in un popup rosso con il solo pulsante **OK**. Quando la modalità richiede i coperti e il valore è `0`, prima di inviare l'ordine appare un popup informativo di conferma: **Annulla** chiude l'avviso e lascia l'ordine modificabile; **Conferma e stampa** procede con invio e stampa.
* **Configurazione modalità, stampa e autorizzazioni:** L’admin può creare, modificare, riordinare, disattivare o eliminare modalità nella sagra selezionata e configurare quali tra tavolo, cliente, coperti e cercapersone sono obbligatori. Per ogni modalità può lasciare le sole comande interne, aggiungere un riepilogo completo per il cliente su una stampante scelta, oppure stampare entrambi come ticket separati. Se il riepilogo viene inviato alla stampante di un reparto, può sostituire solo la comanda di quel reparto; le comande degli altri reparti restano attive. Per ogni utente l’admin può autorizzare una o più modalità e sceglierne una come predefinita. Una modalità usata nello storico può essere disattivata ma non eliminata; lo storico conserva il nome della modalità usata. Le modalità non dipendono dalle categorie: uno stesso articolo può essere venduto al tavolo, al banco o da asporto.
* **Composizione Comanda (Carrello):**
  * Griglia prodotti divisa per categorie cromatiche con indicazione in tempo reale delle porzioni rimaste e disabilitazione automatica dei prodotti esauriti (giacenza = 0). Per gli articoli con variazione obbligatoria, il tocco apre la scelta e non aggiunge l'articolo finché l'operatore non seleziona una variazione.
  * Riepilogo ordine con tasti rapidi `+` / `-`, eliminazione riga e assegnazione delle variazioni per singola porzione. Se una quantità viene suddivisa tra variazioni diverse, ogni gruppo appare su una riga distinta.
* **Applicazione Sconti e Omaggi:**
  * Nel riepilogo ordine è presente la funzione **"Sconto / Omaggio"** con 3 modalità selezionabili (mutuamente esclusive per singolo ordine, con campo opzionale "Note/Motivo sconto", es. *Staff*, *Musicisti*):
    1. **Omaggio Bere:** Applica uno sconto del **100%** esclusivamente sugli articoli appartenenti alle categorie contrassegnate come *Bere/Bar*. Gli articoli food restano a prezzo pieno.
    2. **Omaggio Totale:** Applica uno sconto del **100%** sull'intero importo dello scontrino (netto da pagare = 0,00 €).
    3. **Sconto Percentuale (%):** Permette di selezionare una percentuale rapida (es. `10%`, `20%`, `30%`, `50%`) o inserire un valore numerico personalizzato (`1-100%`) da applicare al totale dell'ordine.
  * **Regola di Magazzino:** L'applicazione di qualsiasi sconto o omaggio **scala comunque le giacenze** dei prodotti ordinati, poiché le materie prime e le bevande vengono effettivamente erogate.
* **Gestione Pagamento (Flessibile):**
  * Il pagamento avviene prima della conferma e della stampa. Se la gestione resto è attiva per l'utente e il pagamento selezionato è **Contanti**, al click su **Conferma e stampa comanda** si apre un popup che mostra il totale dovuto, propone l'importo esatto e tagli/importi arrotondati per eccesso vicini al dovuto e consente l'inserimento manuale dell'importo ricevuto. Il resto è mostrato immediatamente; l'importo deve coprire il totale per poter confermare.
  * **Conferma** nel popup completa l'invio dell'ordine e avvia la stampa; **Annulla** chiude il popup, non invia né stampa l'ordine e lascia il carrello modificabile. Per POS/Carta, utenti senza la funzione e ordini con totale zero il flusso non apre il popup. L'importo ricevuto e il resto sono un ausilio temporaneo: non modificano i dati di pagamento, non vengono stampati e non sono conservati nello storico o nelle statistiche.
  * **Pagamento al momento:** sia il cameriere al tavolo sia l'addetto alla cassa registrano il pagamento prima di confermare e stampare l'ordine. Non è previsto l'invio di ordini "Da saldare".
  * **Satispay:** l'amministratore può configurare per ogni sagra il QR statico Satispay Business, caricando, sostituendo o rimuovendo un'immagine PNG/JPEG e abilitando il metodo. La copia della configurazione include il QR e la relativa abilitazione. In cassa l'operatore sceglie Satispay e, alla conferma dell'ordine con totale positivo, mostra il popup con QR e totale; il cliente inserisce l'importo nella propria app. Dopo aver verificato l'incasso su Satispay Business, l'operatore seleziona **Pagamento verificato** per registrare l'ordine e avviare le stampe; **Annulla** lascia il carrello modificabile. Per totale zero il popup non viene mostrato. SagraSoft non verifica automaticamente l'incasso né l'importo inserito dal cliente.
  * **Conferma e stampa comanda:** il comportamento dipende dalla regola configurata per la modalità d’ordine: sole comande interne, riepilogo completo sulla stampante scelta, oppure riepilogo e comanda come due ticket distinti. Se il riepilogo sostituisce la comanda di un reparto, le comande degli altri reparti restano attive.

### 3.3 Modulo Storico Ordini e Riepilogo Operatore
Ogni operatore dispone di una sezione personale ("I Miei Ordini") filtrata automaticamente sul proprio profilo.

* **Lista Cronologica Ordini:** Visualizzazione delle comande prese dall'operatore nella sagra attiva, dal più recente. Non è richiesto l'aggiornamento live: mentre consulta lo storico, l'operatore non sta inserendo nuovi ordini. Numero tavolo e nome cliente sono le informazioni visivamente principali; numero ordine è secondario. Sono inoltre mostrati coperti, orario, eventuale badge sconto/omaggio, importo netto e stato pagamento.
  * Toccando un ordine si apre un popup consultativo diviso in **Coperti**, **Bere** e **Cibo** (tutti gli articoli non classificati come bevande), con quantità, variazioni selezionate e importi delle righe.
* **Operazioni sugli Ordini Passati:**
  * **Ristampa Comanda:** Invio manuale di una nuova copia alle stampanti di reparto in caso di problemi tecnici (con dicitura automatica `*** RISTAMPA ***`).
  * **Aggiunta al Tavolo (sviluppo futuro):** Possibilità di creare rapidamente un nuovo ordine collegato a un tavolo già servito. Il nuovo ordine erediterà numero tavolo, nome cliente e numero coperti.
* **Riepilogo Personale Operatore:** Mostra numero ordini, coperti, valore degli sconti/omaggi e contante netto degli ordini pagati in contanti. In assenza di una gestione dei turni, il riepilogo è cumulativo per l'intera sagra attiva e non rappresenta la chiusura di uno specifico turno.

Lo storico identifica ogni ordine con la modalità usata e, quando presente, il numero del cercapersone.

### 3.4 Modulo Smistamento Comande e Stampa Termica LAN
Alla conferma dell'ordine, il sistema elabora e distribuisce i flussi di lavoro in parallelo.

* **Split Automatico per Reparto:** Un singolo ordine viene scomposto in base al reparto di destinazione dei singoli articoli (es. Cucina, Griglia, Bar).
* **Layout Ticket Reparto (ESC/POS 80mm):**
  * **Testata:** Modalità di servizio e solo i dati previsti dalla modalità (tavolo, cliente, coperti e/o numero cercapersone).
  * **Metadati:** Numero progressivo ordine, nome dell'operatore, data e ora.
  * **Corpo comanda:** Elenco quantità, nome piatto ed eventuali note/varianti evidenziate.
  * **Regola specifica Coperti:** Se la modalità richiede i coperti, il dato `COPERTI` viene stampato sul ticket dei reparti configurati con stampa coperti.
* **Profili e destinazioni di stampa:** ogni stampante usa il profilo associato. Il servizio applica il layout **Comanda interna** o **Riepilogo cliente** in base al tipo di ticket, anche quando entrambi escono dalla stessa stampante. Header, footer e dimensioni sono indipendenti tra i due layout.
* **Riepilogo cliente completo:** include tutte le voci ordinate, quantità, prezzo unitario e totale di riga, dati di servizio, eventuali sconti/omaggi e **Totale pagato**. Tavolo e coperti, quando previsti, sono riportati sulla stessa riga. Non mostra il totale lordo né il metodo di pagamento. Il riepilogo è configurabile per sagra e modalità d’ordine e ha una sola stampante di destinazione per modalità.
* **Avvio delle stampe:** il comando **Conferma e stampa comanda** genera i ticket interni per i reparti interessati, salvo il reparto esplicitamente sostituito dalla regola della modalità, e il riepilogo cliente se configurato. La scelta di sostituire o affiancare riguarda solo il reparto associato alla stampante del riepilogo; gli altri reparti continuano a ricevere le proprie comande. La ristampa include anche il riepilogo cliente originariamente emesso.
* **Monitor Cucina / KDS (Opzionale):** Schermata web per tablet/monitor di reparto che mostra le comande in coda in tempo reale con timer di attesa e pulsante per segnare l'ordine come "Pronto".

### 3.5 Modulo Statistiche, Filtri Multi-Operatore e Stampa Totali (Admin)
Strumento di controllo gestionale e contabile accessibile dall'amministratore.

* **Dashboard Statistiche Live:**
  * **KPI Generali:** Valore venduto lordo, **Totale Sconti e Omaggi concessi**, **Incasso Netto Reale**, numero ordini emessi, totale coperti serviti e scontrino medio.
  * **Ripartizione Incassi e Sconti:**
    * Suddivisione incassi netti per metodo di pagamento (**Contanti**, **POS/Carta**, **Satispay**).
    * Dettaglio valore scontato per tipologia (**Omaggio Bere**, **Omaggio Totale**, **Sconti %**).
  * **Analisi Articoli Venduti:** Tabella raggruppata per categoria che mostra per ogni voce di menu: quantità totale erogata (inclusi gli omaggi), valore lordo generato e giacenza residua. Per impostazione iniziale le quantità delle variazioni sono accorpate nel totale articolo; un flag permette di visualizzarle separate per variazione.
  * **Esportazione Excel:** La selezione corrente si esporta in un file `.xlsx` con un foglio **Articoli** e un foglio **Operatori**, rispettando i filtri attivi. Il foglio Articoli contiene la voce totale dei coperti, il totale di ciascun articolo e, se vendute, le righe di dettaglio per variazione. Il foglio Operatori contiene ordini, coperti, valore lordo, sconti/omaggi e importi netti per contanti, POS e totale incassato; eventuali importi non pagati sono indicati separatamente.
* **Sistema di Filtri Combinabili:**
  * **Filtro Temporale:** Selezione per singola sagra/edizione e per fascia oraria specifica (es. turno pranzo vs turno cena). I dati di edizioni diverse non vengono aggregati.
  * **Filtro Multi-Operatore:** Possibilità di selezionare tramite checkbox **tutti gli operatori**, un **singolo cameriere** oppure un **gruppo specifico di operatori** (es. solo i camerieri del turno serale). Tutti i KPI, gli sconti e le quantità vendute si aggiornano dinamicamente in base alla selezione.
* **Stampa Report su Stampante Termica LAN:**
  * **Stampa "Totali Attuali":** riepilogo finanziario, coperti e articoli venduti coerenti con i filtri selezionati; gli articoli sono accorpati o separati per variazione secondo il flag a schermo.
  * **Stampa "Riepilogo operatori":** ticket con tutti gli operatori selezionati, anche senza ordini, numero ordini, sconti e omaggi, contanti e totale da versare, completo di riga per la firma. È un riepilogo, non una chiusura o registrazione di versamento.
  * Entrambi i report stampano il nome della sagra e la data e ora della stampa; i filtri selezionati non vengono riportati sul ticket.

---

## 4. Requisiti Non Funzionali e Vincoli Tecnici

• Architettura Offline-First (LAN): L'intero sistema (Frontend, Backend, Database) risiede su un server locale collegato alla rete Wi-Fi/LAN della sagra. Nessuna dipendenza da servizi cloud esterni durante il servizio.
• Concorrenza e Integrità Dati: Gestione transazionale rigorosa sulle giacenze e sul calcolo degli sconti lato backend per garantire coerenza contabile al centesimo.
• Prestazioni: Tempo di risposta inferiore a 500 ms tra la conferma dell'ordine sul palmare e l'avvio della stampa sulle stampanti di rete.
• Resilienza: Mantenimento dello stato del carrello lato client (React) in caso di temporanea disconnessione Wi-Fi del palmare mentre l'operatore si sposta tra i tavoli.
