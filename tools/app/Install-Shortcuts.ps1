<#
    Creates the desktop and Start menu shortcuts.

    Nothing is written outside the user's own Desktop and Start menu, no
    registry key is touched and no auto-start entry is created, so removing the
    app is deleting two shortcuts. Re-running overwrites them, which is how you
    pick up a change to the port.

    Shortcuts point at wscript.exe with the .vbs as an argument rather than at
    the .vbs directly, so they work regardless of what .vbs files are
    associated with on this machine.
#>
[CmdletBinding()]
param(
    [int]$Port = 3000,
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'

$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$appDir = $PSScriptRoot
$icon = Join-Path $root 'src\app\favicon.ico'
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'

$desktop = [Environment]::GetFolderPath('Desktop')
$startMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Release Backport Manager'

$openLink = Join-Path $desktop 'Release Backport Manager.lnk'
$startOpenLink = Join-Path $startMenu 'Open Dashboard.lnk'
$stopLink = Join-Path $startMenu 'Stop Dashboard.lnk'

if ($Uninstall) {
    Remove-Item $openLink -ErrorAction SilentlyContinue
    Remove-Item $startMenu -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host 'Shortcuts removed. The project itself is untouched.'
    return
}

New-Item -ItemType Directory -Force -Path $startMenu | Out-Null

$shell = New-Object -ComObject WScript.Shell

function New-AppShortcut {
    param(
        [string]$Path,
        [string]$Script,
        [string]$Description
    )

    $link = $shell.CreateShortcut($Path)
    $link.TargetPath = $wscript
    # The port is passed through to the PowerShell script, so changing it here
    # is enough; nothing hardcodes 3000 downstream.
    $link.Arguments = """$(Join-Path $appDir $Script)"" $Port"
    $link.WorkingDirectory = $root
    $link.IconLocation = "$icon,0"
    $link.Description = $Description
    $link.Save()

    Write-Host "created: $Path"
}

New-AppShortcut -Path $openLink -Script 'launch.vbs' `
    -Description 'Open the Release Backport Manager dashboard, starting the server if needed.'

New-AppShortcut -Path $startOpenLink -Script 'launch.vbs' `
    -Description 'Open the Release Backport Manager dashboard, starting the server if needed.'

New-AppShortcut -Path $stopLink -Script 'stop.vbs' `
    -Description 'Stop the background Release Backport Manager server.'

Write-Host ''
Write-Host "Done. Double-click 'Release Backport Manager' on the desktop."
Write-Host "The server keeps running after the window is closed; stop it from the Start menu entry."
