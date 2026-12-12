#ifndef AppVersion
#error AppVersion required
#endif
[Setup]
AppId=LenluGroups.Workstation
AppName=Lenlu Workstation
AppVersion={#AppVersion}
AppPublisher=Lenlu Groups
DefaultDirName={localappdata}\Programs\Lenlu Workstation
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\build\packages
OutputBaseFilename=Lenlu-Workstation-{#AppVersion}-Windows-x64
Compression=lzma2
SolidCompression=yes
UninstallDisplayIcon={app}\Lenlu Workstation.exe

[Files]
Source: "..\build\LenluWorkstation_artefacts\Release\Lenlu Workstation.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\Lenlu Workstation"; Filename: "{app}\Lenlu Workstation.exe"
