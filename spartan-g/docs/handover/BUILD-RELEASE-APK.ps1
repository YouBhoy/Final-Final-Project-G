[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function ConvertFrom-SecureInput {
    param(
        [Parameter(Mandatory = $true)]
        [Security.SecureString]$Value
    )

    $buffer = [IntPtr]::Zero
    try {
        $buffer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($buffer)
    }
    finally {
        if ($buffer -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($buffer)
        }
    }
}

$temurinRoot = Join-Path $env:ProgramFiles 'Eclipse Adoptium'
if (-not (Test-Path -LiteralPath $temurinRoot -PathType Container)) {
    throw 'Temurin JDK 21 was not found in the default Eclipse Adoptium install directory.'
}

$javaCandidates = @(
    Get-ChildItem -LiteralPath $temurinRoot -Directory |
        ForEach-Object {
            if ($_.Name -match '^jdk-(21(?:\.\d+){0,3})') {
                [PSCustomObject]@{
                    Version = [Version]$Matches[1]
                    Path = $_.FullName
                }
            }
        } |
        Sort-Object Version -Descending
)
if ($javaCandidates.Count -eq 0) {
    throw 'Install a Temurin JDK 21 under the default Eclipse Adoptium directory before building.'
}

$env:JAVA_HOME = $javaCandidates[0].Path
$env:Path = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:Path
$previousErrorActionPreference = $ErrorActionPreference
try {
    $ErrorActionPreference = 'Continue'
    $javaVersion = (& (Join-Path $env:JAVA_HOME 'bin\java.exe') -version 2>&1 | Out-String)
    $javaExitCode = $LASTEXITCODE
}
finally {
    $ErrorActionPreference = $previousErrorActionPreference
}
if ($javaExitCode -ne 0 -or $javaVersion -notmatch 'version "21(?:\.|")') {
    throw 'The selected Temurin installation is not JDK 21.'
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$androidDirectory = Join-Path $repoRoot 'spartan-g\apps\mobile\android'
$apkPath = Join-Path $androidDirectory 'app\build\outputs\apk\release\app-release.apk'
$logPath = Join-Path $env:TEMP ('spartan-g-assembleRelease-' + [Guid]::NewGuid().ToString('N') + '.log')
$variableNames = @(
    'SPARTAN_RELEASE_STORE_FILE',
    'SPARTAN_RELEASE_KEY_ALIAS',
    'SPARTAN_RELEASE_STORE_PASSWORD',
    'SPARTAN_RELEASE_KEY_PASSWORD'
)
$secureInputs = @{}
$plainInputs = @{}

try {
    # Never commit the keystore or its passwords; keep all signing inputs transient.
    $secureInputs['SPARTAN_RELEASE_STORE_FILE'] = Read-Host 'Keystore path (hidden input)' -AsSecureString
    $secureInputs['SPARTAN_RELEASE_KEY_ALIAS'] = Read-Host 'Keystore alias (hidden input)' -AsSecureString
    $secureInputs['SPARTAN_RELEASE_STORE_PASSWORD'] = Read-Host 'Keystore password' -AsSecureString
    $secureInputs['SPARTAN_RELEASE_KEY_PASSWORD'] = Read-Host 'Private-key password' -AsSecureString

    foreach ($name in $variableNames) {
        if ($secureInputs[$name].Length -eq 0) {
            throw "Required release-signing input is empty: $name"
        }
        $plainInputs[$name] = ConvertFrom-SecureInput -Value $secureInputs[$name]
        [Environment]::SetEnvironmentVariable(
            $name,
            $plainInputs[$name],
            [EnvironmentVariableTarget]::Process
        )
    }

    if (-not [IO.Path]::IsPathRooted($plainInputs['SPARTAN_RELEASE_STORE_FILE'])) {
        throw 'The keystore path must be absolute and outside the source checkout.'
    }

    $buildStartedUtc = [DateTime]::UtcNow
    Push-Location $androidDirectory
    try {
        $buildOutput = (& .\gradlew.bat :app:assembleRelease --no-daemon 2>&1 | Out-String -Width 4096)
        $gradleExitCode = $LASTEXITCODE
    }
    finally {
        Pop-Location
    }

    foreach ($value in $plainInputs.Values) {
        if (-not [String]::IsNullOrEmpty($value)) {
            $buildOutput = $buildOutput.Replace($value, '[redacted]')
        }
    }
    Set-Content -LiteralPath $logPath -Value $buildOutput -Encoding UTF8
    $buildOutput = $null

    if ($gradleExitCode -ne 0) {
        throw "Gradle assembleRelease failed with exit code $gradleExitCode. See the redacted log: $logPath"
    }
    if (-not (Test-Path -LiteralPath $apkPath -PathType Leaf)) {
        throw "Gradle succeeded but the expected APK was not found: $apkPath"
    }

    $apk = Get-Item -LiteralPath $apkPath
    if ($apk.LastWriteTimeUtc -lt $buildStartedUtc) {
        throw "The APK was not updated by this build. See the redacted log: $logPath"
    }

    Write-Output "Build log: $logPath"
    Write-Output "APK: $($apk.FullName)"
    Write-Output "APK size: $($apk.Length) bytes"
}
finally {
    foreach ($name in $variableNames) {
        [Environment]::SetEnvironmentVariable($name, $null, [EnvironmentVariableTarget]::Process)
    }
    foreach ($inputValue in $secureInputs.Values) {
        if ($null -ne $inputValue) {
            $inputValue.Dispose()
        }
    }
    $plainInputs.Clear()
}
