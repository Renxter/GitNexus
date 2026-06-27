# Agent Instructions

This repository contains GitNexus.

Before non-trivial work:

1. Read the relevant README or package docs for the area you are changing.
2. For package CLI/server changes, work from `gitnexus/` and run focused tests plus `npm run build`.
3. Do not add generated GitNexus context blocks to this file. Use `gitnexus analyze --write-agent-context` only when a user explicitly asks for inline agent context.

Keep `AGENTS.md` and `CLAUDE.md` identical.
