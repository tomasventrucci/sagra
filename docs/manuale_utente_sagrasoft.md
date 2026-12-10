![Logo SagraSoft](../client/public/branding/logo-completo.png)

# SagraSoft — Manuale utente

**Destinatari:** amministratori e operatori di sagre, feste e stand gastronomici.  
**Aggiornato:** 8 dicembre 2026.

Questo manuale descrive l'applicazione attuale. Presuppone che il server e il database siano già avviati e configurati da chi gestisce l'installazione. Le funzioni ancora da sviluppare sono indicate nell'ultima sezione.

## 1. A cosa serve SagraSoft

SagraSoft aiuta a configurare il menu di una sagra, prendere ordini, registrare il pagamento e inviare le comande alle stampanti di reparto. L'amministratore può consultare gli incassi e le quantità vendute.

L'applicazione funziona sulla rete locale della sagra: il PC server ospita applicazione e database, le stampanti sono collegate alla rete e gli operatori accedono da PC, tablet o smartphone. Durante il servizio il server e la rete locale devono rimanere accesi.

### Ruoli

- **Amministratore:** configura sagre, articoli, stampanti, modalità e utenti; consulta le statistiche. Non usa la schermata di cassa con il profilo amministratore.
- **Operatore:** prende e incassa gli ordini, invia le stampe e consulta il proprio storico.
- **Reparto / Cucina:** è una tipologia di utente configurabile dall'amministratore.

## 2. Accesso

1. Apri nel browser l'indirizzo di SagraSoft comunicato da chi gestisce il server. Sul PC server può essere `http://localhost:3000`; da un altro dispositivo usa l'indirizzo di rete del server e la porta configurata, per esempio `http://192.168.1.10:3000`. L'indirizzo è un esempio, non quello necessariamente in uso.
2. Scegli **PC** oppure **Tablet / smartphone**. La scelta cambia la disposizione dei comandi e può essere modificata dopo l'accesso.
3. Seleziona il tuo nome e inserisci il PIN a quattro cifre. L'accesso viene tentato dopo la quarta cifra.

Se l'utente è già connesso, scegli **Annulla** per lasciare attiva la postazione precedente oppure **Procedi** per spostare l'accesso. La bozza dell'ordine viene sincronizzata sul server e caricata sulla nuova postazione. Se la vecchia postazione non conferma la sincronizzazione, un avviso segnala che le ultime modifiche potrebbero mancare: controlla l'ordine prima di confermarlo. Un'eventuale copia locale non sincronizzata può essere recuperata dalla vecchia scheda al successivo accesso; viene chiesto quale versione usare.
4. Per cambiare utente, usa **Esci** e accedi con il nuovo profilo.

Se il dispositivo non apre la pagina, verifica che sia collegato alla stessa rete del server e chiedi al responsabile di controllare indirizzo, servizio e firewall Windows sulla rete privata.

## 3. Prima configurazione: percorso consigliato

Prepara nome della sagra, elenco articoli e prezzi, reparti, indirizzi IP delle stampanti e nomi degli operatori. Accedi come amministratore e segui questo ordine:

1. Crea la sagra e selezionala per la configurazione.
2. Crea o modifica i **profili di stampa**, poi configura le **stampanti** e invia una stampa di prova.
3. In **Articoli**, crea i **reparti** e assegna a ciascuno una stampante; crea poi le **categorie**.
4. Inserisci gli **articoli**, con prezzo, categoria, reparto e variazioni.
5. In **Modalità ordine**, configura i dati richiesti e le eventuali stampe riepilogative.
6. In **Utenti**, crea gli operatori e assegna categorie e modalità per la sagra.
7. Attiva la sagra e verifica il flusso con un ordine di prova prima di iniziare il servizio. Gli ordini di prova incidono su storico, statistiche e giacenze: usa un'edizione o dati destinati alle prove.

## 4. Sagre ed edizioni

In **Sagre** puoi creare un'edizione, per esempio “Festa 2026”. Puoi partire da una configurazione vuota oppure attivare **Copia configurazione** e scegliere un'edizione sorgente. La copia riporta menu e configurazione, mentre le giacenze vengono azzerate.

