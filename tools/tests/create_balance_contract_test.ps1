$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$recipes = Get-Content -Raw (Join-Path $root 'server_scripts/Recipes.js')
$createServer = Get-Content -Raw (Join-Path $root 'default-config-manager/create-server.toml')
$version = (Get-Content -Raw (Join-Path $root 'default-config-manager/version.json') | ConvertFrom-Json).version

$expected = @{
    'oreganized:milling/datura' = 50
    'oreganized:milling/purple_datura' = 50
    'create_enchantment_industry:crushing/infested_cobblestone' = 100
    'create_enchantment_industry:cutting/experience_cake_slice' = 50
}

foreach ($id in $expected.Keys) {
    if ($recipes -notmatch ('event\.remove\(\{ id: ''' + [regex]::Escape($id) + ''' \}\)')) {
        throw "missing Create recipe removal: $id"
    }
    if ($recipes -notmatch ('\.processingTime\(' + $expected[$id] + '\)\.id\(''' + [regex]::Escape($id) + '''\)')) {
        throw "missing fixed Create recipe: $id"
    }
}

$logic = [regex]::Match($recipes, 'Fluid\.of\("rainbow:number_water", 50\)[\s\S]*?\.processingTime\(60\)\.superheated\(\)').Value
if ([string]::IsNullOrWhiteSpace($logic)) {
    throw 'number_water mixing is not balanced to 50 mB / 60 ticks'
}
if ($recipes -notmatch "event\.recipes\.create\.filling\('rainbow:miracle', \[Fluid\.of\(""rainbow:number_water"", 50\), 'rainbow:rainbow_stone'\]\)") {
    throw 'miracle filling must consume 50 mB to match number_water production'
}
if ($recipes -match "event\.recipes\.createDeploying\([^\r\n]*rainbow:docker_nether_on") {
    throw 'super mechanism still uses the removed docker_nether_on block'
}
if ($recipes -notmatch "event\.recipes\.createDeploying\([^\r\n]*'netherexp:banshee_powder'") {
    throw 'super mechanism must deploy an active nether ingredient'
}
if ($recipes -match 'Fluid\.of\("create_enchantment_industry:hyper_experience"') {
    throw 'removed hyper_experience fluid remains in the active recipe'
}
if ($recipes -notmatch "create\.mixing\('create_enchantment_industry:super_experience_nugget'") {
    throw 'super experience mixing must output the current super_experience_nugget item'
}

if ($createServer -notmatch '(?m)^\s*fanProcessingTime\s*=\s*39\s*$') {
    throw 'default create-server fanProcessingTime must be 39'
}
if ([System.Version]::Parse($version) -le [System.Version]::new(1, 0, 0)) {
    throw "default-config-manager version was not bumped: $version"
}

Write-Output 'Create balance contract: PASS'
