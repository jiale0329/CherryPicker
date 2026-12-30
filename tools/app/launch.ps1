<#
    Opens the dashboard as a desktop app.

    The problem this solves: `npm run start` from a terminal dies with that
    terminal, so closing the editor took the server with it. This starts the
    built server as a process of its own, waits until it answers its own health
    check, then opens the dashboard in an application window.

    Run it through launch.vbs rather than directly, otherwise a console window
    appears for as long as this script runs.

    Safe to run twice: a server that is already up is reused rather than
    started again, so the icon is "open the app" rather than "start a second
    copy".
#>
[CmdletBinding()]
param(
    [int]$Port = 3000,

    <#
        Which browser hosts the window.

        Not cosmetic: work items open as `target="_blank"` links, so they land
        in a tab of whatever browser the dashboard is running in rather than in
        the Windows default browser. Chrome is the default here for that
        reason. 'default' hands the URL to Windows and gives up the
        frameless window.
    #>
    [ValidateSet('chrome', 'edge', 'default')]
    [string]$Browser = 'chrome',

    # How long the server gets to answer before we assume something is wrong.
    # A cold start on this machine takes a few seconds; the ceiling is for a
    # first run after a rebuild.
    [int]$StartupTimeoutSeconds = 90
)

$ErrorActionPreference = 'Stop'

$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$logDir = Join-Path $root 'logs'

<#
    Three log files, not one.

    The server's stdout is redirected to a file that Start-Process truncates on
    every launch, so the launcher's own diagnostics have to live elsewhere or
    they are erased by the thing they were describing. Learnt the hard way: the
    first version wrote "starting server" into server.log and then watched
    Next overwrite it.

    The pid file is per-port so that two servers on different ports do not
    overwrite each other's record and leave stop.ps1 chasing the wrong process.
#>
$launchLog = Join-Path $logDir 'launch.log'
$outLog = Join-Path $logDir "server-$Port.log"
$errLog = Join-Path $logDir "server-$Port.err.log"
$pidFile = Join-Path $logDir "server-$Port.pid"

$healthUrl = "http://localhost:$Port/api/health"
$dashboardUrl = "http://localhost:$Port/dashboard"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Write-Log([string]$message) {
    "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') [port $Port] $message" |
        Add-Content -Path $launchLog -Encoding utf8
}

# There is no console to print to, so a problem has to be shown or it is
# invisible. 0 = OK button, 48 = warning icon.
function Show-Problem([string]$message) {
    Write-Log "FAILED: $message"
    (New-Object -ComObject WScript.Shell).Popup(
        "$message`n`nLogs: $logDir", 0, 'Release Backport Manager', 48) | Out-Null
    exit 1
}

function Test-AppHealth {
    try {
        $response = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 3
        # Checking the shape, not just a 200: something else on this port
        # answering happily is not our app.
        return $response.StatusCode -eq 200 -and $response.Content -like '*"checks"*'
    } catch {
        return $false
    }
}

<#
    Is anything listening?

    A raw TCP connect, not Get-NetTCPConnection. That cmdlet lives in the
    NetTCPIP module and, run from wscript with no console, it fails so hard
    that it takes the whole script with it - not even a catch block runs. The
    symptom was an "already running" check that always said no, so every launch
    started a second server which then died with EADDRINUSE while the window
    opened against the first one. A socket connect has no module to load.
#>
function Test-PortOpen {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $connect = $client.ConnectAsync('127.0.0.1', $Port)
        return $connect.Wait(1000) -and $client.Connected
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

# Readiness, polled. One failed probe means nothing: a server that is up can
# still refuse a request for a moment while it compiles the first route.
function Wait-ForHealth([int]$Seconds) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-AppHealth) { return $true }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

