# claude-profiles

Switch between Claude Code MAX subscription accounts from the command line.

## The problem

Claude Code stores one set of OAuth credentials at a time (`~/.claude/.credentials.json`). If you have multiple MAX subscriptions — personal, work, client — you have to log out and back in every time you switch. `claude-profiles` saves and restores these credential sets by name, making account switching instant.

## Install

```bash
bun install -g claude-profiles
```

Requires [Bun](https://bun.sh) >= 1.0 and Claude Code with a MAX subscription.

## Quick start

```bash
# Save your current login as "personal"
claude-profiles save personal

# Log into your work account (claude login), then save it
claude-profiles save work

# Switch between them instantly
claude-profiles switch personal
claude-profiles switch work
```

## Commands

| Command | Description |
|---------|-------------|
| `save <name>` | Save current credentials as a named profile |
| `switch <name>` | Switch to a saved profile (auto-saves current first) |
| `list` | List all saved profiles with email and status |
| `current` | Show the active profile with details |
| `remove <name>` | Delete a saved profile (can't remove the active one) |
| `doctor` | Health check — token expiry, orphaned files, config issues |

Aliases: `ls` for `list`, `rm` for `remove`.

## Shell aliases

Add to your `~/.bashrc` or `~/.zshrc`:

```bash
alias cp-save='claude-profiles save'
alias cp-switch='claude-profiles switch'
alias cp-ls='claude-profiles list'
alias cp-doc='claude-profiles doctor'
```

## direnv integration

Auto-switch profiles when entering a project directory. Add to a project's `.envrc`:

```bash
# .envrc
claude-profiles switch work
```

Then `cd`-ing into that directory activates the `work` profile automatically.

## How it works

For each saved profile, `claude-profiles` stores two files in `~/.claude/`:

| File | Contents |
|------|----------|
| `.credentials-<name>.json` | Copy of `.credentials.json` (OAuth tokens) |
| `.profile-<name>.json` | The `oauthAccount` object from `~/.claude.json` |

The active profile name is tracked in `~/.claude/.active-profile`.

When you `switch`, the tool:
1. Auto-saves the current profile's credentials (so nothing is lost)
2. Copies the target profile's credentials into `.credentials.json`
3. Patches the `oauthAccount` field in `~/.claude.json`
4. Updates the active profile marker

No data leaves your machine. No network requests. Just file copies.

## Caveats

- **Running sessions are unaffected** — switching profiles only affects new Claude Code sessions. Existing sessions keep their original credentials until they expire.
- **One active account at a time** — Claude Code reads from a single credential file, so only one profile can be active.
- **Token expiry** — saved tokens expire naturally. Use `claude-profiles doctor` to check expiry and re-login if needed.

## Requirements

- [Bun](https://bun.sh) >= 1.0
- Claude Code with MAX subscription
- At least one authenticated session (`~/.claude/.credentials.json` must exist)

## License

MIT
