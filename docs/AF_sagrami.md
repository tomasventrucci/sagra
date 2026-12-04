# Documento di Analisi Funzionale (Rev. 2.0): Software Gestionale per Sagre

| Attributo | Dettaglio |
| :--- | :--- |
| **Versione** | 2.0 (Presa Ordine al Tavolo, Storico Operatore, Report Multi-Operatore e Sconti/Omaggi) |
| **Stack Target** | React (Frontend) + Node.js (Backend) + PostgreSQL (DB) |
| **Infrastruttura** | Rete Locale (LAN) Offline-First + Stampanti Termiche ESC/POS 80mm |

---

## 1. Obiettivo del Progetto e Contesto Operativo
Realizzare un'applicazione web mobile-first e touch-friendly per la gestione completa delle comande, dei pagamenti, degli omaggi/sconti, dei flussi di preparazione (cucina/bar) e della rendicontazione durante sagre ed eventi gastronomici.

Il sistema opera interamente in **rete locale (LAN)** per garantire continuità operativa totale anche in assenza di connessione internet. È progettato per essere utilizzato da volontari con formazione minima, privilegiando rapidità d'inserimento, prevenzione degli errori e chiarezza nelle stampe termiche.

---

## 2. Attori e Profili Utente
L'accesso al sistema avviene tramite selezione rapida del profilo e inserimento di un PIN numerico a 4 cifre.

* **Amministratore (Capo Sagra / Cassiere Capo):** Ha il controllo completo sul sistema. Configura il menu, gestisce le giacenze, associa le stampanti termiche ai reparti, imposta i permessi sugli sconti, monitora le statistiche in tempo reale ed esegue le chiusure di cassa e di turno.
* **Operatore Cassa / Cameriere (Palmare):** Raccoglie gli ordini direttamente ai tavoli tramite smartphone o tablet, applica eventuali omaggi o sconti, gestisce l'incasso, monitora lo storico delle proprie comande ed effettua ristampe o aggiunte ai tavoli.
* **Addetto Reparto (Cucina, Griglia, Bar, Pizzeria):** Riceve le comande smistate per competenza (su stampante termica LAN e/o monitor KDS) e gestisce la preparazione dei piatti e dei coperti.

---

## 3. Requisiti Funzionali per Modulo

