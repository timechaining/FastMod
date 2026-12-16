param(
    [switch]$SkipAppBuild
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$AppExe = Join-Path $RepoRoot "src-tauri\target\release\fastmod.exe"
$InstallerDir = Join-Path $RepoRoot "installer"
$StubExe = Join-Path $InstallerDir "target\release\fastmod-setup.exe"
$OutDir = Join-Path $RepoRoot "dist-installer"
$PortableZip = Join-Path $OutDir "FastMod-Portable.zip"
$SetupExe = Join-Path $OutDir "FastMod-Setup.exe"

if (-not $SkipAppBuild) {
    Write-Host "==> Building FastMod release binary (pnpm tauri build --no-bundle)..." -ForegroundColor Cyan
    Push-Location $RepoRoot
    try {
        pnpm tauri build --no-bundle
        if ($LASTEXITCODE -ne 0) {
            throw "pnpm tauri build --no-bundle failed with exit code $LASTEXITCODE"
        }
    }
    finally {
        Pop-Location
    }
}

if (-not (Test-Path $AppExe)) {
    throw "Release binary not found at: $AppExe"
}

Write-Host "==> Building FastMod Setup stub (cargo build --release)..." -ForegroundColor Cyan
Push-Location $InstallerDir
try {
    cargo build --release
    if ($LASTEXITCODE -ne 0) {
        throw "cargo build --release failed with exit code $LASTEXITCODE"
    }
}
finally {
    Pop-Location
}

if (-not (Test-Path $StubExe)) {
    throw "Installer stub not found at: $StubExe"
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
if (Test-Path $PortableZip) { Remove-Item -Force $PortableZip }
if (Test-Path $SetupExe) { Remove-Item -Force $SetupExe }

Write-Host "==> Creating FastMod-Portable.zip..." -ForegroundColor Cyan
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipStream = [System.IO.File]::Create($PortableZip)
try {
    $archive = New-Object System.IO.Compression.ZipArchive($zipStream, [System.IO.Compression.ZipArchiveMode]::Create, $false)
    try {
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive,
            $AppExe,
            "FastMod.exe",
            [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
    }
    finally {
        $archive.Dispose()
    }
}
finally {
    $zipStream.Dispose()
}

Write-Host "==> Assembling self-extracting FastMod-Setup.exe..." -ForegroundColor Cyan
$zipLen = [uint64](Get-Item $PortableZip).Length
$lenBytes = [System.BitConverter]::GetBytes($zipLen)
$magicBytes = [System.Text.Encoding]::ASCII.GetBytes("FMODSFX1")

$outFs = [System.IO.File]::Create($SetupExe)
try {
    $stubFs = [System.IO.File]::OpenRead($StubExe)
    try {
        $stubFs.CopyTo($outFs)
    }
    finally {
        $stubFs.Dispose()
    }

    $zipFs = [System.IO.File]::OpenRead($PortableZip)
    try {
        $zipFs.CopyTo($outFs)
    }
    finally {
        $zipFs.Dispose()
    }

    $outFs.Write($lenBytes, 0, $lenBytes.Length)
    $outFs.Write($magicBytes, 0, $magicBytes.Length)
    $outFs.Flush()
}
finally {
    $outFs.Dispose()
}

$setupMb = [math]::Round((Get-Item $SetupExe).Length / 1MB, 2)
$zipMb = [math]::Round((Get-Item $PortableZip).Length / 1MB, 2)
Write-Host ""
Write-Host "Build succeeded:" -ForegroundColor Green
Write-Host "  Installer : $SetupExe ($setupMb MB)"
Write-Host "  Portable  : $PortableZip ($zipMb MB)"
