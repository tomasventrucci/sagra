#ifndef PayloadDir
  #error PayloadDir non definito
#endif
#ifndef OutputDir
  #error OutputDir non definito
#endif
#ifndef BuildVersion
  #define BuildVersion "1.0.0"
#endif
#ifdef OfflineBundle
  #ifndef AssetsDir
    #error AssetsDir non definito
  #endif
  #define SetupName "SagraSoft-Setup-offline"
#else
  #define SetupName "SagraSoft-Setup-online"
#endif

[Setup]
AppId={{B1E3B486-7225-4A36-B074-7A7A2BFA88A8}
AppName=SagraSoft
AppVersion={#BuildVersion}
DefaultDirName={commonappdata}\SagraSoft
CreateAppDir=no
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Uninstallable=no
OutputDir={#OutputDir}
OutputBaseFilename={#SetupName}
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
SetupIconFile=branding\sagrasoft.ico
WizardImageFile=branding\wizard.bmp
WizardSmallImageFile=branding\wizard-small.bmp

[Languages]
Name: "italian"; MessagesFile: "compiler:Languages\Italian.isl"

[Tasks]
Name: "firewall"; Description: "Consenti ai dispositivi della rete privata di collegarsi alla porta 3000"; Flags: checkedonce

[Files]
Source: "{#PayloadDir}\*"; DestDir: "{tmp}\payload"; Flags: ignoreversion recursesubdirs createallsubdirs
#ifdef OfflineBundle
Source: "{#AssetsDir}\postgresql-15.20-3-windows-x64.exe"; DestDir: "{tmp}\components"; Flags: ignoreversion
Source: "{#AssetsDir}\WinSW-x64.exe"; DestDir: "{tmp}\components"; Flags: ignoreversion
#endif

[Code]
var
  AdminPage: TInputQueryWizardPage;
  DatabaseChoice: TInputOptionWizardPage;
  DatabasePage: TInputQueryWizardPage;
  NetworkPage: TInputOptionWizardPage;
  ExistingInstall: Boolean;

procedure InitializeWizard;
begin
  ExistingInstall := FileExists(ExpandConstant('{commonappdata}\SagraSoft\installed.json'));
  AdminPage := CreateInputQueryPage(wpWelcome, 'Amministratore iniziale',
    'Crea il primo accesso a SagraSoft',
    'Inserisci un nome e un PIN di quattro cifre. Non verranno inseriti dati di prova.');
  AdminPage.Add('Nome amministratore:', False);
  AdminPage.Add('PIN:', True);
  AdminPage.Add('Conferma PIN:', True);
  AdminPage.Values[0] := 'Amministratore';
  DatabaseChoice := CreateInputOptionPage(AdminPage.ID, 'Database PostgreSQL',
    'Scegli come configurare il database',
    'Se PostgreSQL è già installato puoi usarlo senza modificare gli altri database.', True, False);
  DatabaseChoice.Add('Installa una nuova istanza dedicata a SagraSoft');
  DatabaseChoice.Add('Usa un PostgreSQL già installato su questo computer');
  DatabaseChoice.Values[0] := True;
  DatabasePage := CreateInputQueryPage(DatabaseChoice.ID, 'PostgreSQL esistente',
    'Inserisci i dati dell’istanza locale',
    'SagraSoft creerà un proprio database e un proprio utente. Non inserire dati di connessioni remote.');
  DatabasePage.Add('Porta PostgreSQL:', False);
  DatabasePage.Add('Cartella bin di PostgreSQL:', False);
  DatabasePage.Add('Password dell’utente postgres:', True);
  DatabasePage.Add('Nome servizio Windows (facoltativo):', False);
  DatabasePage.Values[0] := '5432';
  DatabasePage.Values[1] := ExpandConstant('{autopf}\PostgreSQL\15\bin');
  NetworkPage := CreateInputOptionPage(DatabasePage.ID, 'Componenti di installazione',
    'Scegli come recuperare i componenti mancanti',
    'Il wizard usa prima i componenti inclusi oppure quelli nella cartella componenti accanto al programma. Abilita il download solo se il computer ha accesso a Internet.', False, False);
  NetworkPage.Add('Consenti il download dei componenti mancanti');
#ifdef OfflineBundle
  NetworkPage.Values[0] := False;
#else
  NetworkPage.Values[0] := True;
#endif
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := (ExistingInstall and ((PageID = AdminPage.ID) or (PageID = DatabaseChoice.ID) or (PageID = DatabasePage.ID) or (PageID = NetworkPage.ID))) or
    ((PageID = DatabasePage.ID) and not DatabaseChoice.Values[1]);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Pin: String;
  Index: Integer;
begin
  Result := True;
  if CurPageID = AdminPage.ID then begin
    Pin := AdminPage.Values[1];
    if (Length(Trim(AdminPage.Values[0])) = 0) or (Length(Trim(AdminPage.Values[0])) > 80) or
       (Pos(#10, AdminPage.Values[0]) > 0) or (Pos(#13, AdminPage.Values[0]) > 0) then begin
      MsgBox('Inserisci un nome amministratore valido, fino a 80 caratteri.', mbError, MB_OK);
      Result := False;
      exit;
    end;
    if (Length(Pin) <> 4) or (Pin <> AdminPage.Values[2]) then begin
      MsgBox('Inserisci e conferma lo stesso PIN di quattro cifre.', mbError, MB_OK);
      Result := False;
      exit;
    end;
    for Index := 1 to Length(Pin) do
      if (Pin[Index] < '0') or (Pin[Index] > '9') then begin
        MsgBox('Il PIN deve contenere soltanto cifre.', mbError, MB_OK);
        Result := False;
        exit;
      end;
  end;
  if CurPageID = DatabasePage.ID then begin
    if (StrToIntDef(DatabasePage.Values[0], 0) < 1) or (StrToIntDef(DatabasePage.Values[0], 0) > 65535) or
       not FileExists(AddBackslash(DatabasePage.Values[1]) + 'pg_dump.exe') or
       not FileExists(AddBackslash(DatabasePage.Values[1]) + 'pg_restore.exe') or
       (Length(DatabasePage.Values[2]) = 0) or (Pos(#10, DatabasePage.Values[2]) > 0) or (Pos(#13, DatabasePage.Values[2]) > 0) then begin
      MsgBox('Inserisci la porta, la cartella bin con pg_dump e pg_restore e la password dell’utente postgres.', mbError, MB_OK);
      Result := False;
    end;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  RequestFile, ScriptFile, ComponentDir, Params, ErrorFile: String;
  ExitCode: Integer;
  ErrorText: AnsiString;
  RequestLines: TArrayOfString;
begin
  if CurStep <> ssPostInstall then exit;
  RequestFile := ExpandConstant('{tmp}\sagrasoft-request.txt');
  ErrorFile := RequestFile + '.error';
  if ExistingInstall then begin
    SetArrayLength(RequestLines, 1);
    RequestLines[0] := 'aggiornamento';
    if not SaveStringsToUTF8File(RequestFile, RequestLines, False) then
      RaiseException('Impossibile preparare la richiesta di aggiornamento.');
  end else begin
    SetArrayLength(RequestLines, 7);
    RequestLines[0] := AdminPage.Values[0];
    RequestLines[1] := AdminPage.Values[1];
    if DatabaseChoice.Values[1] then begin
      RequestLines[2] := 'existing';
      RequestLines[3] := DatabasePage.Values[0];
      RequestLines[4] := DatabasePage.Values[1];
      RequestLines[5] := DatabasePage.Values[2];
      if Length(Trim(DatabasePage.Values[3])) > 0 then RequestLines[6] := Trim(DatabasePage.Values[3]) else RequestLines[6] := '-';
    end else begin
      RequestLines[2] := 'dedicated';
      RequestLines[3] := '-'; RequestLines[4] := '-'; RequestLines[5] := '-'; RequestLines[6] := '-';
    end;
    if not SaveStringsToUTF8File(RequestFile, RequestLines, False) then
      RaiseException('Impossibile preparare la richiesta di installazione.');
  end;
  ScriptFile := ExpandConstant('{tmp}\payload\installer\Apply-Installation.ps1');
  ComponentDir := ExpandConstant('{tmp}\components');
  if not DirExists(ComponentDir) then ComponentDir := ExpandConstant('{src}\componenti');
  Params := '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + ScriptFile +
    '" -Payload "' + ExpandConstant('{tmp}\payload') + '" -RequestFile "' + RequestFile +
    '" -ComponentSource "' + ComponentDir + '"';
  if not ExistingInstall and NetworkPage.Values[0] then Params := Params + ' -AllowDownload';
  if WizardIsTaskSelected('firewall') then Params := Params + ' -EnablePrivateFirewall';
  WizardForm.StatusLabel.Caption := 'Configurazione di SagraSoft in corso...';
  if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Params, '', SW_HIDE, ewWaitUntilTerminated, ExitCode) then
    RaiseException('Impossibile avviare la configurazione.');
  if ExitCode <> 0 then begin
    if LoadStringFromFile(ErrorFile, ErrorText) then
      MsgBox('Configurazione interrotta: ' + UTF8Decode(ErrorText) + #13#10 +
        'In caso di prima installazione, potrebbero rimanere componenti da verificare.', mbError, MB_OK)
    else MsgBox('Configurazione interrotta. Verifica lo stato dei componenti SagraSoft.', mbError, MB_OK);
    Abort;
  end;
end;
