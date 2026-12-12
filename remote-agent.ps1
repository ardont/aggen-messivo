<#
.SYNOPSIS
    Remote Swarm Agent Execution Bridge
    Target: Debian 13 Node (100.111.80.64:7777)
#>
param(
    [string]$Command,
    [string]$TaskName = "agent-task",
    [switch]$Background,
    [switch]$Stats,
    [switch]$Benchmark
)

# Worker node daemon URL (MODE 2: local + workers). Override with REMOTE_AGENT_URL.
$ServerUrl = if ($env:REMOTE_AGENT_URL) { $env:REMOTE_AGENT_URL } else { "http://127.0.0.1:7777" }

if ($Stats) {
    $s = Invoke-RestMethod -Uri "$ServerUrl/api/stats"
    Write-Host "================ DEBIAN SWARM COMPUTE NODE ================" -ForegroundColor Cyan
    Write-Host "Host:        $($s.hostname) ($($s.os))"
    Write-Host "CPU:         $($s.cpu.cores_count) Cores ($($s.cpu.overall_percent)% load) | Per core: $($s.cpu.per_core_percent -join '%, ')%"
    Write-Host "RAM:         $([math]::Round($s.memory.used_mb/1024, 2)) GB used / $([math]::Round($s.memory.total_mb/1024, 2)) GB total ($($s.memory.percent)%)"
    Write-Host "Disk:        $($s.disk.free_gb) GB free of $($s.disk.total_gb) GB"
    Write-Host "Active jobs: $($s.active_background_tasks)"
    Write-Host "===========================================================" -ForegroundColor Cyan
    return
}

if ($Benchmark) {
    Write-Host "[..] Running 4-core parallel prime benchmark on Debian node..." -ForegroundColor Yellow
    $b = Invoke-RestMethod -Uri "$ServerUrl/api/swarm/benchmark" -Method Post
    Write-Host "[SUCCESS] $($b.benchmark)" -ForegroundColor Green
    Write-Host "Cores utilized: $($b.cores_utilized) / Duration: $($b.duration_sec)s / Score: $($b.score_ops_sec) ops/sec"
    return
}

if (-not $Command) {
    Write-Host "Usage: .\remote-agent.ps1 -Command '<bash or docker command>' [-TaskName <name>] [-Background]" -ForegroundColor Yellow
    Write-Host "       .\remote-agent.ps1 -Stats" -ForegroundColor Yellow
    Write-Host "       .\remote-agent.ps1 -Benchmark" -ForegroundColor Yellow
    return
}

$payload = @{
    command = $Command
    task_name = $TaskName
    background = [bool]$Background
} | ConvertTo-Json

$res = Invoke-RestMethod -Uri "$ServerUrl/api/tasks/run" -Method Post -Body $payload -ContentType "application/json"

if ($Background) {
    Write-Host "[QUEUED] Task ID: $($res.task_id) running in background." -ForegroundColor Green
    Write-Host "Check status at: $ServerUrl$($res.check_status_url)" -ForegroundColor Cyan
} else {
    Write-Host "================ TASK RESULT [$($res.status). Exit: $($res.exit_code). Duration: $($res.duration_sec)s] ================" -ForegroundColor $(if ($res.status -eq "completed") { "Green" } else { "Red" })
    if ($res.stdout) {
        Write-Host "--- STDOUT ---" -ForegroundColor White
        Write-Host $res.stdout
    }
    if ($res.stderr) {
        Write-Host "--- STDERR ---" -ForegroundColor Yellow
        Write-Host $res.stderr
    }
}
