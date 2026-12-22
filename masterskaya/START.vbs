' Masterskaya ochistki - zapusk bez okna PowerShell.
' Zapuskaet master s pravami administratora, okno konsoli sozdaetsya srazu nevidimym.
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
ps1 = dir & "\MasterOchistki.ps1"
args = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & ps1 & """"
CreateObject("Shell.Application").ShellExecute "powershell.exe", args, dir, "runas", 0