### 3.1 Modulo Configurazione e Anagrafiche (Admin)
* **Gestione Eventi / Serate:** Possibilità di aprire e chiudere singole sessioni di lavoro (es. "Venerdì Sera", "Domenica Pranzo") per mantenere separati i conteggi pur conservando lo storico generale della sagra.
* **Gestione Categorie e Reparti:**
  * Ogni reparto sceglie una stampante già configurata; il reparto conserva l'opzione di stampa coperti, mentre IP, porta, code page e cicalino appartengono alla stampante.
  * Il listino completo è importabile ed esportabile in CSV. Per portare la configurazione su un altro database si esportano anche reparti e stampanti; gli articoli fanno riferimento a categoria e reparto tramite nome nel CSV.
  * Creazione di categorie di menu (es. Primi, Secondi, Contorni, Bevande, Dolci) con assegnazione di un **colore identificativo** e di un flag **"Categoria Bere/Bar"** (necessario per il calcolo automatico dell'Omaggio Bere).
  * Creazione e modifica dei reparti di produzione (es. Cucina, Griglia, Bar), con configurazione dell'**indirizzo IP e porta della stampante termica LAN**, stampa coperti e cicalino.
* **Gestione Utenti:** Creazione, modifica, cancellazione e disattivazione degli utenti; ogni profilo ha nome, PIN a 4 cifre e tipologia (Amministratore, Operatore, Reparto/Cucina).
* **Anagrafica Prodotti e Variazioni:**
  * Inserimento di nome piatto, prezzo unitario, categoria, reparto di stampa e stato (attivo/nascosto).
  * Possibilità di nascondere e riattivare un articolo senza cancellarlo, così lo storico degli ordini conserva i riferimenti al prodotto.
  * **Gestione Giacenze (Contapezzi):** Flag per attivare il conteggio porzioni disponibili. L'admin imposta la quantità iniziale e può aggiungere rifornimenti "al volo" durante il servizio.
  * **Variazioni:** Configurazione delle variazioni selezionabili per singolo articolo (es. *Fresca*, *Fuori frigo*, *Ben cotta*, *Senza cipolla*). Nel carrello l'operatore assegna una variazione a una porzione; se la riga contiene più porzioni, la quantità viene divisa in righe distinte per variazione.
* **Permessi Sconti:** Possibilità per l'admin di abilitare l'uso degli sconti direttamente agli operatori o richiedere l'inserimento del PIN Amministratore per convalidarli.

### 3.2 Modulo Presa Ordine al Tavolo e Gestione Sconti (Operatore)
Interfaccia ottimizzata per l'uso mobile con una mano tra i tavoli.

* **Dati Obbligatori di Testata Ordine:** Prima di inviare la comanda, l'operatore compila una maschera rapida contenente:
  * **Numero Tavolo:** Tastierino numerico rapido o selezione da griglia.
  * **Nome Cliente:** Campo testo breve (es. "Mario Rossi") per facilitare l'identificazione del cliente al tavolo.
  * **Numero Coperti:** Selettore rapido (`+` / `-` o tasti numerici `1-10`). Questo dato è operativo: serve al reparto Bar/Sala per preparare immediatamente il numero corretto di bicchieri, posate e caraffe.
* **Composizione Comanda (Carrello):**
  * Griglia prodotti divisa per categorie cromatiche con indicazione in tempo reale delle porzioni rimaste e disabilitazione automatica dei prodotti esauriti (giacenza = 0).
  * Riepilogo ordine con tasti rapidi `+` / `-`, eliminazione riga e assegnazione delle variazioni per singola porzione. Se una quantità viene suddivisa tra variazioni diverse, ogni gruppo appare su una riga distinta.
* **Applicazione Sconti e Omaggi:**
  * Nel riepilogo ordine è presente la funzione **"Sconto / Omaggio"** con 3 modalità selezionabili (mutuamente esclusive per singolo ordine, con campo opzionale "Note/Motivo sconto", es. *Staff*, *Musicisti*):
    1. **Omaggio Bere:** Applica uno sconto del **100%** esclusivamente sugli articoli appartenenti alle categorie contrassegnate come *Bere/Bar*. Gli articoli food restano a prezzo pieno.
    2. **Omaggio Totale:** Applica uno sconto del **100%** sull'intero importo dello scontrino (netto da pagare = 0,00 €).
    3. **Sconto Percentuale (%):** Permette di selezionare una percentuale rapida (es. `10%`, `20%`, `30%`, `50%`) o inserire un valore numerico personalizzato (`1-100%`) da applicare al totale dell'ordine.
  * **Regola di Magazzino:** L'applicazione di qualsiasi sconto o omaggio **scala comunque le giacenze** dei prodotti ordinati, poiché le materie prime e le bevande vengono effettivamente erogate.
* **Gestione Pagamento (Flessibile):**
  * Supporto al **pagamento immediato al tavolo** (Contanti, POS mobile, o chiusura diretta a 0,00 € per gli Omaggi Totali) con calcolatore automatico del resto tramite tagli rapidi (10€, 20€, 50€).
  * Supporto al **pagamento posticipato** (ordine inviato in preparazione con stato "Da saldare", incassato successivamente alla cassa centrale ricercando per numero tavolo o nome cliente).

### 3.3 Modulo Storico Ordini e Chiusura Turno Operatore
Ogni operatore dispone di una sezione personale ("I Miei Ordini") filtrata automaticamente sul proprio profilo.

* **Lista Cronologica Ordini:** Visualizzazione in tempo reale delle comande prese dall'operatore durante la serata, con dettaglio di: numero ordine, tavolo, nome cliente, numero coperti, orario, eventuale badge sconto/omaggio applicato, importo netto e stato pagamento.
* **Operazioni sugli Ordini Passati:**
  * **Ristampa Comanda:** Invio manuale di una nuova copia alle stampanti di reparto in caso di problemi tecnici (con dicitura automatica `*** RISTAMPA ***`).
  * **Aggiunta al Tavolo:** Possibilità di creare rapidamente un nuovo ordine collegato a un tavolo già servito, ereditando automaticamente numero tavolo e nome cliente.
* **Riepilogo Personale Operatore:** Vista sintetica con il totale degli ordini presi, i coperti serviti, il valore degli sconti/omaggi concessi e l'ammontare esatto del **contante netto incassato** che l'operatore deve versare al cassiere capo a fine turno.

### 3.4 Modulo Smistamento Comande e Stampa Termica LAN
Alla conferma dell'ordine, il sistema elabora e distribuisce i flussi di lavoro in parallelo.

* **Split Automatico per Reparto:** Un singolo ordine viene scomposto in base al reparto di destinazione dei singoli articoli (es. Cucina, Griglia, Bar).
* **Layout Ticket Reparto (ESC/POS 80mm):**
  * **Testata ad alta leggibilità (carattere ingrandito):** Numero Tavolo, Nome Cliente, Numero Coperti.
  * **Metadati:** Numero progressivo ordine, nome dell'operatore, data e ora.
  * **Corpo comanda:** Elenco quantità, nome piatto ed eventuali note/varianti evidenziate.
  * **Regola specifica Coperti:** Il dato `COPERTI` viene sempre stampato in evidenza sul ticket del **Bar/Sala** (per preparare bicchieri e posate) e sullo scontrino riepilogativo.
* **Dettaglio Sconti sullo Scontrino Riepilogativo:** Se sull'ordine è stato applicato uno sconto o omaggio, lo scontrino cliente/cassa riporta chiaramente: `Totale Lordo`, `Tipo Sconto/Omaggio` (es. *Omaggio Bere*, *Omaggio Totale*, *Sconto 20%*), `Importo Scontato` e `Totale Netto Pagato`.
* **Monitor Cucina / KDS (Opzionale):** Schermata web per tablet/monitor di reparto che mostra le comande in coda in tempo reale con timer di attesa e pulsante per segnare l'ordine come "Pronto".

### 3.5 Modulo Statistiche, Filtri Multi-Operatore e Stampa Totali (Admin)
Strumento di controllo gestionale e contabile accessibile dall'amministratore.

* **Dashboard Statistiche Live:**
  * **KPI Generali:** Valore venduto lordo, **Totale Sconti e Omaggi concessi**, **Incasso Netto Reale**, numero ordini emessi, totale coperti serviti e scontrino medio.
  * **Ripartizione Incassi e Sconti:**
    * Suddivisione incassi netti per metodo di pagamento (**Contanti**, **POS/Carta**).
    * Dettaglio valore scontato per tipologia (**Omaggio Bere**, **Omaggio Totale**, **Sconti %**).
  * **Analisi Articoli Venduti:** Tabella raggruppata per categoria che mostra per ogni voce di menu: quantità totale erogata (inclusi gli omaggi), valore lordo generato e giacenza residua.
* **Sistema di Filtri Combinabili:**
  * **Filtro Temporale:** Selezione per singola serata/evento o per fascia oraria specifica (es. turno pranzo vs turno cena).
  * **Filtro Multi-Operatore:** Possibilità di selezionare tramite checkbox **tutti gli operatori**, un **singolo cameriere** oppure un **gruppo specifico di operatori** (es. solo i camerieri del turno serale). Tutti i KPI, gli sconti e le quantità vendute si aggiornano dinamicamente in base alla selezione.
* **Stampa Report su Stampante Termica LAN:**
  * **Stampa "Totali Attuali":** Invio diretto su rotolo termico da 80mm del riepilogo finanziario (Totale Lordo, dettaglio Sconti/Omaggi, Incasso Netto diviso per Contanti/POS), dei coperti e dell'elenco completo delle quantità vendute per singolo articolo, coerente con i filtri attivi a schermo.
  * **Stampa "Chiusura Turno Operatore/i":** Ticket compatto con i nomi degli operatori selezionati, il numero di ordini gestiti, gli omaggi concessi e il **totale contanti netti** da versare in cassa centrale, completo di riga per la firma di convalida.

---

## 4. Requisiti Non Funzionali e Vincoli Tecnici

• Architettura Offline-First (LAN): L'intero sistema (Frontend, Backend, Database) risiede su un server locale collegato alla rete Wi-Fi/LAN della sagra. Nessuna dipendenza da servizi cloud esterni durante il servizio.
• Concorrenza e Integrità Dati: Gestione transazionale rigorosa sulle giacenze e sul calcolo degli sconti lato backend per garantire coerenza contabile al centesimo.
• Prestazioni: Tempo di risposta inferiore a 500 ms tra la conferma dell'ordine sul palmare e l'avvio della stampa sulle stampanti di rete.
• Resilienza: Mantenimento dello stato del carrello lato client (React) in caso di temporanea disconnessione Wi-Fi del palmare mentre l'operatore si sposta tra i tavoli.
