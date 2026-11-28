# Codex limits for OpenCode

A small OpenCode 2 terminal plugin that shows how much of your ChatGPT Codex quota remains and when each limit resets. It appears directly below the prompt:

```text
Codex limits: 5h 89% 4h43m • 7d 89% 4d10h
```

Each entry shows the limit window, the percentage remaining, and the time until reset. The plugin reads quota from the local Codex CLI every two minutes without sending a prompt.

## Requirements

- [OpenCode 2](https://opencode.ai/docs/) terminal UI
- [Codex CLI](https://developers.openai.com/codex/cli/) signed in to your ChatGPT account
- Git

Tested on Linux with OpenCode 2.4.2 and Codex CLI 0.172.0.

## Install

1. If needed, install Codex CLI using the link above and run `codex login`. Check your sign-in with `codex login status`.
2. Clone this repo into the OpenCode plugin directory:

   ```sh
   plugins="${XDG_CONFIG_HOME:-$HOME/.config}/opencode/plugins"
   mkdir -p "$plugins"
   git clone https://github.com/wntnd/opencode-codex-limits.git "$plugins/codex-quota"
   ```

3. Run `/reload` in OpenCode. The quota should appear below the input field.

If the status says `unavailable`, run `codex login status`, then open `codex` and check `/status`. The plugin uses the account signed in to Codex CLI, so make sure it's the account whose limits you want to see.

## Update

```sh
git -C "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/plugins/codex-quota" pull --ff-only
```

Run `/reload` in OpenCode after updating.