Il pulsante **Configura** seleziona l'edizione su cui l'amministratore lavora. **Attiva** sceglie invece l'edizione visibile agli operatori: una sola sagra è attiva alla volta. Il cambio di sagra attiva comporta la pulizia dei carrelli aperti; coordinati con gli operatori prima del cambio.

Puoi rinominare un'edizione tramite **Modifica**. Un'edizione non attiva può essere eliminata previa conferma: l'eliminazione rimuove anche i suoi dati e ordini. La sagra attiva non può essere eliminata.

### Preparare l'edizione successiva

Per riutilizzare il menu, crea “Festa 2027”, scegli **Copia configurazione** e seleziona “Festa 2026”. Controlla stampanti, modalità, utenti, prezzi e giacenze prima di attivare la nuova edizione. Per partire da zero, lascia disattivata la copia.

## 5. Stampanti e profili di stampa

### 5.1 Crea un profilo

Apri **Stampanti → Profili stampa**. Un profilo stabilisce l'aspetto dei ticket prodotti dalla stampante a cui viene associato. Creane uno nuovo oppure modifica un profilo presente.

Ogni profilo contiene due configurazioni distinte:

- **Comanda interna:** ticket per i reparti, con gli articoli da preparare.
- **Riepilogo cliente:** ticket con tutte le voci dell'ordine, prezzi ed eventuali sconti.

In entrambe trovi le schede **Header**, **Dati ordine**, **Lista articoli** e **Footer**. Per ciascuna puoi scegliere dimensione, Font A o B e l'opzione **Stampa in maiuscolo**. Nelle schede Header e Footer inserisci il testo facoltativo: se è vuoto, non viene stampato. In Dati ordine scegli quali informazioni mostrare, come servizio, tavolo, cliente, coperti, cercapersone, operatore, numero ordine e ora. Un campo non previsto dalla modalità non appare. Nel riepilogo puoi inoltre scegliere l'allineamento dei calcoli prezzo.

Font A e B sono stati provati sulle Sewoo SLK-TS100 e LK-T32EB; l'aspetto e la larghezza dipendono anche dal dispositivo e dalla carta. Verifica le scelte con un ticket di prova e un ordine di prova.

### 5.2 Configura una stampante

1. Apri **Stampanti → Stampanti** e compila **Nuova stampante**.
2. Dai un nome riconoscibile, per esempio “Bar” o “Cucina”. Scegli marca e modello, inserisci l'indirizzo IP e la porta, e associa un profilo di stampa.
3. Imposta code page e cicalino secondo il dispositivo; salva con **Crea stampante**.
4. Nella lista usa **Stampa prova** e controlla che il ticket esca dalla stampante giusta. **Modifica** apre un popup per aggiornare i dati.

La stampante deve essere raggiungibile dal server sulla rete. Un profilo associato non può essere eliminato finché non viene riassegnato; anche le stampanti usate da reparti o modalità devono essere riassegnate prima della rimozione.

### 5.3 Avvisi di stato

Il server controlla periodicamente le stampanti attive della sagra attiva. Un popup segnala problemi rilevati, identificando stampante e indirizzo IP; un avviso informa del ripristino. Dopo la creazione o modifica di una stampante attiva viene eseguito anche un controllo mirato.

Se appare un errore, controlla alimentazione, cavo di rete, coperchio e carta. Il controllo aiuta a rilevare i problemi, ma una stampante raggiungibile non garantisce da sola che un ticket sia stato effettivamente consegnato: verifica la stampa.

## 6. Reparti, categorie e articoli

Apri **Articoli**: le schede disponibili sono **Reparti**, **Categorie**, **Articoli** e **Listino**.

### 6.1 Reparti

Un reparto indica dove preparare un articolo, per esempio Cucina, Griglia o Bar. In **Reparti**, inserisci il nome, scegli una stampante configurata e, se necessario, attiva **Stampa coperti**. Salva il reparto. Per modificarlo usa il pulsante **Modifica** della lista.

### 6.2 Categorie

Una categoria raggruppa gli articoli sullo schermo, per esempio Primi o Bevande. In **Categorie** inserisci nome, colore e ordine di visualizzazione. Attiva **Categoria bevande** per le categorie a cui deve applicarsi l'eventuale **Omaggio Bere**. Una categoria che contiene articoli non può essere eliminata finché questi non vengono spostati.

