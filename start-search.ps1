param([switch]$ConfigureSearch)
$ErrorActionPreference = 'Stop'
try {
    $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    $env:ZHIJIAN_OPEN_BROWSER = '1'
    & $node (Join-Path $PSScriptRoot 'start.mjs')
    exit $LASTEXITCODE
} catch {
    Write-Host '启动失败。请确认已安装 Node.js，并从项目文件夹启动。'
    exit 1
}
