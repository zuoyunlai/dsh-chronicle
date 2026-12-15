<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)"
            srcset="https://raw.githubusercontent.com/zuoyunlai/dsh-chronicle/main/docs/brand/banner-dark.png">
    <source media="(prefers-color-scheme: light)"
            srcset="https://raw.githubusercontent.com/zuoyunlai/dsh-chronicle/main/docs/brand/banner-light.png">
    <img src="https://raw.githubusercontent.com/zuoyunlai/dsh-chronicle/main/docs/brand/banner-dark.png"
         alt="dsh-chronicle · Chronicle" width="720">
  </picture>
</p>

# Chronicle · dsh-chronicle

**English** · [中文](README.md)

> English translation of `README.md`; the Chinese version is in `README.md`.

Every day, **Chronicle (qiju-zhu)** closes what you did with DeepSeek Harness into an **auditable decision ledger + Markdown chronicle**, ranked by importance: cross-session, evidence-backed, traceable, and portable.

> **What it is**: a ledger that answers "three months from now, can I still find out why that call was made that day?", plus a passage per week you can paste somewhere directly.
> **What it is not**: not a semantic memory system, no vector search, and it does not "remember preferences" for you — that is mnemon / OpenViking territory.

The output is a standalone Obsidian vault with **zero third-party dependencies** — `dependencies` is empty; it only declares the host-provided `@deepseek-ai/*`.

> **Status: v2.6.5** (positioning: an auditable decision ledger + chronicle)
> Capture → backfill → outline → rule/LLM scoring → **daily digest + seven blocks** → weekly file → per-day timeline → entity graph and entity pages → fact library → cross-day leads → rule export → right-sidebar panel.
> 262 tests (`npm test`), all green.

---

## What it solves

- **"Why was that call made that day" cannot be looked up**: conversations cannot be paged back, and commit records only say what changed, not why.
- **Write-in memory has no chain of evidence**: it stores only conclusions, not which day, which conversation, or which turn produced them; auditing needs the latter.
- **Daily-report tools give you only a running log**: unsorted, without evidence, not traceable, and not exportable.

## What it explicitly does not do

- No vector semantic search, no full historical backfill
- Does not replace real-time working memory (mnemon / OpenViking territory)
- Does not push any code; `gitCommit` only makes local commits
- **Does not do "learns you on its own" memory**: this plugin does not assume it understands you better than your own notes

---

## Three-layer structure

| Layer | Directory | Contents |
|---|---|---|
| **Annalistic (chronological)** | `chronicle/2026-W46.md` | One file per week. One block per day: **daily digest + project progress / conclusions and decisions / conventions and definitions / pitfalls and root causes / rejected proposals / open questions / other progress** |
| **Biographical (frozen)** | `entities/`, `graph/` | Entity pages and a co-occurrence graph. The panel's "Graph" view keeps the read-only visualization, with **no further investment** — measured: 20 of 28 entity pages were source-code filenames, and the information gain was below the maintenance cost |
| **Topical (event-based)** | `facts/`, `MEMORY.md` | Atomic conclusions that **do not expire with dates**: decisions / conventions / pitfalls / rejected proposals / open questions. `MEMORY.md` is the index; read it first to decide which entry to open |

### Two partitions of the fact layer

