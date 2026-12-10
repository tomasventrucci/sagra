# Installazione Windows — versione sperimentale

Queste istruzioni servono a verificare il wizard su un computer di prova. Il programma e le procedure di aggiornamento non sono ancora validati per un uso di produzione.

## Preparazione

- Usa un PC Windows x64 di prova con un account amministratore e una copia di sicurezza dei dati presenti.
- Verifica che la porta TCP 3000 sia libera. Se scegli una nuova istanza PostgreSQL dedicata deve essere libera anche la porta 55432.
- Se usi PostgreSQL già installato, servono porta locale, password dell'utente `postgres` e cartella `bin` contenente `pg_dump.exe` e `pg_restore.exe`. Il server deve essere almeno PostgreSQL 15 e i programmi devono avere la stessa versione principale del server. I nomi di database `sagrasoft` e ruolo `sagrasoft_app` devono essere liberi: il wizard si ferma se esistono già.
- Il wizard completo contiene i componenti per la prima installazione offline. Il wizard leggero può usare la cartella `componenti` accanto all'eseguibile oppure scaricare quelli mancanti, se il download è abilitato.

## Prima installazione

1. Copia il wizard sul PC di prova e avvialo come amministratore.
2. Scegli il nome e un PIN di quattro cifre per il primo amministratore di SagraSoft. Il PIN di SagraSoft è distinto dalla password PostgreSQL.
3. Scegli un'istanza PostgreSQL dedicata oppure quella già installata. Per quest'ultima, inserisci porta, cartella `bin` e password di `postgres` direttamente nel wizard; non comunicarla ad altri. Il nome del servizio Windows è facoltativo e, se presente, permette di impostare la dipendenza di avvio.
4. Decidi se consentire il download dei componenti mancanti e se abilitare la porta 3000 in ingresso sul profilo firewall **Privato**. Un profilo di rete pubblico non viene modificato.
5. Attendi il completamento. Il server è previsto come servizio Windows e la configurazione viene salvata in `%ProgramData%\SagraSoft`; non vengono caricati articoli, utenti o ordini dimostrativi.
6. Sullo stesso PC apri `http://localhost:3000`, accedi con il nuovo amministratore e configura la prima sagra. Da un altro dispositivo sulla stessa rete privata usa l'indirizzo IP del PC server, per esempio `http://192.168.1.10:3000`.

Il percorso con PostgreSQL già esistente crea soltanto un database e un ruolo dedicati a SagraSoft e non modifica i database già presenti. Il percorso dedicato si ferma se rileva un PostgreSQL preesistente, per evitare interferenze. In caso di errore durante una prima installazione possono rimanere cartelle, database, ruoli o servizi parziali: non eliminare risorse senza prima verificarne l'origine e conservarne i dati.

## Aggiornamento

Assicurati che gli operatori abbiano terminato il servizio prima di avviare l'aggiornamento. Esegui il nuovo wizard sul computer su cui SagraSoft è già installato: il programma riconosce l'installazione e non richiede nuovamente il PIN. Lo script arresta il servizio SagraSoft, confronta l'impronta dello schema registrata con quella del nuovo pacchetto e crea un backup PostgreSQL nella cartella `%ProgramData%\SagraSoft\backups`, senza sovrascrivere backup esistenti. Dopo aver copiato la nuova versione prova ad avviare il servizio; se qualcosa va storto tenta di riavviare quella precedente.

La verifica di leggibilità del backup non sostituisce una prova completa di ripristino. Se lo schema è cambiato o non è riconosciuto, il wizard interrompe l'aggiornamento e non esegue `init.sql` sul database esistente. Una procedura sicura per futuri aggiornamenti con modifiche allo schema deve ancora essere progettata e verificata.

## Generazione di una nuova versione

Le istruzioni per generare il wizard dal progetto sono in [installer/README.md](../installer/README.md). La generazione usa gli strumenti già presenti, senza invocare comandi npm. I componenti e le versioni vanno verificati prima di ogni rilascio; il wizard sperimentale non è ancora firmato digitalmente.

I comandi per generare il pacchetto e rimuovere manualmente il servizio sono raccolti in [comandi Windows](../installer/comandi_windows.md).
