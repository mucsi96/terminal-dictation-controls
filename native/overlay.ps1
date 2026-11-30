# Windows PowerShell / .NET Framework: compile the small UI companion in memory.
# No recorder, audio device access, downloaded runtime, or executable on disk.
param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    Add-Type -Path (Join-Path $PSScriptRoot 'Overlay.cs') -ReferencedAssemblies System.dll,System.Windows.Forms.dll,System.Drawing.dll
    if (-not $CheckOnly) {
        [TerminalDictationOverlay.OverlayApplication]::Run()
    }
} catch {
    [Console]::Error.WriteLine($_.Exception.ToString())
    exit 1
}
