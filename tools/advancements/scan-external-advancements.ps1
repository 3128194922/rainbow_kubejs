$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()

Add-Type -AssemblyName System.IO.Compression.FileSystem

$kubejsRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$minecraftRoot = Split-Path -Parent $kubejsRoot
$modsRoot = Join-Path $minecraftRoot 'mods'
$versionsRoot = Join-Path $minecraftRoot 'versions'

$jars = @(Get-ChildItem -LiteralPath $modsRoot -Filter '*.jar' -File)
$vanillaJar = Get-ChildItem -LiteralPath $versionsRoot -Recurse -Filter '1.20.1-Forge_*.jar' -File |
    Sort-Object Length -Descending |
    Select-Object -First 1
if ($vanillaJar) {
    $jars += $vanillaJar
}

$found = @{}
foreach ($jar in $jars) {
    try {
        $zip = [System.IO.Compression.ZipFile]::OpenRead($jar.FullName)
        foreach ($entry in ($zip.Entries | Where-Object {
                    $_.FullName -match '^data/[^/]+/advancements/.+\.json$'
                })) {
            $match = [regex]::Match($entry.FullName, '^data/([^/]+)/advancements/(.+)\.json$')
            if (-not $match.Success) { continue }
            $namespace = $match.Groups[1].Value
            if ($namespace -eq 'rainbow') { continue }

            $id = "$namespace`:$($match.Groups[2].Value)"
            if ($found.ContainsKey($id)) { continue }

            $reader = [System.IO.StreamReader]::new($entry.Open())
            try {
                $jsonText = $reader.ReadToEnd()
            }
            finally {
                $reader.Dispose()
            }

            try {
                $json = $jsonText | ConvertFrom-Json -Depth 80
                if ($null -eq $json.display) { continue }

                $parent = if ($json.parent) { [string]$json.parent } else { $null }
                $found[$id] = [ordered]@{
                    namespace = $namespace
                    path = $match.Groups[2].Value
                    parent = $parent
                    data = $json
                }
            }
            catch {
                continue
            }
        }
        $zip.Dispose()
    }
    catch {
        continue
    }
}

$result = @($found.Values | Sort-Object { $_.namespace + ':' + $_.path })
if ($result.Count -eq 0) {
    Write-Output '[]'
}
else {
    $result | ConvertTo-Json -Depth 80
}
