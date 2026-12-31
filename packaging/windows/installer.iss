; Compiled once per architecture from the same staged tree as the portable zip.
[Setup]
AppId=gugu-py.pi-web
AppName=Pi Web
AppVersion={#AppVersion}
AppPublisher=gugu-py
DefaultDirName={localappdata}\Programs\Pi Web
PrivilegesRequired=lowest
; .NET Framework 4.8 is part of Windows starting with Windows 10 1903.
MinVersion=10.0.18362
#if Arch == "arm64"
ArchitecturesAllowed=arm64
#else
ArchitecturesAllowed=x64compatible
#endif
AppMutex=Local\io.github.agegr.pi-web
SetupIconFile=launcher\pi-web.ico
UninstallDisplayIcon={app}\Pi Web.exe
; Inno excludes its output directory from wildcard source enumeration.
; Keep it separate from out\work-<arch>\stage.
OutputDir=out\installers
OutputBaseFilename=Pi-Web-windows-{#Arch}
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
ShowLanguageDialog=no
DisableStartupPrompt=yes
DisableWelcomePage=yes
DisableDirPage=no
DisableProgramGroupPage=yes
DisableReadyPage=yes
DisableFinishedPage=yes
DirExistsWarning=no
UsePreviousAppDir=yes
RestartApplications=no

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "zh"; MessagesFile: "compiler:Default.isl,ChineseSimplified.isl"
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"

[Messages]
en.ButtonNext=Install
en.SelectDirBrowseLabel=Click Install to continue, or Browse to choose a different folder.
zh.ButtonNext=安装
fr.ButtonNext=Installer
ru.ButtonNext=Установить

[Files]
Source: "out\work-{#Arch}\stage\Pi Web\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\Pi Web"; Filename: "{app}\Pi Web.exe"
Name: "{userdesktop}\Pi Web"; Filename: "{app}\Pi Web.exe"

[Run]
Filename: "{app}\Pi Web.exe"; WorkingDir: "{app}"; Flags: nowait skipifsilent

[Code]
// Only remove this installation's login command, never user preferences or data.
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Command, RunKey: String;
begin
  if CurUninstallStep = usUninstall then begin
    RunKey := 'Software\Microsoft\Windows\CurrentVersion\Run';
    if RegQueryStringValue(HKCU, RunKey, 'Pi Web', Command) and
       (CompareText(Command, '"' + ExpandConstant('{app}\Pi Web.exe') + '" --login') = 0) then
      RegDeleteValue(HKCU, RunKey, 'Pi Web');
  end;
end;
