# Windows PowerShell 启动脚本：先 init（可用 $env:SKIP_INIT='1' 跳过），再启动 API。
# 与同目录 start.sh / start.cmd 行为一致。
$ErrorActionPreference = 'Stop'

$Dir = $PSScriptRoot
$WebRoot = Resolve-Path (Join-Path $Dir '..\..')
Set-Location $WebRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error '未找到 node，请先安装 Node.js（>=20.19 或 >=22.12）'
  exit 1
}

if ($env:SKIP_INIT -ne '1') {
  & node scripts/deploy/init.mjs --server-dir $Dir
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
}

& node scripts/deploy/run.mjs --server-dir $Dir
exit $LASTEXITCODE
