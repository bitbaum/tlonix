# Tlonix's words, for what Nix writes.
{ lib }:
let
  words = lib.importJSON ./words.json;
in
{
  # words.py with what it reads, and nothing else of this folder: what is
  # built with it is not built anew when a button changes.
  tool = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.unions [
      ./words.js
      ./words.json
      ./words.py
    ];
  };

  # The other languages of a menu entry, for makeDesktopItem's extraConfig:
  #   extraConfig = entries { Comment = "Say what you feel and hear it"; };
  # (words.py does the same for an entry that is written as a file.)
  entries = lib.concatMapAttrs (
    field: english:
    lib.mapAttrs' (
      language: said: lib.nameValuePair "${field}[${lib.replaceStrings [ "-" ] [ "_" ] language}]" said
    ) words.${english}
  );
}