Facts are split into `scope: general` (your work knowledge) and `scope: tool-self` (a record of the tool's own development history).

- `general` goes into the main `MEMORY.md` index and into the rule export
- `tool-self` gets its own section and **stays out of the rule export**

This way, "tool development notes" and "work memory" can coexist without contaminating each other.

---

## Installation

**How to install: in DSH's "Settings → Plugins", search for `dsh-chronicle` and install it.** Plugin management does three things at once:
installs the dependencies, adds it to `dsh.profile.bundles`, and applies the package's `cordis.patch.yml`.

Command-line equivalent:

```bash
dsh plugin --profile <your profile> add dsh-chronicle
```

⚠️ **`dsh plugin ... add` merely forwards to pnpm; it installs the package but does not enable it.**
After installing, you must go back to "Settings → Plugins" and **turn this plugin on**, otherwise the `chronicle_*` tools will not appear
(observed as "installed but all tools vanished").

After installing, restart the process for that profile. Then ask in a session, "is chronicle installed?",
and the model will call `chronicle_ping` to self-check; the output shows the version, data directory, output directory, and host-service readiness.

---

## Tools (11)

| Tool | Purpose |
|---|---|
| `chronicle_ping` | Self-check: version, directories, configuration, service readiness, backfill progress |
| `chronicle_close` | Immediately close a given day (`scoring` can override rule/llm for one run; `dryRun` previews only) |
| `chronicle_doctor` | Log health check: line counts, duplicate keys, bad lines, thinking pollution, dropped counts |
| `chronicle_today` | Get one day's records, sorted by importance descending |
| `chronicle_search` | Cross-day search (exact entity names + IDF term frequency + single-character fallback; the 2-hop graph and half-life were cut) |
| `chronicle_related` | Given an entity, return graph neighbors and related records |
| `chronicle_facts` | List the fact library (filterable by kind / project / q / scope) |
| `chronicle_why` | **Evidence retrieval**: given a decision or a day, return the conclusion / why / detector + evidence turns and the tool calls after each turn (it also reports whether the evidence can be traced back to its source) |
| `chronicle_review` | Old conclusions that are due for review (derived once and long unconfirmed, or carrying an expiry condition) |
| `chronicle_export_rules` | Export a rules section you can paste into `AGENTS.md` (with begin/end markers) and report "+N/−M versus last time" |
| `chronicle_capsule` | Time capsule: leave a line for your future self |

## Panel

The right-sidebar "Chronicle" panel has six views: **Recent / Search / Related / Facts / Leads / Graph**.

- **Recent** is a per-day **timeline**: each day's block = date + weekday + item count → that day's daily digest → entries grouped by section.
  When the daily digest is missing, it tells you how to produce one instead of leaving a blank.
- **Graph** is a zero-dependency force-directed graph (wheel to zoom, drag the background to pan, drag nodes, double-click to reset);
  click a green node to open the fact library, a brown/yellow node to open search.

---

## Standalone CLI (no DSH host required)

```bash
# Import a Claude Code session as event rows (re-imports are de-duplicated by sid#seq)
dsh-chronicle import claude-code ~/.claude/projects/<project>/<session>.jsonl \
  --data ~/.dsh/dsh-chronicle

# Close a day and produce the weekly file + ledger without the host
dsh-chronicle close 2026-11-20 --data ~/.dsh/dsh-chronicle --vault ~/dsh-chronicle-vault
```

Collection is the only host-coupled point (`session/event` subscription + backfill);
event JSONL → close → ledger is harness-agnostic. Any harness that can emit
`{sid, seq, ts, kind, text, ws}` rows reuses the same pipeline.
Current adapter: Claude Code (`lib/adapters/claude-code.mjs`).

## Where the data lives

| Directory | Contents | What happens if deleted |
|---|---|---|
| `~/.dsh/dsh-chronicle/` (configurable) | Raw event JSONL, state, outline cache | **Cannot be rebuilt** |
| `~/dsh-chronicle-vault/` (configurable) | Weekly-file Markdown, entity pages, fact pages, rule export | **Can be regenerated**; open this layer directly in Obsidian |

The two are deliberately separated: the vault can be deleted freely, the data cannot.

---

## Permissions (what it can and cannot do)

In `package.json`, under `dsh.capabilities`, the plugin declares the host surfaces it uses:

| Capability | Where it is used |
|---|---|
| `tools:register` | Registers the 11 `chronicle_*` tools |
| `sessions:read` | Background backfill reads historical sessions (read-only, never rewrites any session) |
| `system-prompt:write` | Appends **one line** of summary to the system prompt (see disclosure below) |
| `fs:read` | Reads its own data directory |
| `network:egress` | The panel client `fetch`es same-origin `/chronicle/api/*` (same-origin, read-only; since DSH 0.2.2-rc.2 the host enforces its own authentication by default — an unauthenticated direct call gets 401, and the plugin's loopback guard remains as defence in depth) |

`dsh.labels` marks it as `prompt-modification` — because it genuinely touches the system prompt.

### What it does not do (declared item by item in `dsh.commitments`)

- **Does not upload sessions**: events are written only to the local `events/*.jsonl`. The sole exception is `scoring: llm` (off by default) —
  it hands that day's **outline** (per turn, user ≤160 chars / assistant ≤100 chars) to the host `llm` service for a single scoring pass;
  the provider follows the model you currently selected, the plugin hard-codes no address; see `dsh.disclosure.llmEgress`
- **No third-party relay**: there are no third-party endpoints (`disclosure.endpoints` is an empty array)
- **Does not read credentials**: never touches `ctx.credentials`
- **Does not silently rewrite the prompt**: it only appends one registered context block, see the disclosure below
- **Registers no LLM adapter / webhook** and **takes over none** of the security seams such as shell / credentials / sandbox
- **No hard-coded sandbox bypass**

### What gets injected into your prompt (`dsh.disclosure.systemPrompt`)

One **line** is always resident, at most `injectBudget` characters (default 140):

```
[chronicle] 12 items today · one convention and one pitfall to avoid
```

It prefers one convention/decision "from the same project as what you have been working on recently" plus one pitfall to avoid; when no usable fact exists, it falls back to the day's item count.
On days with no records, **the whole line does not appear**. To turn it off: `injectLine: false` in the configuration.

### Data retention (`dsh.disclosure.retention`)

Everything stays on the local machine; the plugin never uploads automatically. With `keepDays=0` (the default) it **does not delete anything automatically** either — cleanup is up to you;
only a positive integer makes it prune `events/` by age (`facts/` and the outputs are never deleted automatically).

---

## Configuration

20 settings, changed in "Settings → Plugins → Chronicle". The commonly used ones:

| Key | Default | Description |
|---|---|---|
| `vaultDir` | `~/dsh-chronicle-vault` | Output directory; open this layer directly in Obsidian |
| `dataDir` | `$DSH_HOME/dsh-chronicle` | Private data; leave empty for the default |
| `tickMinutes` | `5` | Polling interval. It only decides whether a close is due |
| `importanceFloor` | `3` | Items below this star level are folded into the appendix |
| `scoring` | `rule` | `rule` calls no model but produces no daily digest; only `llm` produces a daily digest |
| `gitCommit` | `true` | Make a local commit to the vault after closing (**commit only, never push**) |
| `injectLine` | `true` | Whether to inject that one-line summary |
| `injectBudget` | `140` | **Character** limit for the injected line (including the `[chronicle]` prefix) |
| `injectTtlDays` | `30` | Only inject facts that have still appeared within the last N days (a recurrence renews them from its last occurrence); `0` = no limit |
| `llmTimeout` | `120` | LLM scoring timeout (seconds); on timeout it falls back to rule scoring and never blocks the close |
| `redact` | `true` | Redact credentials before writing to disk |
| `maxEventsPerDay` | `5000` | Per-day event cap; overflow is counted and reported |
| `entityRule` | `off` | Entity-page threshold, frozen by default; `on-hit` / `score` / `always` re-enable it |
| `entityMinScore` | `4` | Threshold when `entityRule=score` (implemented as a co-occurrence degree, not a star level) |
| `panel` | `true` | Whether to register the panel routes; when `false` the panel shows "disabled in settings" |
| `uiLocale` | `auto` | Panel language: `auto` / `zh` / `en` |
| `weekFile` | `true` | One file per week; turning it off falls back to per-day (365 files a year will bog down Obsidian) |
| `includeSubagent` | `false` | Whether to include subagent sessions |
| `panelGuard` | `loopback` | Panel routes accept only GET from loopback peers with a loopback Host. Since DSH 0.2.2-rc.2, routes registered through `webServer.register` default to `auth:'required'`: an unauthenticated direct call gets 401 (the panel works inside a logged-in Web session and inside Desktop). `off` only disables the plugin's own loopback guard, not host authentication; use it only for LAN access with full awareness |
| `keepDays` | `0` | When `>0`, automatically prune `events/*.jsonl` older than this (0 = never prune) |

For the full list, see the `chronicle_ping` output or the settings page.

---

## Upgrading and uninstalling

**Upgrade** (click update in DSH's "Settings → Plugins", or use the command line):

```bash
dsh plugin --profile <profile> add dsh-chronicle@latest
```

Upgrading **does not touch your data**: `dataDir` and `vaultDir` both live outside the plugin directory, so switching versions does not affect them.
After installing, restart the process for that profile.

**Uninstall**:

```bash
dsh plugin --profile <profile> remove dsh-chronicle
```

Uninstalling **will not** delete your data or outputs. To wipe them completely, delete these two directories manually:

```bash
rm -rf ~/.dsh/dsh-chronicle ~/dsh-chronicle-vault
```

> Before uninstalling, run `chronicle_ping` once to confirm where the data directory is — `dataDir` may have been changed.

---

## FAQ

**All the tools vanished, but the plugin still shows up in settings**
The most common cause is "installed but not enabled". `dsh plugin ... add` only installs the package into the profile,
it does not add it to `dsh.profile.bundles`. Go to "Settings → Plugins", turn it on, then restart the process.

**The panel is blank / 404**
Run `chronicle_ping` first and look at "panel API registered: N". Zero means the routes did not register;
restart once. If it is still zero, share the `chronicle_ping` output.

**The daily digest is empty**
The default mode `scoring: 'rule'` **produces no daily digest** (no model call, only mechanical scoring).
For a daily digest, change it to `llm`, or specify it when closing: `chronicle_close { "day": "2026-11-09", "scoring": "llm" }`.

**Why are there no records for today yet**
A close runs **after crossing midnight** and closes "the previous calendar day", not today — because only past 00:00
does "is this day over?" have a definite answer. Today's data is visible in `chronicle_ping`'s "today: N items".

**If the computer is off, will that day's daily digest be lost**
No. The first thing the next start does is a catch-up close, no matter how many hours it was off. One run catches up at most 30 days;
anything older is listed in `chronicle_ping`'s `catchUpDropped`.

**Events are being dropped (`dropped` is not 0)**
A single day exceeded `maxEventsPerDay` (default 5000). Raise it, or check the distribution from `chronicle_doctor` to confirm whether it is anomalous.

**I closed a day but one session did not make it in**
That session's body may have timed out and been skipped. `chronicle_doctor` reports it; you can also wait for the background backfill to fill it in,
after which — if the event file changed — the next tick re-closes automatically and lists the day in ping's `revisited`.

---

## Known boundaries

- **Two capabilities are acquired dynamically**: `system-prompt:write` and `sessions:read` obtain their services through
  `ctx.inject([...], injected => injected.get(...))` rather than directly writing `ctx.systemPrompt.x()`,
  so DSH's static scanner cannot see the trigger points (the official check reports C-11.5 "declared but not observed").
  The declarations are accurate and the code really does use them; this is a static boundary of the scanner, not over-declaration.

- **Event cap**: 5000 per day (configurable). Overflow is counted and reported in `chronicle_doctor`.
- **Close timing**: **after crossing midnight it closes "the previous calendar day"**, not the current day — closing is essentially asking "is this day over?",
  which only has a definite answer after 00:00. A powered-off computer loses no data: the first thing the next start does is a catch-up close.
  One run catches up at most 30 days; anything older is reported in `chronicle_ping`'s `catchUpDropped`.
- **Re-close**: after a day has been closed, if the background backfill adds old sessions from that day, the event file updates,
  the next tick re-closes automatically, and the day is listed in ping's `revisited`.
- **Rule export**: sectioned by `project` (general entries come first); the `project` parameter exports only one project's rules.
- **Hit counting**: `hits` comes from two places — search hits from `chronicle_search`, and **the number of times the injected line was sent into context**
  (deduplicated per tick window before being written to disk). Panel search still does not record hits (a read-only surface; GET carries no disk-write side effect).
- **Tool bodies are recorded only on failure**: successful tool results write no event line (measured: not one of 5,993 was ever referenced by an output);
  failures keep their body too (truncated to 400 chars), so `chronicle_doctor` reports directly "why it failed that day".
- **Cross-host versions**: supports both the 0.2.2 and 0.3 lines — `engines.dsh` / `peerDependencies["@deepseek-ai/dsh"]` is `>=0.2.2-0 <0.4.0-0`,
  `@deepseek-ai/dsh-client-ui-sidebar-right` is `^0.2.1-rc.1 || ^0.3.0-rc.2`, and the `react` peer is `^19.3.1`.
  Verified on DSH `0.3.0-rc.2` on 2026-12-15: bundle enabled with no error, six services ready, 10 panel routes registered, client slots active,
  and the `2026-12-14` LLM close completed on this version (see CHANGELOG 2.6.5). Note that the host's version check uses
  `includePrerelease:true`: the old `<0.3.0` accepted `0.3.0-rc.*` but would reject the final `0.3.0`, which is why the upper bound is
  `<0.4.0-0` (or `^0.3.0-rc.2` if you only follow the 0.3 line). If `plugin_doctor`'s X1 still reports FAIL, its built-in baseline is
  pinned at `0.2.1-alpha.1` and is stale, not a verdict on the real host.
  `@deepseek-ai/dsh-client-ui-slots` in `dsh.client.inject` is a logic module provided by the host runtime (not an npm package);
  `dsh-better-sidebar` / `dsh-rightbar-quicknav` declare it the same way — **do not delete it**.

## Planning and decisions

The full plan is in [`docs/PLAN.md`](docs/PLAN.md); the full audit from 2026-11-10 is in [`docs/AUDIT-2026-11-10.md`](docs/AUDIT-2026-11-10.md) (46 issues with item-by-item fixes).

## Releasing

### Routine releases: just push a tag

```bash
# 1) Bump the version: keep five places in sync — package.json, VERSION in index.js, VERSION in client.js, CHANGELOG, README
# 2) Commit
git commit -am "rel: vX.Y.Z"
git push

# 3) Tag and push — this step triggers the CI release
git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z
```

`publish.yml` will: run tests → probe whether npm already has this version (**skip if it does**, idempotent) → publish via OIDC → create a GitHub Release (with the tarball).

Authentication uses **OIDC Trusted Publishing**; no npm token is stored in the repository.

### Three environment pitfalls (measured on this machine)

**① The local default registry is the npmmirror mirror, which cannot publish**

```
registry = https://registry.npmmirror.com
```

But `publishConfig.registry` in `package.json` already hard-codes the official source, so `npm publish` **automatically goes to registry.npmjs.org**;
you do not need to add `--registry` manually, and the mirror cannot steer it.

**② The npm account and the GitHub account are not the same**

npm is `zhuoerbufan`, GitHub is `zuoyunlai`. When configuring the Trusted Publisher you fill in **GitHub repository information**,
which has nothing to do with the npm username.

**③ On this machine `github.com:443` does not work, but SSH (22) and api.github.com do**

```bash
# Always use SSH for fetch/push
git remote set-url origin git@github.com:zuoyunlai/dsh-chronicle.git
```

`git push` over https times out after 21 seconds.

### The first publish must be manual (a known npm limitation)

npm **does not support pre-configuring a Trusted Publisher for a package that does not exist yet** — the configuration entry lives at
`npmjs.com/package/<name>/settings`, and that page does not exist until the package does.
See [npm/documentation#1926](https://github.com/npm/documentation/issues/1926) (open) and
[npm/cli#8544](https://github.com/npm/cli/issues/8544) ("first publish is not in the MVP").

```bash
npm login --registry=https://registry.npmjs.org/   # browser flow
npm publish                                        # prompts for a 2FA code
```

After the first publish, go to https://www.npmjs.com/package/dsh-chronicle/settings → Trusted publishing and add:

| Field | Value |
|---|---|
| Provider | GitHub Actions |
| Organization or user | `zuoyunlai` |
| Repository | `dsh-chronicle` |
| Workflow filename | `publish.yml` |
| Environment | Leave blank |

After that, every subsequent version can rely on pushing a tag alone.

## License

MIT
