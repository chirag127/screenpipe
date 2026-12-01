# screenpipe — AI that knows everything you've seen, said, or heard
# https://screenpipe.com
$ErrorActionPreference = 'Stop'
foreach ($command in @('git', 'bun', 'cargo', 'cl', 'cmake', 'ninja', 'sccache', '7z')) {
    Get-Command $command -ErrorAction Stop | Out-Null
}
if (-not (Test-Path "$env:LIBCLANG_PATH/libclang.dll")) { throw 'LLVM libclang.dll is required' }
$root = Join-Path $env:GITHUB_WORKSPACE 'apps/screenpipe-app-tauri/src-tauri'
$lib = Join-Path $root 'onnxruntime-win-x64-1.24.2/lib'
New-Item -ItemType Directory -Force -Path $lib | Out-Null
$downloads = Join-Path $env:RUNNER_TEMP ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $downloads | Out-Null
Invoke-WebRequest 'https://www.nuget.org/api/v2/package/Microsoft.ML.OnnxRuntime.DirectML/1.24.2' -OutFile "$downloads/ort.zip"
Invoke-WebRequest 'https://www.nuget.org/api/v2/package/Microsoft.AI.DirectML/1.15.4' -OutFile "$downloads/dml.zip"
Expand-Archive "$downloads/ort.zip" "$downloads/ort"
Expand-Archive "$downloads/dml.zip" "$downloads/dml"
Copy-Item "$downloads/ort/runtimes/win-x64/native/onnxruntime.dll" $lib
Copy-Item "$downloads/ort/runtimes/win-x64/native/onnxruntime.lib" $lib
Copy-Item "$downloads/dml/bin/x64-win/DirectML.dll" $lib
& "$env:GITHUB_WORKSPACE/.github/scripts/setup-vulkan-windows.ps1" -Architecture x64 -StageRuntimeDirectory $lib
Copy-Item "$lib/VulkanRT-License.txt" $root
foreach ($runtime in @('onnxruntime.dll', 'onnxruntime.lib', 'DirectML.dll')) {
    if (-not (Test-Path (Join-Path $lib $runtime) -PathType Leaf)) { throw "Missing staged ONNX runtime: $runtime" }
}
# The audio build script otherwise downloads obsolete ORT 1.22 despite this staged runtime.
"SCREENPIPE_SKIP_ONNX_DOWNLOAD=1" | Out-File $env:GITHUB_ENV -Append -Encoding utf8
"ORT_STRATEGY=system" | Out-File $env:GITHUB_ENV -Append -Encoding utf8
"ORT_LIB_LOCATION=$lib" | Out-File $env:GITHUB_ENV -Append -Encoding utf8
"ORT_PREFER_DYNAMIC_LINK=1" | Out-File $env:GITHUB_ENV -Append -Encoding utf8
$lib | Out-File $env:GITHUB_PATH -Append -Encoding utf8
