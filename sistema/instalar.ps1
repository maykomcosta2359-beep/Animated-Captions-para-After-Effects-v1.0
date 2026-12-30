Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$rootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$pkgRoot = Split-Path -Parent $rootDir

try {
  Get-ChildItem -LiteralPath $pkgRoot -Recurse -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue
} catch {}

$state = [hashtable]::Synchronized(@{
  StepText = "Iniciando instalação silenciosa..."
  Percent  = 5
  Done     = $false
  Error    = ""
})

$workerScript = {
  param($rootDir, $state)
  $ErrorActionPreference = "Stop"
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

  function Run-Hidden($fileName, $argStr) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $fileName
    $psi.Arguments = $argStr
    $psi.CreateNoWindow = $true
    $psi.UseShellExecute = $false
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    $p = [System.Diagnostics.Process]::Start($psi)
    $p.WaitForExit()
    return $p.ExitCode
  }

  function Download-Silent($url, $outFile) {
    $curl = Join-Path $env:SystemRoot "System32\curl.exe"
    if (Test-Path $curl) {
      $code = Run-Hidden $curl "-s -S -L --fail --retry 3 -o `"$outFile`" `"$url`""
      if ($code -eq 0 -and (Test-Path $outFile)) { return }
    }
    $wc = New-Object System.Net.WebClient
    $wc.DownloadFile($url, $outFile)
  }

  function Extract-Silent($zipPath, $destDir) {
    New-Item -ItemType Directory -Force -Path $destDir | Out-Null
    $tar = Join-Path $env:SystemRoot "System32\tar.exe"
    if (Test-Path $tar) {
      $code = Run-Hidden $tar "-xf `"$zipPath`" -C `"$destDir`""
      if ($code -eq 0) { return }
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $destDir)
  }

  try {
    $engineDst = Join-Path $env:LOCALAPPDATA "AnimatedCaptions\engine"
    $toolsDir  = Join-Path $engineDst "tools"
    $cepParent = Join-Path $env:APPDATA "Adobe\CEP\extensions"
    $cepDst    = Join-Path $cepParent "com.animatedcaptions.lite"

    $state.StepText = "Registrando extensão no Adobe After Effects..."
    $state.Percent  = 12
    foreach ($v in 9..16) {
      $regPath = "HKCU:\Software\Adobe\CSXS.$v"
      if (-not (Test-Path $regPath)) { New-Item -Path $regPath -Force | Out-Null }
      Set-ItemProperty -Path $regPath -Name "PlayerDebugMode" -Value "1" -Type String
    }

    if (Test-Path $cepDst) { Remove-Item -LiteralPath $cepDst -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $cepDst | Out-Null
    Copy-Item -Path (Join-Path $rootDir "panel\*") -Destination $cepDst -Recurse -Force

    $state.StepText = "Configurando motor local de legendas..."
    $state.Percent  = 24
    New-Item -ItemType Directory -Force -Path $engineDst | Out-Null
    New-Item -ItemType Directory -Force -Path $toolsDir | Out-Null
    Copy-Item -Path (Join-Path $rootDir "engine\*") -Destination $engineDst -Recurse -Force

    $cfgFile = Join-Path $engineDst "config.json"
    if (Test-Path $cfgFile) {
      try {
        $cfgRaw = [System.IO.File]::ReadAllText($cfgFile).TrimStart([char]0xFEFF)
        $cfgObj = $cfgRaw | ConvertFrom-Json
        if ($cfgObj.toolsDir -and (Test-Path $cfgObj.toolsDir)) {
          $toolsDir = $cfgObj.toolsDir
        }
      } catch {}
    }

    $offlineTools = Join-Path $rootDir "tools"
    if (Test-Path $offlineTools) {
      Copy-Item -Path "$offlineTools\*" -Destination $toolsDir -Recurse -Force
    }

    $tmpBase = Join-Path $env:TEMP ("animcap_setup_" + [Guid]::NewGuid().ToString("N").Substring(0, 8))
    New-Item -ItemType Directory -Force -Path $tmpBase | Out-Null

    try {
      $sysNode  = "C:\Program Files\nodejs\node.exe"
      $portNode = Join-Path $toolsDir "node\node.exe"
      $pathNode = Get-Command node.exe -ErrorAction SilentlyContinue
      if ((-not (Test-Path $sysNode)) -and (-not (Test-Path $portNode)) -and (-not $pathNode)) {
        $state.StepText = "Preparando motor de execução local (etapa 1 de 4)..."
        $state.Percent  = 35
        $nodeZip = Join-Path $tmpBase "node.zip"
        $nodeExt = Join-Path $tmpBase "node_ext"
        Download-Silent "https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-x64.zip" $nodeZip
        Extract-Silent $nodeZip $nodeExt
        $foundNode = Get-ChildItem -Path $nodeExt -Recurse -Filter "node.exe" | Select-Object -First 1
        if (-not $foundNode) { throw "Falha ao configurar runtime local (node)." }
        New-Item -ItemType Directory -Force -Path (Join-Path $toolsDir "node") | Out-Null
        Copy-Item -LiteralPath $foundNode.FullName -Destination $portNode -Force
      }

      $ffExe = Join-Path $toolsDir "ffmpeg\ffmpeg.exe"
      if (-not (Test-Path $ffExe)) {
        $state.StepText = "Baixando renderizador de vídeo transparente (etapa 2 de 4)..."
        $state.Percent  = 52
        $ffZip = Join-Path $tmpBase "ffmpeg.zip"
        $ffExt = Join-Path $tmpBase "ff_ext"
        Download-Silent "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip" $ffZip
        Extract-Silent $ffZip $ffExt
        $foundFf = Get-ChildItem -Path $ffExt -Recurse -Filter "ffmpeg.exe" | Select-Object -First 1
        if (-not $foundFf) { throw "Falha ao configurar renderizador (ffmpeg)." }
        New-Item -ItemType Directory -Force -Path (Join-Path $toolsDir "ffmpeg") | Out-Null
        Copy-Item -LiteralPath $foundFf.FullName -Destination $ffExe -Force
      }

      $wDir = Join-Path $toolsDir "whisper\Release"
      $wExe = Join-Path $wDir "whisper-cli.exe"
      if (-not (Test-Path $wExe)) {
        $state.StepText = "Baixando motor de transcrição por voz (etapa 3 de 4)..."
        $state.Percent  = 68
        $wUrl = "https://github.com/ggml-org/whisper.cpp/releases/download/v1.7.6/whisper-bin-x64.zip"
        try {
          $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/ggml-org/whisper.cpp/releases/latest" -Headers @{ "User-Agent" = "AnimatedCaptionsSetup" } -TimeoutSec 10
          $asset = $rel.assets | Where-Object { $_.name -eq "whisper-bin-x64.zip" } | Select-Object -First 1
          if ($asset -and $asset.browser_download_url) { $wUrl = $asset.browser_download_url }
        } catch {}
        $wZip = Join-Path $tmpBase "whisper.zip"
        $wExt = Join-Path $tmpBase "w_ext"
        Download-Silent $wUrl $wZip
        Extract-Silent $wZip $wExt
        New-Item -ItemType Directory -Force -Path $wDir | Out-Null
        Get-ChildItem -Path $wExt -Recurse -File | Copy-Item -Destination $wDir -Force
        if ((-not (Test-Path $wExe)) -and (Test-Path (Join-Path $wDir "main.exe"))) {
          Copy-Item -LiteralPath (Join-Path $wDir "main.exe") -Destination $wExe -Force
        }
      }

      $modelDir = Join-Path $toolsDir "models"
      $modelBin = Join-Path $modelDir "ggml-small.bin"
      if ((-not (Test-Path $modelBin)) -or ((Get-Item $modelBin).Length -lt 100000000)) {
        $state.StepText = "Baixando modelo de IA em Português (etapa 4 de 4 — apenas na 1ª vez)..."
        $state.Percent  = 82
        New-Item -ItemType Directory -Force -Path $modelDir | Out-Null
        Download-Silent "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin" $modelBin
      }
    } finally {
      Remove-Item -LiteralPath $tmpBase -Recurse -Force -ErrorAction SilentlyContinue
    }

    $state.StepText = "Ativando serviço invisível em segundo plano..."
    $state.Percent  = 95
    $vbsPath = Join-Path $engineDst "iniciar-auxiliar.vbs"
    $psiVbs = New-Object System.Diagnostics.ProcessStartInfo
    $psiVbs.FileName = "wscript.exe"
    $psiVbs.Arguments = "//B `"$vbsPath`""
    $psiVbs.CreateNoWindow = $true
    $psiVbs.UseShellExecute = $false
    [System.Diagnostics.Process]::Start($psiVbs) | Out-Null
    Start-Sleep -Milliseconds 900

    $state.StepText = "Instalação concluída!"
    $state.Percent  = 100
    $state.Done     = $true
  } catch {
    $state.Error = $_.Exception.Message
    $state.Done  = $true
  }
}

$form = New-Object System.Windows.Forms.Form
$form.Text = "Animated Captions Lite — Instalador"
$form.Size = New-Object System.Drawing.Size(440, 165)
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
$form.MaximizeBox = $false
$form.MinimizeBox = $true
$form.BackColor = [System.Drawing.Color]::FromArgb(29, 29, 29)
$form.ForeColor = [System.Drawing.Color]::FromArgb(240, 240, 240)

$lblTitle = New-Object System.Windows.Forms.Label
$lblTitle.Text = "Instalando Animated Captions Lite"
$lblTitle.Font = New-Object System.Drawing.Font("Segoe UI", 11, [System.Drawing.FontStyle]::Bold)
$lblTitle.ForeColor = [System.Drawing.Color]::FromArgb(255, 132, 24)
$lblTitle.Location = New-Object System.Drawing.Point(18, 16)
$lblTitle.Size = New-Object System.Drawing.Size(395, 24)
$form.Controls.Add($lblTitle)

$lblStep = New-Object System.Windows.Forms.Label
$lblStep.Text = $state.StepText
$lblStep.Font = New-Object System.Drawing.Font("Segoe UI", 9)
$lblStep.ForeColor = [System.Drawing.Color]::FromArgb(220, 220, 220)
$lblStep.Location = New-Object System.Drawing.Point(18, 46)
$lblStep.Size = New-Object System.Drawing.Size(395, 22)
$form.Controls.Add($lblStep)

$bar = New-Object System.Windows.Forms.ProgressBar
$bar.Location = New-Object System.Drawing.Point(18, 78)
$bar.Size = New-Object System.Drawing.Size(390, 20)
$bar.Minimum = 0
$bar.Maximum = 100
$bar.Value = 5
$form.Controls.Add($bar)

$ps = [PowerShell]::Create()
$null = $ps.AddScript($workerScript).AddArgument($rootDir).AddArgument($state)
$asyncRes = $ps.BeginInvoke()

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 150
$timer.Add_Tick({
  $lblStep.Text = $state.StepText
  $val = [Math]::Max(0, [Math]::Min(100, [int]$state.Percent))
  $bar.Value = $val

  if ($state.Done) {
    $timer.Stop()
    try { $ps.EndInvoke($asyncRes) | Out-Null } catch {}
    $ps.Dispose()
    $form.Close()

    if ($state.Error) {
      [System.Windows.Forms.MessageBox]::Show(
        "Não foi possível concluir a instalação:`n`n" + $state.Error,
        "Animated Captions Lite",
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Error
      ) | Out-Null
    } else {
      [System.Windows.Forms.MessageBox]::Show(
        "Instalação concluída com sucesso!`n`nAbra (ou reinicie) o Adobe After Effects e acesse:`nJanela > Extensões > Animated Captions Lite",
        "Animated Captions Lite",
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Information
      ) | Out-Null
    }
  }
})
$timer.Start()

[void]$form.ShowDialog()
