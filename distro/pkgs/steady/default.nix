# tlonix-steady: notes about when the computer struggled, written so that they
# survive being switched off by the button. See the head of tlonix-steady.py.
{
  stdenvNoCC,
  makeWrapper,
  python3,
  systemd,
  lib,
}:

stdenvNoCC.mkDerivation {
  pname = "tlonix-steady";
  version = "1";
  dontUnpack = true;
  nativeBuildInputs = [ makeWrapper ];
  installPhase = ''
    runHook preInstall
    install -Dm644 ${./tlonix-steady.py} $out/libexec/tlonix-steady.py
    makeWrapper ${python3}/bin/python3 $out/bin/tlonix-steady \
      --add-flags "-I $out/libexec/tlonix-steady.py" \
      --prefix PATH : ${lib.makeBinPath [ systemd ]}
    runHook postInstall
  '';
  meta.mainProgram = "tlonix-steady";
}
