# agent-swipe shell integration for PowerShell (loaded with -NoExit -Command ". '<this file>'").
# 1. `claude` wrapper that passes agent-swipe's per-terminal hooks with --settings.
# 2. Prompt wrapper that reports the cwd with OSC 7.

if ($env:AGENT_SWIPE_SETTINGS) {
  function global:claude {
    $real = Get-Command claude -CommandType Application, ExternalScript -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $real) { Write-Error "claude was not found on PATH"; return }
    & $real.Source --settings $env:AGENT_SWIPE_SETTINGS @args
  }
}

$global:__agentSwipeOriginalPrompt = $function:prompt
function global:prompt {
  $loc = $executionContext.SessionState.Path.CurrentLocation
  if ($loc.Provider.Name -eq 'FileSystem') {
    $p = $loc.ProviderPath -replace '\\', '/'
    $uri = 'file://' + $env:COMPUTERNAME + '/' + [System.Uri]::EscapeDataString($p).Replace('%2F', '/').Replace('%3A', ':')
    [Console]::Write("$([char]27)]7;$uri$([char]7)")
  }
  & $global:__agentSwipeOriginalPrompt
}
