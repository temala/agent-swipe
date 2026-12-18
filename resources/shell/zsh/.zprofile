if [ -f "$__as_user_zdotdir/.zprofile" ]; then
  ZDOTDIR="$__as_user_zdotdir"
  . "$__as_user_zdotdir/.zprofile"
  ZDOTDIR="$__as_self_zdotdir"
fi
