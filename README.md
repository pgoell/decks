# decks

Deck library, sharing and co-editing for people and agents, around the pptxkit engine

## Setup

Needs [mise](https://mise.jdx.dev).

```sh
mise install      # bun, lefthook, cocogitto, jq
mise run install  # git hooks + dependencies
mise run test
mise run lint     # biome + tsc
```

The Claude Code hook in `.claude/settings.json` needs `jq` on `PATH` or in mise's global config (`mise use -g jq`): it reads no project's mise config, so the `jq` above does not serve it.

`.claude/settings.json` also turns on [pstack](https://github.com/cursor/plugins/tree/main/pstack), a Claude Code plugin for planning, reviewing and proving changes. The settings pin it to a commit, because a plugin can run commands on your machine; read what changed before you move the pin. Once per machine, run `claude plugin marketplace add "cursor/plugins#$(jq -r '.extraKnownMarketplaces["cursor-plugins"].source.ref' .claude/settings.json)"` and, in this repo, `claude plugin install pstack@cursor-plugins --scope project`. Then run `/pstack:setup-pstack` in a session: it writes which model takes which role to `~/.claude/rules/pstack-models.md`, outside the repo.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org); the `commit-msg` hook checks them with cocogitto.
