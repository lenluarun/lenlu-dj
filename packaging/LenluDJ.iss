#ifndef AppRelease
#define AppRelease "1.2.0"
#endif
[Setup]
AppId=com.lenlugroups.lenludj
AppName=Lenlu DJ
AppVersion={#AppRelease}
AppPublisher=Lenlu Groups
DefaultDirName={localappdata}\Programs\Lenlu DJ
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputDir=..\dist\packages
OutputBaseFilename=Lenlu-DJ-Setup
SetupIconFile=..\ui\icon.ico
UninstallDisplayIcon={app}\Lenlu DJ.exe
Compression=lzma2
SolidCompression=yes

[Files]
Source: "..\dist\Lenlu DJ.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\Lenlu DJ"; Filename: "{app}\Lenlu DJ.exe"
