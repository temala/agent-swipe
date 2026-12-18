# agent-swipe shell integration for zsh.
ZDOTDIR="$__as_user_zdotdir"
[ -f "$__as_user_zdotdir/.zshrc" ] && . "$__as_user_zdotdir/.zshrc"

if [ -n "$AGENT_SWIPE_SETTINGS" ]; then
  claude() { command claude --settings "$AGENT_SWIPE_SETTINGS" "$@"; }
fi

__agent_swipe_osc7() { local p="${PWD//\%/%25}"; printf '\033]7;file://%s%s\007' "$HOST" "${p// /%20}"; }
autoload -Uz add-zsh-hook 2>/dev/null && add-zsh-hook precmd __agent_swipe_osc7

# Hand ZDOTDIR back so later zsh files and child shells behave normally.
ZDOTDIR="$__as_user_zdotdir"
