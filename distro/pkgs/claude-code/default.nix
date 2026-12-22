# Claude Code as Anthropic released it last, not as NixOS packaged it weeks
# ago: a new model is only offered by a new release. manifest.json is
# Anthropic's own release manifest (the checksum of every platform's binary);
# .github/workflows/claude-code.yml replaces it when Anthropic releases.
{ claude-code, lib }:

claude-code.override { manifest = lib.importJSON ./manifest.json; }