### 6.3 Articoli e giacenze

1. In **Articoli** inserisci nome e prezzo.
   Puoi aggiungere una descrizione facoltativa fino a 500 caratteri, ad esempio gli ingredienti. L'operatore la consulta dal pulsante informazioni sulla tessera nel menu; non viene stampata.
2. Scegli categoria e reparto di preparazione.
3. Se le porzioni sono limitate, attiva **Gestisci giacenza** e inserisci la quantità disponibile. Gli articoli esauriti non sono selezionabili dagli operatori.
4. Configura eventuali variazioni e salva con **Crea articolo**.

In **Listino** puoi cercare e modificare gli articoli, gestirne visibilità e giacenza. Nascondere un articolo lo rimuove dal menu operativo mantenendo i riferimenti allo storico.

### 6.4 Variazioni e supplementi

Nella creazione o modifica di un articolo, usa **Aggiungi variazione**, inserisci il nome e lascia attiva la voce se deve essere selezionabile. Per esempio, per “Acqua” aggiungi “Fresca” e “Fuori frigo”.

Attiva **Variazione obbligatoria** se l'operatore deve sceglierne una prima di aggiungere l'articolo. La scelta richiede almeno una variazione attiva. Per una variazione a pagamento, attiva **Variazione con prezzo** e inserisci il supplemento: piadina €5,00 più cipolla €0,50 diventa €5,50 per unità. Le variazioni senza supplemento costano €0.

Sconti e omaggi si calcolano sul prezzo comprensivo del supplemento. Il prezzo applicato viene conservato nell'ordine; cambiare successivamente il listino non cambia gli importi degli ordini già registrati.

### 6.5 Importazione ed esportazione CSV

Nel **Listino** puoi esportare gli articoli in CSV e importare un listino. Il nuovo formato include `codice_articolo`, nome, prezzo, categoria, reparto, stato, giacenza e variazioni con supplementi. I vecchi CSV senza codice non sono supportati. Il codice identifica l'articolo nella sagra e viene conservato quando si copia un'edizione; per un nuovo articolo viene generato se lasciato vuoto e può essere modificato nel form.

1. Prepara categorie e reparti nella sagra di destinazione e seleziona **Importa CSV**.
2. Controlla l'anteprima: per ogni riga sono indicati codice, prezzo, variazioni e azione **Crea** o **Aggiorna**. Le corrispondenze categoria/reparto vengono proposte per nome; scegli manualmente quelle mancanti o ambigue.
3. Correggi nel file eventuali errori segnalati e selezionalo nuovamente. Quando tutte le righe sono valide, premi **Conferma importazione**. Il salvataggio avviene per l'intero file: se una riga non è valida, nessuna viene salvata.
4. Se un articolo è cambiato dopo l'anteprima, ricarica il listino e ripeti l'importazione. Controlla il risultato prima del servizio.

Le sezioni dedicate permettono anche di esportare categorie, reparti e stampanti in file separati.

## 7. Modalità d'ordine e destinazioni di stampa

Una modalità stabilisce quali dati inserire e come stampare. L'amministratore può creare o modificare le modalità nella sezione **Modalità ordine** della sagra selezionata. Per ciascuna scegli se richiedere tavolo, cliente, coperti e cercapersone; il cercapersone accetta cifre.

Esempi:

| Modalità | Dati richiesti | Uso |
|---|---|---|
| Tavolo | Tavolo, cliente e coperti | Il cameriere prende l'ordine al tavolo. |
| Banco | Nessuno dei quattro campi | Il cliente acquista una bevanda da ritirare al bar. |
| Asporto | Cercapersone | L'ordine viene identificato dal numero assegnato al cliente. |

Questi sono esempi configurabili, non requisiti fissi. L'inserimento del numero cercapersone non attiva automaticamente la vibrazione del dispositivo.

### 7.1 Scegliere cosa stampare

Per ciascuna modalità puoi lasciare solo le comande dei reparti oppure scegliere una stampante per il riepilogo cliente:

