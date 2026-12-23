#requires -Version 5.1
[CmdletBinding()]
param([switch]$SoloValidar, [switch]$TokenOculto)

$ErrorActionPreference = 'Stop'
$accountFile = Join-Path $PSScriptRoot '.account-id'
$account = if (Test-Path -LiteralPath $accountFile) {
    (Get-Content -LiteralPath $accountFile -Raw).Trim()
} else {
    $null
}
if (!$SoloValidar -and $account -notmatch '^[a-f0-9]{32}$') {
    throw 'Falta el ID de cuenta de Cloudflare en cloudflare\.account-id.'
}

$nodePaths = @((Get-Command node.exe -ErrorAction SilentlyContinue).Source)
if (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue) {
    $nodePaths += @(Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' |
        Sort-Object Version -Descending | ForEach-Object {
            Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe'
        })
}
$node = $nodePaths | Where-Object {
    $_ -and (Test-Path -LiteralPath $_) -and ([version](& $_ -p 'process.versions.node') -ge [version]'22.19.0')
} | Select-Object -First 1
if (!$node) { throw 'Instala Node.js 24 LTS para publicar el Worker.' }
$docker = (Get-Command docker.exe -ErrorAction SilentlyContinue).Source
if (!$docker) { $docker = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe' }
if (!(Test-Path -LiteralPath $docker)) { throw 'Falta Docker Desktop.' }
if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules\cf\bin\cf'))) {
    throw 'Ejecuta bun install --frozen-lockfile en cloudflare antes de publicar.'
}

function Invoke-MusicCLI([string]$Options, [switch]$Upload) {
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.UseShellExecute = $false
    $info.FileName = $node
    $info.WorkingDirectory = $PSScriptRoot
    $info.Arguments = "node_modules/cf/bin/cf $Options"
    $vars = $info.EnvironmentVariables
    foreach ($key in @('DISCORD_TOKEN', 'DISCORD_GUILD_ID', 'CLOUDFLARE_API_KEY', 'CLOUDFLARE_EMAIL',
        'CLOUDFLARE_ACCOUNT_ID', 'CF_API_TOKEN', 'CF_API_KEY', 'CF_ACCOUNT_ID')) {
        $vars.Remove($key)
    }
    $vars['PATH'] = (Split-Path $node) + ';' + (Split-Path $docker) + ';' + $env:PATH
    $vars['CI'] = 'true'
    $vars['DO_NOT_TRACK'] = '1'
    $vars['CF_SEND_TELEMETRY'] = '0'
    if ($Upload) {
        $vars['CLOUDFLARE_ACCOUNT_ID'] = $account
    } else {
        $vars.Remove('CLOUDFLARE_API_TOKEN')
    }
    # La entrada manual solo se habilita al subir la imagen, nunca al compilar o validar.
    $secure = $null
    try {
        if ($Upload -and $TokenOculto) {
            $secure = Read-Host 'Token de Cloudflare (oculto)' -AsSecureString
            if (!$secure -or !$secure.Length) { throw 'Subida cancelada. No se introdujo un token.' }
            $vars['CLOUDFLARE_API_TOKEN'] = [System.Net.NetworkCredential]::new('', $secure).Password
        }
        $process = [System.Diagnostics.Process]::Start($info)
    } finally {
        $vars.Remove('CLOUDFLARE_API_TOKEN')
        if ($secure) { $secure.Dispose() }
    }
    try {
        $process.WaitForExit()
        if ($process.ExitCode -ne 0) { throw 'Cloudflare no completo la operacion. Revisa el mensaje anterior.' }
    } finally {
        $process.Dispose()
    }
}

# El registro y el Worker son operaciones distintas. Este script nunca cambia el Worker.
Write-Host 'Validando el Worker en pausa y construyendo la imagen de DJ SF...'
Invoke-MusicCLI 'deploy --dry-run'
$config = Join-Path $PSScriptRoot '.cloudflare\output\v1\containers\discord-music-audio\container.config.json'
$source = (Get-Content -LiteralPath $config -Raw | ConvertFrom-Json).images.bot.localReference
if ($source -notmatch '^cloudflare-build/[a-f0-9]+/discord-music-audio-bot:[a-f0-9]+$') {
    throw 'No se encontro la imagen local esperada de DJ SF.'
}
$digest = & $docker image inspect $source --format '{{.Id}}'
if ($LASTEXITCODE -or $digest -notmatch '^sha256:[a-f0-9]{64}$') { throw 'Imagen local no valida.' }
$tag = 'discord-music-audio:sf-' + $digest.Substring(7, 16)
& $docker run --rm --network none --read-only --tmpfs /tmp $source bun run diagnose
if ($LASTEXITCODE) { throw 'Fallo el diagnostico de audio local.' }
& $docker image tag $source $tag
if ($LASTEXITCODE) { throw 'No se pudo identificar la imagen.' }
Invoke-MusicCLI "containers push --dry-run --tag $tag"
if ($SoloValidar) {
    Write-Host 'Validacion finalizada. No se ha publicado nada.'
    return
}
Write-Host "Subiendo solo $tag al registro de la cuenta ...$($account.Substring(28)). El Worker se conserva."
Invoke-MusicCLI "containers push --tag $tag" -Upload
$repo = "registry.cloudflare.com/$account/discord-music-audio"
$refs = & $docker image inspect "registry.cloudflare.com/$account/$tag" --format '{{json .RepoDigests}}'
if ($LASTEXITCODE) { throw 'Comprueba el resumen de la imagen en el registro.' }
$pinned = @($refs | ConvertFrom-Json | ForEach-Object { $_ } | Where-Object {
    $_ -match ('^' + [regex]::Escape($repo) + '@sha256:[a-f0-9]{64}$')
})
if ($pinned.Count -ne 1) {
    throw 'No se pudo confirmar una referencia unica de la imagen. El Worker sigue intacto.'
}
$record = @{ tag = $tag; source = $digest; image = $pinned[0] } | ConvertTo-Json
Set-Content -LiteralPath (Join-Path $PSScriptRoot '.cloudflare\imagen.json') -Value $record -Encoding ascii
Write-Host 'Imagen publicada y verificada. Queda vincular la imagen y activar el Worker.'
