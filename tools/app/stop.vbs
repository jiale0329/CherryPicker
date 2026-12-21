' Stops the dashboard server with no console window. See launch.vbs.

Option Explicit

Dim shell, fso, scriptDir, command, port

Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)

' Optional first argument: the port, forwarded from the shortcut.
port = "3000"
If WScript.Arguments.Count > 0 Then port = WScript.Arguments(0)

command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File """ & _
    scriptDir & "\stop.ps1"" -Port " & port

shell.Run command, 0, False
