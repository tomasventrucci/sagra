# Comandi Windows per SagraSoft

## Creare il pacchetto di installazione

Sul **PC di sviluppo**, aprire PowerShell ed eseguire:

```powershell
cd C:\sagrami

powershell -NoProfile -ExecutionPolicy Bypass -File .\installer\Build-Wizard.ps1 `
  -Destination 'C:\sagrami\output\wizard-1.0.1' `
  -Mode Both `
  -Version '1.0.1'
```

Per ogni nuova generazione scegliere una cartella di destinazione che **non esiste già** e aggiornare, se necessario, il numero di versione. Il comando usa gli strumenti e le dipendenze già presenti nel progetto; non esegue npm. Servono Inno Setup e Node sul PC di sviluppo e, per la versione offline, i componenti previsti in `installer\assets`.

Con `-Mode Both` vengono creati nella cartella di destinazione `SagraSoft-Setup-offline.exe`, con i componenti inclusi, e `SagraSoft-Setup-online.exe`, più leggero. Per generarne solo uno usare rispettivamente `-Mode Offline` o `-Mode Online`.

Il wizard può essere usato per una nuova installazione o per un aggiornamento. L'aggiornamento automatico attuale si interrompe se l'impronta di `init.sql` è cambiata; la migrazione dello schema non è ancora implementata. Vedere la [guida all'installazione](../docs/guida_installazione_windows.md).

## Rimuovere il servizio SagraSoft

Sul **PC in cui SagraSoft è installato**, chiudere le pagine dell'applicazione e aprire PowerShell **come amministratore**. Eseguire:

```powershell
Stop-Service -Name SagraSoft

& "$env:ProgramData\SagraSoft\service\SagraSoft.exe" uninstall
```

Il primo comando arresta il servizio; il secondo ne rimuove la registrazione. Verificare in `services.msc` che il servizio **SagraSoft** non sia più presente. Se è già arrestato, il primo comando può essere omesso.

Questa procedura **non è una disinstallazione completa**: conserva la cartella `%ProgramData%\SagraSoft`, la configurazione, i backup, il database e l'eventuale regola firewall. Non rimuove PostgreSQL né i suoi dati. Prima di eliminare dati o componenti occorre verificare la loro origine e decidere se conservarne una copia.
