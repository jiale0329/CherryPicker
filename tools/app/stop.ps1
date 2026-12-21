<#
    Stops the background dashboard server.

    Needed because the server is deliberately detached: nothing owns it, so
    there is no window to close. Identifies it by the pid recorded at launch,
    and falls back to whatever is listening on the port, so a server started
    before this script existed can still be stopped.

    Deliberately narrow: it will only stop a node process. Anything else
    holding the port is reported rather than killed, because this must never
    become "kill whatever is in the way".
#>
[CmdletBinding()]
param([int]$Port = 3000)

$ErrorActionPreference = 'Stop'

$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$pidFile = Join-Path $root "logs\server-$Port.pid"

function Show-Message([string]$message, [int]$icon = 64) {
    # 3-second auto-dismiss: there is no console, and a stop that says nothing
    # is indistinguishable from a stop that did nothing.
    (New-Object -ComObject WScript.Shell).Popup(
        $message, 3, 'Release Backport Manager', $icon) | Out-Null
}

<#
    Who is on the port?

    netstat rather than Get-NetTCPConnection: this script runs from wscript
    with no console, and that cmdlet's module does not survive there - it ends
    the script outright rather than throwing something catchable. netstat is a
    plain executable and always present.
#>
function Get-ListenerPid {
    $pattern = ":$Port\s"
    foreach ($line in (netstat -ano | Select-String -Pattern $pattern)) {
        $fields = ($line.ToString().Trim() -split '\s+')
        if ($fields.Length -ge 5 -and $fields[3] -eq 'LISTENING') { return [int]$fields[4] }
    }
    return 0
}

function Get-CandidateProcess {
    if (Test-Path $pidFile) {
        $recorded = (Get-Content $pidFile -Raw).Trim()
        $process = Get-Process -Id $recorded -ErrorAction SilentlyContinue
        if ($process) { return $process }
    }

    # Falls back to the port so a server started before this script existed, or
    # one whose pid file was deleted, can still be stopped.
    $listenerPid = Get-ListenerPid
    if ($listenerPid -gt 0) { return Get-Process -Id $listenerPid -ErrorAction SilentlyContinue }

    return $null
}

$target = Get-CandidateProcess

if (-not $target) {
    Remove-Item $pidFile -ErrorAction SilentlyContinue
    Show-Message "Nothing is running on port $Port."
    exit 0
}

if ($target.ProcessName -ne 'node') {
    Show-Message "Port $Port is held by $($target.ProcessName) (pid $($target.Id)), not the dashboard. Leaving it alone." 48
    exit 1
}

Stop-Process -Id $target.Id -Force
Remove-Item $pidFile -ErrorAction SilentlyContinue
Show-Message "Dashboard stopped (pid $($target.Id))."
