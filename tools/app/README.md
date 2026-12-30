# Running the dashboard as a desktop app

`npm run start` in a terminal dies with that terminal: closing the editor took
the server with it. These scripts run the built server as a process of its own,
with no console window, and open the dashboard in an application window.

There is **no auto-start**. Nothing is written to the registry, to a scheduled
task, or to the Startup folder. Uninstalling is deleting two shortcuts.

## Install

```powershell
npm run build                                               # once per code change
powershell -NoProfile -ExecutionPolicy Bypass -File tools/app/Install-Shortcuts.ps1
```

That creates:

| Shortcut | Where | Does |
|---|---|---|
| Release Backport Manager | Desktop | Starts the server if needed, then opens the dashboard |
| Open Dashboard | Start menu | The same thing |
| Stop Dashboard | Start menu | Stops the background server |

Another port: `Install-Shortcuts.ps1 -Port 3200`. Remove everything:
`Install-Shortcuts.ps1 -Uninstall`.

## Which browser

The window opens in **Chrome**, falling back to Edge if Chrome is not
installed. This is not cosmetic: a work item opened from the grid is a
`target="_blank"` link, so it opens a tab in whatever browser is hosting the
dashboard, not in the Windows default browser. Picking the host browser is
what decides where bug items land.

To change it, edit the `$Browser` default in `launch.ps1`
(`chrome`, `edge` or `default`), or pass `-Browser edge` when calling it
directly. `default` hands the URL to Windows and gives up the frameless
window.

## Daily use

Double-click the icon. Closing the window leaves the server running, so the
next open is instant. The server survives closing the editor, and stops when
you use Stop Dashboard, log out, or restart.

Opening the icon while the server is already up - including a `npm run dev` on
the same port - just opens the window against what is already there. It never
starts a second server.

## After changing the code

The icon serves the last `npm run build`. Rebuild to pick up changes:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools/app/stop.ps1
npm run build
```

Then open the icon again.

## When something goes wrong

A hidden process cannot print, so failures appear as a message box and in
`logs/`:

| File | Holds |
|---|---|
| `logs/launch.log` | What the launcher decided, and why |
| `logs/server-<port>.log` | The server's own output |
| `logs/server-<port>.err.log` | Crashes. Empty is good |
| `logs/server-<port>.pid` | The running server, used by Stop Dashboard |

## Notes for whoever edits these scripts

- **Launch through the `.vbs`, never the `.ps1` directly.** PowerShell from a
  shortcut always creates a console window, which flashes on every launch.
  `wscript` creates none.
- **Do not use `Get-NetTCPConnection` here.** Run from `wscript` with no
  console, it ends the script outright rather than throwing something a `catch`
  can see. The launcher uses a raw TCP connect and `stop.ps1` parses `netstat`
  for this reason. The symptom it caused was an "already running" check that
  always answered no, so every launch spawned a doomed second server that died
  with `EADDRINUSE`.
- **The launcher's own log is a separate file** from the server's redirected
  stdout, because `Start-Process` truncates the redirect target on every
  launch and would erase the launcher's diagnostics.
- **The working directory matters.** The SQLite database, the git mirror, the
  worktrees and the CA bundle all resolve relative to it, so the shortcuts and
  `Start-Process` both set it to the project root.
