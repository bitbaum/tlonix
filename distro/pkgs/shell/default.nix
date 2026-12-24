# What Tlonix adds to the shell in a terminal (shell.bash says what, and how
# to have none of it). The module reads it from /etc/bashrc
# (tlonix.shell.comfort); the programs are named by their store paths, so
# nothing has to be on PATH and nothing of the person's is replaced.
#
#   nix build github:bitbaum/tlonix#shell
{
  lib,
  runCommand,
  fzf,
  zoxide,
  starship,
}:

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
    mkdir -p $out/share/tlonix
    cp ${./starship.toml} $out/share/tlonix/starship.toml
    substitute ${./shell.bash} $out/share/tlonix/shell.bash \
      --replace-fail @fzf@ ${lib.getExe fzf} \
      --replace-fail @zoxide@ ${lib.getExe zoxide} \
      --replace-fail @starship@ ${lib.getExe starship} \
      --replace-fail @out@ $out
  ''