<#
    Finds the browser to host the window.

    Which browser this is decides more than the window frame: a work item
    opened from the grid is a `target="_blank"` link, so it opens a tab in
    whatever browser the dashboard itself is running in, regardless of the
    Windows default browser. Chrome first, therefore, because that is where the
    bug items are wanted.

    Both machine-wide and per-user install locations are checked; a locked-down
    machine often has the per-user one under LOCALAPPDATA.
#>
function Get-BrowserPath([string]$Preferred) {
    $locations = @{
        chrome = @(
            (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
            (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
            (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
        )
        edge = @(
            (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
            (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
            (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\Application\msedge.exe')
        )
    }

    # The preferred browser, then the other one, so a missing Chrome still
    # gets a window rather than nothing.
    $order = if ($Preferred -eq 'edge') { @('edge', 'chrome') } else { @('chrome', 'edge') }

    foreach ($name in $order) {
        foreach ($path in $locations[$name]) {
            if ($path -and (Test-Path $path)) { return $path }
        }
    }

    return $null
}

function Open-AppWindow {
    if ($Browser -eq 'default') {
        Start-Process $dashboardUrl
        Write-Log "opened $dashboardUrl in the default browser"
        return
    }

    $browserPath = Get-BrowserPath $Browser

    if ($browserPath) {
        # Application mode: a window with no address bar or tab strip, which is
        # the point of the icon.
        Start-Process -FilePath $browserPath -ArgumentList "--app=$dashboardUrl"
        Write-Log "opened $dashboardUrl in $(Split-Path $browserPath -Leaf)"
        return
    }

    Start-Process $dashboardUrl
    Write-Log "neither Chrome nor Edge found; opened $dashboardUrl in the default browser"
}

# --- already running? ------------------------------------------------------

<#
    One decision, taken on the socket: a server is only started when nothing at
    all is listening. Anything already on the port is either this dashboard -
    including a `npm run dev` on the same port, which is fine to reuse - or
    something unrelated, and starting a second server would help in neither
    case.
#>
if (Test-PortOpen) {
    Write-Log "something is already listening on port $Port; checking whether it is the dashboard"

    if (Wait-ForHealth -Seconds 20) {
        Write-Log 'it is; opening the window against the running server'
        Open-AppWindow
        exit 0
    }

    Show-Problem "Port $Port is in use by something that is not this dashboard. Close it, or use a different port."
}

# --- start it --------------------------------------------------------------

if (-not (Test-Path (Join-Path $root '.next\BUILD_ID'))) {
    Show-Problem 'No production build found. Run "npm run build" in the project folder first.'
}

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Show-Problem 'Node.js is not on PATH, so the server cannot be started.' }

$nextBin = Join-Path $root 'node_modules\next\dist\bin\next'
if (-not (Test-Path $nextBin)) { Show-Problem 'next is not installed. Run "npm install".' }

Write-Log "starting: node next start -p $Port"

<#
    Detached on purpose.

    Start-Process returns immediately and the new process is not a child of
    this script's session, so it survives both this script exiting and the
    editor being closed - which is the behaviour the terminal version lacked.
    The working directory matters: the SQLite file, the git mirror, the
    worktrees and the CA bundle are all resolved relative to it.
#>
$server = Start-Process -FilePath $node `
    -ArgumentList @($nextBin, 'start', '-p', $Port) `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput $outLog `
    -RedirectStandardError $errLog `
    -PassThru

$server.Id | Set-Content -Path $pidFile -Encoding ascii
Write-Log "started pid $($server.Id)"

$deadline = (Get-Date).AddSeconds($StartupTimeoutSeconds)
while ((Get-Date) -lt $deadline) {
    if ($server.HasExited) {
        Show-Problem "The server exited immediately (code $($server.ExitCode)). The usual cause is a port clash or a bad .env.local."
    }
    if (Test-AppHealth) {
        Write-Log 'health check passed'
        Open-AppWindow
        exit 0
    }
    Start-Sleep -Milliseconds 500
}

Show-Problem "The server did not answer $healthUrl within $StartupTimeoutSeconds seconds."