1. **Solo comande:** nessuna stampante per il riepilogo; ogni reparto interessato riceve la propria comanda.
2. **Solo riepilogo per un reparto:** scegli la stampante del riepilogo e il reparto di cui sostituire la comanda. Gli altri reparti continuano a ricevere le proprie comande.
3. **Comanda e riepilogo separati:** scegli la stampante del riepilogo e mantieni le comande. La stampante interessata può ricevere due ticket distinti.

Esempio: selezionando la stampante Bar e sostituendo la comanda del Bar, il Bar riceve il riepilogo completo; Cucina continua a ricevere la propria comanda. I due tipi di ticket usano i rispettivi layout del profilo associato alla stampante.

## 8. Utenti e abilitazioni

In **Utenti** crea un account con nome, PIN a quattro cifre e tipologia. Per un operatore puoi attivare **Aiuto per il calcolo del resto**. Il PIN deve essere comunicato al diretto interessato.

Per modificare un utente, scegli **Modifica** e usa le schede:

- **Dati:** nome, tipologia, nuovo PIN e aiuto per il resto.
- **Categorie:** seleziona quelle accessibili nella sagra scelta e salva.
- **Modalità:** abilita una o più modalità e scegline una predefinita, poi salva.
- **Attiva / disattiva:** gestisci l'accesso ed eventualmente elimina l'utente, quando consentito.

Se l'utente non vede una categoria o una modalità, verifica sia che sia attiva nella sagra sia che gli sia stata assegnata. Dopo una modifica al profilo, l'operatore potrebbe dover effettuare nuovamente l'accesso.

### Configurare Satispay

Seleziona la sagra da configurare e apri **Pagamenti**. Carica il QR code Satispay Business dell'attività (PNG o JPEG, massimo 1 MB), controlla che sia leggibile, abilita Satispay e premi **Salva**. Puoi sostituire o eliminare il QR; per applicare le modifiche premi nuovamente **Salva**. La copia della configurazione di una sagra include anche queste impostazioni: verifica che il QR appartenga all'attività corretta.

## 9. Prendere e pagare un ordine

1. Accedi come operatore e verifica il nome della sagra attiva.
2. Seleziona la modalità autorizzata per quell'ordine e inserisci i campi richiesti. Per il tavolo sono previste solo cifre; i coperti partono da zero e possono essere modificati.
3. Scegli una categoria e tocca gli articoli. Se una variazione è obbligatoria, selezionala prima di aggiungere l'articolo.
4. Nel riepilogo modifica le quantità con `+` e `−`. Su tablet/smartphone apri il carrello dalla barra dedicata.
5. Se serve, apri **Sconti e omaggi** e scegli l'opzione appropriata: nessuno, omaggio bere, omaggio totale o sconto percentuale. Gli omaggi scalano comunque le eventuali giacenze.
6. Seleziona **Contanti**, **POS / Carta** oppure **Satispay** se abilitato. Incassa il pagamento prima della conferma.
7. Premi **Conferma e stampa comanda** e rispondi agli eventuali avvisi. Quando la modalità richiede i coperti e sono zero, puoi annullare e correggere l'ordine oppure confermare. Con Satispay e totale positivo compare il QR: il cliente lo inquadra e inserisce l'importo. Verifica l'incasso su Satispay Business, poi scegli **Pagamento verificato**; **Annulla** lascia l'ordine modificabile.

Se è attivo l'aiuto per il resto e il totale in contanti è positivo, si apre il popup **Importo ricevuto**. Scegli l'importo esatto o un importo suggerito, oppure digitalo: il resto compare subito. **Annulla** torna all'ordine; **Conferma e stampa** procede quando l'importo copre il totale. Il valore ricevuto e il resto sono un aiuto temporaneo, non una nuova voce dell'ordine.

### Applicare una variazione a una o più unità

Nel carrello tocca il nome di una riga che dispone di variazioni e scegli quella desiderata. Se la quantità è maggiore di uno, scegli **Solo un’unità** oppure **Tutta la quantità**. Nel primo caso la porzione con variazione appare su una riga distinta; puoi ripetere l'operazione per altre porzioni. Controlla il prezzo aggiornato prima di incassare.

### Dopo la conferma

