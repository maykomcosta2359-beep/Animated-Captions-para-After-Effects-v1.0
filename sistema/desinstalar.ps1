Add-Type -AssemblyName System.Windows.Forms

$ans = [System.Windows.Forms.MessageBox]::Show(
  "Deseja remover o plugin Animated Captions Lite do seu computador?",
  "Desinstalar Animated Captions",
  [System.Windows.Forms.MessageBoxButtons]::YesNo,
  [System.Windows.Forms.MessageBoxIcon]::Question
)
if ($ans -ne [System.Windows.Forms.DialogResult]::Yes) { exit 0 }

try {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'AnimatedCaptions' -or $_.CommandLine -match '3737' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
} catch {}

$cepDst = Join-Path $env:APPDATA "Adobe\CEP\extensions\com.animatedcaptions.lite"
if (Test-Path $cepDst) {
  Remove-Item -LiteralPath $cepDst -Recurse -Force -ErrorAction SilentlyContinue
}

$engDst = Join-Path $env:LOCALAPPDATA "AnimatedCaptions"
if (Test-Path $engDst) {
  Remove-Item -LiteralPath $engDst -Recurse -Force -ErrorAction SilentlyContinue
}

[System.Windows.Forms.MessageBox]::Show(
  "Animated Captions Lite foi desinstalado com sucesso.",
  "Desinstalação Concluída",
  [System.Windows.Forms.MessageBoxButtons]::OK,
  [System.Windows.Forms.MessageBoxIcon]::Information
) | Out-Null
