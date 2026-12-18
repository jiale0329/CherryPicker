' Starts launch.ps1 with no console window.
'
' PowerShell always opens a console when run from a shortcut, even with
' -WindowStyle Hidden: the window appears and then hides, which flashes on
' screen every time. Launching through wscript avoids creating one at all, so
' the icon behaves like an application rather than a script.
'
' Window style 0 = hidden, False = do not wait for it to finish.

Option Explicit

Dim shell, fso, scriptDir, command, port

Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)

' Optional first argument: the port, forwarded from the shortcut.
port = "3000"
If WScript.Arguments.Count > 0 Then port = WScript.Arguments(0)

command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File """ & _
    scriptDir & "\launch.ps1"" -Port " & port

shell.Run command, 0, False
