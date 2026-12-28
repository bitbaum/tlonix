# What coding agents get on a Tlonix computer: the part of the `tlonix`
# command that speaks with Virgil and with them (tlonix ask, explain, mcp,
# agents, settings, programs, keys, playing, code --undo), with the account a
# person may link (account, setup), and the text that tells the agents how this
# computer works.
#
#   nix build github:bitbaum/tlonix#agents
{
  lib,
  runCommand,
  desktop-file-utils,
  writeText,
  python3,
  git,
  age,
  bubblewrap,
  poppler-utils,
  qrencode,
  systemd,
}:

let
  # The one program of age that is needed, 5 MB; its others are 19 more.
  sealer = runCommand "age-alone" { } "install -D ${lib.getExe' age "age"} $out/bin/age";
  program =
    runCommand "tlonix-agents"
      {
        nativeBuildInputs = [ desktop-file-utils ];
        meta = {
          description = "Tlonix for coding agents: an MCP server, questions from the terminal, a folder as it was";
          homepage = "https://github.com/bitbaum/tlonix";
          license = lib.licenses.mit;
          platforms = lib.platforms.linux;
          mainProgram = "tlonix-agents";
        };
        passthru = { inherit about; };
      }
      ''
        mkdir -p $out/lib $out/bin
        cp -r ${
          lib.fileset.toSource {
            root = ./.;
            fileset = lib.fileset.fileFilter (f: f.hasExt "py") ./tlonix_agents;
          }
        }/tlonix_agents $out/lib/
        chmod -R u+w $out/lib
        ${python3}/bin/python3 -m compileall -q $out/lib
        # (-P -s -E and one path of ours: nothing in the folder it is started in is ever run.)
        cat > $out/bin/tlonix-agents <<EOF
        #!${python3}/bin/python3 -PsE
        import sys, os, runpy
        os.environ["PATH"] = os.environ.get("PATH", "/run/current-system/sw/bin") + ":${
          lib.makeBinPath [
            git
            bubblewrap # a helper in a box (box.py)
            poppler-utils # the text of a PDF (ask.py)
            qrencode # the picture a phone scans (account.py)
            systemd
          ]
        }"
        os.environ["TLONIX_AGE"] = "${sealer}/bin/age"
        sys.path.insert(0, "$out/lib")
        runpy.run_module("tlonix_agents", run_name="__main__", alter_sys=True)
        EOF
        sed -i 's/^        //' $out/bin/tlonix-agents
        chmod +x $out/bin/tlonix-agents
        # "Ask Virgil" where files are pressed with the right button. (KDE runs
        # such a file only when it may be executed.)
        menu=$out/share/kio/servicemenus/tlonix-ask.desktop
        install -Dm755 ${./ask.desktop} $menu
        ${python3}/bin/python3 ${(import ../desktop/shared/words.nix { inherit lib; }).tool}/words.py entries $menu
        desktop-file-validate --no-hints $menu || true
      '';

  # The text, for one system: `facts` is what it is built with, `options` its
  # tlonix.* options, `cli` its tlonix command, asked for what it can do.
  about =
    {
      facts,
      options,
      cli,
    }:
    let
      visible = lib.filter (o: (o.visible or true) == true && !(o.internal or false)) (
        lib.optionAttrSetToDocList options
      );
      # (An option whose name is anybody's to choose, tlonix.sky.location.latitude and the like, is told by its parent.)
      rows = map (o: {
        inherit (o) name type;
        description = o.description or "";
        default = (o.default or { text = "none"; }).text;
      }) (lib.filter (o: lib.hasPrefix "tlonix." o.name) visible);
    in
    runCommand "tlonix-about" { nativeBuildInputs = [ python3 ]; } ''
      mkdir -p $out
      cp ${./about.py} about.py
      cp ${./about.md} about.md
      python3 about.py ${lib.getExe cli} ${writeText "facts.json" (builtins.toJSON facts)} ${writeText "options.json" (builtins.toJSON rows)} $out
    '';
in
program
