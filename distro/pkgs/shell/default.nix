# What Tlonix adds to the shell in a terminal (shell.bash says what, and how
# to have none of it). The module reads it from /etc/bashrc
# (tlonix.shell.comfort). The code that fzf and zoxide write for the shell calls
# them by name, so both are in this package's bin, which goes last on PATH: a
# person's own fzf or zoxide is still the one that runs.
#
#   nix build github:bitbaum/tlonix#shell
{
  lib,
  runCommand,
  fzf,
  zoxide,
  starship,
}:

let
  # command → package, as lines for `case`; a closed package gets no "try it once".
  known = lib.importJSON ./commands.json;
  cases = lib.concatStrings (
    lib.mapAttrsToList (
      command: package:
      "    ${command}) package=${package} once=${
            if lib.elem package known.closed then "" else "yes"
          } ;;\n"
    ) known.commands
  );
in

runCommand "tlonix-shell"
  {
    meta = {
      description = "Tlonix in the terminal: history search, folders by a few letters, a prompt";
      homepage = "https://github.com/bitbaum/tlonix";
      license = lib.licenses.mit;
      platforms = lib.platforms.linux;
    };
  }
  ''
    mkdir -p $out/share/tlonix $out/bin
    ln -s ${lib.getExe fzf} ${lib.getExe zoxide} $out/bin/
    # The accent by its number, and the terminal's yellow where that number is nobody's.
    cp ${./starship.toml} $out/share/tlonix/starship-179.toml
    substitute ${./starship.toml} $out/share/tlonix/starship-yellow.toml --replace-fail 'accent = "179"' 'accent = "yellow"'
    substitute ${./shell.bash} $out/share/tlonix/shell.bash \
      --replace-fail @fzf@ ${lib.getExe fzf} \
      --replace-fail @zoxide@ ${lib.getExe zoxide} \
      --replace-fail @starship@ ${lib.getExe starship} \
      --replace-fail @out@ $out \
      --replace-fail '    @commands@' ${lib.escapeShellArg (lib.removeSuffix "\n" cases)}
  ''
