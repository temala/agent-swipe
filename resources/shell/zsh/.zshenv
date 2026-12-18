# agent-swipe: load the user's own .zshenv with their ZDOTDIR, remember any ZDOTDIR it sets,
# then point ZDOTDIR back at agent-swipe's folder so our .zshrc runs.
__as_user_zdotdir="${AGENT_SWIPE_USER_ZDOTDIR:-$HOME}"
__as_self_zdotdir="$ZDOTDIR"
if [ -f "$__as_user_zdotdir/.zshenv" ]; then
  ZDOTDIR="$__as_user_zdotdir"
  . "$__as_user_zdotdir/.zshenv"
  __as_user_zdotdir="${ZDOTDIR:-$HOME}"
  ZDOTDIR="$__as_self_zdotdir"
fi
