# Installazione Windows: lavoro in corso

Per i comandi pronti da copiare, vedere [comandi Windows](comandi_windows.md).

L'obiettivo è un'installazione guidata utilizzabile anche in modalità ibrida: i componenti disponibili in una cartella locale vengono verificati e usati senza rete; quelli mancanti possono essere scaricati soltanto quando il download è abilitato. Una distribuzione completamente offline dovrà includere tutti i componenti necessari, mentre una distribuzione leggera potrà recuperarli online. Durante il funzionamento SagraSoft non dipenderà da Internet.

**Versione sperimentale: non distribuire né utilizzare su un computer di produzione prima delle verifiche complete.** Il wizard e gli script di installazione/aggiornamento sono preparati, ma devono ancora essere provati su un PC Windows dedicato. La gestione delle licenze rimane uno sviluppo futuro separato.

## Componenti preparati

- `dependencies.json` indica versioni, fonti HTTPS e checksum SHA-256 per l'installer PostgreSQL Windows x64 e il wrapper di servizio WinSW. Gli hash vanno riesaminati insieme alle versioni prima di ogni rilascio. Fonti: [EDB PostgreSQL](https://www.enterprisedb.com/downloads/postgres-postgresql-downloads) e [release WinSW](https://github.com/winsw/winsw/releases/tag/v2.14.2).
- `Resolve-Dependencies.ps1` verifica prima i file nella destinazione e poi, se indicata, in una cartella sorgente. In assenza di file validi può scaricare i componenti indicati nel manifest solo con `-AllowDownload`; ogni file è verificato prima dell'uso. Se un componente manca e il download non è consentito, la procedura si interrompe con un errore. Il manifest dev'essere distribuito insieme allo script e protetto da modifiche non autorizzate: un checksum non verifica l'autenticità se viene modificato anche il manifest.
- `bootstrap-db.cjs` inizializza un **nuovo database** e un ruolo applicativo dedicato su PostgreSQL locale, applica `init.sql` e crea il primo amministratore. Non importa `insert-test.sql`. Prima controlla che database e ruolo non esistano già e si ferma se trova un conflitto. Le credenziali e il PIN devono essere forniti tramite stdin da un processo chiamante, non come argomenti o file nel repository. In caso di errore dopo la creazione, eventuali risorse parziali restano da verificare: non vengono eliminate automaticamente.
- `Build-Payload.ps1` compila server e client usando gli strumenti già presenti nel progetto, copia il runtime Node x64 e prepara il payload in una cartella nuova. Non usa comandi npm e non include `.env` o i dati di test. `copy-production.cjs` raccoglie le dipendenze di produzione già installate, comprese quelle annidate.
- `check-update.cjs` verifica che l'impronta di `init.sql` registrata dal bootstrap corrisponda a quella del nuovo payload e crea un backup PostgreSQL in formato custom senza sovrascrivere file esistenti. Controlla che l'archivio sia elencabile con `pg_restore --list`: questo controllo non sostituisce una prova completa di ripristino. La verifica confronta l'impronta registrata, non analizza le modifiche manuali allo schema. Se l'impronta manca o differisce, l'aggiornamento si ferma: non esegue `init.sql` sul database esistente.
- `SagraSoft.iss`, `Apply-Installation.ps1` e `Build-Wizard.ps1` compongono il wizard sperimentale e la relativa generazione. La prima installazione può creare una istanza PostgreSQL dedicata oppure usare un'istanza locale esistente senza modificarne la configurazione; nel secondo caso servono la password di `postgres`, la porta e gli strumenti di backup della stessa versione principale del server. I nomi `sagrasoft` e `sagrasoft_app` devono essere disponibili. L'istanza dedicata non viene installata se viene rilevato un PostgreSQL preesistente.
- I dati, la configurazione e le versioni applicative si trovano sotto `%ProgramData%\SagraSoft`. Il server è previsto come servizio Windows; si può abilitare l'accesso alla porta 3000 per il profilo firewall privato. Se la prima installazione si interrompe possono rimanere componenti parziali: non vengono eliminati automaticamente.
- Per un aggiornamento viene fermato il servizio SagraSoft, verificata l'impronta registrata e creato un backup, poi la nuova versione viene collocata in una cartella separata. In caso di errore durante l'aggiornamento, lo script tenta di ripristinare la configurazione e il servizio precedenti. Questi percorsi e l'eventuale ripristino del backup devono essere ancora verificati su Windows.

L'aggiornamento di una futura installazione con dati reali richiede di mantenere la compatibilità dello schema o di preparare una procedura di aggiornamento dedicata, verificata e preceduta da backup. Il precedente accordo di ricreare liberamente `init.sql` resta valido per i database di test; non rende sicura la ricreazione di un database di produzione. La procedura automatica per cambiamenti di schema non è ancora implementata.

## Generazione dei wizard

Con Inno Setup installato, dipendenze di sviluppo già presenti e i componenti nelle versioni e con gli hash del manifest in `installer\assets`, eseguire dalla radice del progetto:

```powershell
./installer/Build-Wizard.ps1 -Destination 'C:\sagrami\output\wizard-nuovo' -Mode Both -Version '1.0.0'
```

La destinazione deve essere nuova. `Both` produce un eseguibile leggero, che può scaricare i componenti mancanti o usare la cartella `componenti` accanto al wizard, e un eseguibile completo che li include. Si può scegliere `Online` oppure `Offline` per generarne uno solo. Non vengono eseguiti comandi npm. I file prodotti in questa fase sono **di prova**, non una release pronta per la distribuzione; occorre verificare anche la provenienza e la versione del runtime Node copiato e le licenze dei componenti distribuiti.

Esempi di risoluzione delle dipendenze da PowerShell, dopo aver preparato una cartella locale con i file nelle versioni indicate nel manifest:

```powershell
./installer/Resolve-Dependencies.ps1 -SourceDirectory 'D:\SagraSoft-componenti' -Destination 'C:\SagraSoft-componenti'
```

Per consentire anche il download dei componenti non presenti:

```powershell
./installer/Resolve-Dependencies.ps1 -SourceDirectory 'D:\SagraSoft-componenti' -Destination 'C:\SagraSoft-componenti' -AllowDownload
```

La cartella di componenti è destinata al programma di installazione e non contiene i dati delle sagre. La sola risoluzione delle dipendenze non installa PostgreSQL, non crea servizi e non modifica il firewall; queste operazioni possono invece essere effettuate dal wizard sperimentale in base alle scelte effettuate.