Il sistema registra l'ordine e invia i ticket secondo le regole della modalità. Per il servizio al tavolo normalmente partono le comande ai reparti; per la cassa può essere previsto anche il riepilogo cliente. Controlla gli avvisi di stampa e, in caso di problema, avvisa il responsabile.

## 10. Storico e ristampa

L'operatore apre **Ordini / Storico** per vedere i propri ordini della sagra attiva. Tocca un ordine per aprire il riepilogo consultativo, organizzato in coperti, bere e cibo. Usa **Ristampa** quando serve una copia: i ticket riportano la dicitura di ristampa e seguono le destinazioni registrate per l'ordine originale.

Lo storico non si aggiorna automaticamente mentre è aperto. Il riepilogo personale è cumulativo per la sagra attiva: non equivale a una chiusura di turno con orari predefiniti.

## 11. Statistiche ed esportazione

Come amministratore, apri **Statistiche** e scegli l'edizione, il periodo e gli operatori da includere. La schermata mostra ordini, coperti, valore lordo, sconti, incasso netto e suddivisione per pagamento.

La lista articoli mostra per impostazione iniziale i totali accorpati. Attiva **Mostra dettaglio variazioni** per vedere le singole voci. I supplementi sono già inclusi nel valore lordo e vengono indicati anche separatamente: non vanno sommati una seconda volta.

**Esporta Excel (.xlsx)** produce un file con fogli Articoli e Operatori secondo i filtri selezionati. Puoi scegliere una stampante e inviare **Stampa totali attuali** oppure **Stampa riepilogo operatori**. I report usano i filtri selezionati senza stamparli; il riepilogo non chiude un turno e non registra versamenti. La stampa dei totali segue anche la scelta di mostrare o meno il dettaglio delle variazioni.

## 12. Problemi frequenti

| Problema | Cosa controllare |
|---|---|
| Non riesco ad accedere | Utente attivo, PIN corretto e server raggiungibile. |
| Tablet non collegato | Stessa rete del server, indirizzo e porta corretti, servizio avviato e firewall Windows. |
| Articolo assente | Sagra attiva, articolo visibile, giacenza e categoria abilitata all'utente. |
| Modalità assente | Modalità attiva e assegnata all'utente nella sagra selezionata. |
| La stampante non stampa | Alimentazione, carta, coperchio, rete, IP/porta, profilo e associazione al reparto. Esegui una stampa di prova. |
| Manca una comanda di reparto | Controlla la regola del riepilogo nella modalità: potrebbe sostituire proprio quella comanda. |
| Il prezzo è diverso dal previsto | Controlla prezzo base, supplemento della variazione, quantità ed eventuali sconti. |

## 13. Glossario

- **Sagra / edizione:** configurazione e dati di una manifestazione o di una sua edizione.
- **Categoria:** gruppo di articoli visibile nel menu, come Primi o Bevande.
- **Reparto:** destinazione di preparazione, associata a una stampante.
- **Variazione:** scelta relativa a un articolo; può essere obbligatoria o avere un supplemento.
- **Modalità ordine:** insieme di campi richiesti e regole di stampa per un tipo di servizio.
- **Profilo di stampa:** configurazione di contenuti e aspetto dei ticket associata a una stampante.
- **Comanda:** ticket destinato al reparto con gli articoli da preparare.
- **Riepilogo cliente:** ticket completo con articoli, prezzi e totale pagato.

## 14. Scheda rapida per l'operatore

1. Accedi con il tuo PIN e controlla la sagra attiva.
2. Seleziona la modalità e inserisci i dati richiesti.
3. Aggiungi articoli e variazioni; controlla quantità e totale.
4. Incassa, scegli Contanti o POS e premi **Conferma e stampa comanda**.
5. Se compare il calcolo del resto, inserisci quanto ricevuto, consegna il resto e conferma.
6. In caso di problemi, controlla gli avvisi e usa lo storico per consultare o ristampare l'ordine.

## 15. Funzioni pianificate

Il backup automatico su USB, i log su file, la gestione con SuperAdmin e database separati per Pro Loco, l'aggiunta rapida a un tavolo già servito e il monitor di reparto KDS sono proposte future. Non considerarli disponibili in questa versione. Per le note progettuali consulta [Sviluppi futuri](sviluppi_futuri.md).
