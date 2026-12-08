# 薄壳：只定位自身目录，把服务器目录交给稳定层。
$Dir = $PSScriptRoot
& node (Join-Path $Dir '..\..\scripts\deploy\update.mjs') --server-dir $Dir @args
exit $LASTEXITCODE
