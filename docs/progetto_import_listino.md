# Importazione del listino con codice articolo

## Decisioni approvate

- Ogni articolo ha un codice stabile, univoco nella singola sagra e conservato quando si copia un'edizione.
- Il CSV identifica gli articoli con `codice_articolo` e usa i nomi per categorie e reparti. I vecchi CSV non sono supportati.
- La selezione del file apre un'anteprima, senza modificare il database. L'amministratore associa categorie e reparti non riconosciuti o ambigui e vede gli articoli da creare o aggiornare e gli eventuali errori.
- L'importazione è possibile solo quando tutte le righe sono valide. Il server ripete i controlli e applica tutte le modifiche in una sola transazione; in caso di errore esegue il rollback completo.
- Le variazioni mantengono stato, supplemento e obbligatorietà; l'aggiornamento riconcilia quelle esistenti senza cancellare i riferimenti dello storico.
- I nuovi articoli senza codice ricevono un codice generato dal sistema; l'amministratore può modificarlo, rispettando l'unicità nella sagra.

## Aspetti realizzati nel codice

1. Aggiungere il codice allo schema, con default generato e indice univoco normalizzato per sagra; includerlo nel menu, nei form e nella copia delle edizioni.
2. Esportare il nuovo formato, comprendendo prezzi, stato, giacenza e variazioni con supplemento.
3. Implementare parsing e anteprima con indicazione della riga, degli errori e delle associazioni da risolvere; distinguere creazione e aggiornamento tramite codice.
4. Creare un endpoint amministrativo di importazione atomica: verificare duplicati, codici, appartenenza delle categorie e dei reparti alla sagra, dati delle variazioni e concorrenza; applicare tutte le righe nella stessa transazione e pubblicare un aggiornamento del menu dopo il commit.
5. Aggiornare manuale, analisi funzionale, analisi tecnica e changelog con il nuovo formato e le modalità di utilizzo.

**Stato:** implementato nel codice sorgente con controllo della versione dell'articolo dopo l'anteprima. In fase di test lo schema viene ricreato con `server/src/db/init.sql` e i dati di prova vengono inseriti con `server/src/db/insert-test.sql`; la ricreazione elimina i dati precedenti. La disponibilità operativa richiede anche il riavvio del server e l'aggiornamento del client compilato.
