# Tlonix keys: one definition, written as Plasma shortcuts that work whether
# or not Virgil is running. The cheat sheet and the manuals read the same file.
{
  lib,
  stdenvNoCC,
  python3,
  makeWrapper,
  schemeJson,
  resolvedJson,
  skyExec,
  tilesExec,
  dropDownExec,
}:

let
  words = (import ../desktop/shared/words.nix { inherit lib; }).tool;
  python = python3.withPackages (ps: [ ps.pyqt6 ]);
in
stdenvNoCC.mkDerivation {
  pname = "tlonix-keys";
  version = "0.1.0";
  dontUnpack = true;
  nativeBuildInputs = [
    makeWrapper
    python3
  ];

  buildPhase = ''
    runHook preBuild
    python3 ${../../keys/render.py} ${schemeJson} ${resolvedJson} generated
    python3 ${../../keys/check.py} ${schemeJson} ${resolvedJson}
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    mkdir -p $out/share/tlonix $out/share/kglobalaccel $out/bin $out/share/applications
    install -Dm644 ${./windows.json} $out/share/kwin/scripts/tlonix-windows/metadata.json
    mkdir -p $out/share/kwin/scripts/tlonix-windows/contents/code
    cp generated/keys.json generated/KEYS.md generated/keys-rows.html $out/share/tlonix/
    # The same in the other languages, for the sheet.
    python3 ${words}/words.py keys generated/keys.json $out/share/tlonix/keys-words.json
    install -Dm755 ${./tlonix-keys.py} $out/libexec/tlonix-keys.py
    makeWrapper ${python}/bin/python3 $out/bin/tlonix-keys \
      --add-flags "$out/libexec/tlonix-keys.py" \
      --set TLONIX_KEYS_JSON "$out/share/tlonix/keys.json" \
      --prefix PATH : ${lib.makeBinPath [ python ]}

    python3 - "$out" ${resolvedJson} ${schemeJson} "${skyExec}" "${tilesExec}" "${dropDownExec}" ${./windows.js} <<'PY'
    import json, os, sys
    out, resolved_path, scheme_path, sky_exec, tiles_exec, drop_down_exec, windows_js = sys.argv[1:9]
    scheme = json.load(open(scheme_path))
    resolved = json.load(open(resolved_path))
    execs = {
      "virgil": f"{out}/bin/tlonix-keys run virgil",
      "sheet": f"{out}/bin/tlonix-keys show",
      "terminal": f"{out}/bin/tlonix-keys run terminal",
      "browser": f"{out}/bin/tlonix-keys run browser",
      "files": f"{out}/bin/tlonix-keys run files",
      "music": f"{out}/bin/tlonix-keys run music",
      "settings": f"{out}/bin/tlonix-keys run settings",
      "tiles": tiles_exec,
      "dropDown": drop_down_exec,
      "world": sky_exec,
      "colour": "tlonix colour",
    }
    for name, meta in scheme["actions"].items():
      key = resolved.get(name, meta["key"])
      if not key or "desktop" not in meta: # a KWin script holds the others
        continue
      body = f"""[Desktop Entry]
    Type=Application
    Name={meta["name"]}
    Comment={meta["comment"]}
    Exec={execs[name]}
    Icon={meta["icon"]}
    StartupNotify=false
    X-KDE-Shortcuts={key}
    """
      path = os.path.join(out, "share/kglobalaccel", meta["desktop"] + ".desktop")
      open(path, "w").write(body)
      os.chmod(path, 0o755)
    # The keys that act on windows: a script in KWin.
    windows = {n: {"key": resolved.get(n, m["key"]), "kwin": m["kwin"], "name": m["name"]} for n, m in scheme["actions"].items() if "kwin" in m and n != "virgilSpeak"}
    js = open(windows_js).read().replace("@@KEYS@@", json.dumps(windows, ensure_ascii=False))
    open(os.path.join(out, "share/kwin/scripts/tlonix-windows/contents/code/main.js"), "w").write(js)
    PY

    # The sheet is also a menu entry.
    python3 ${../desktop/icons/make-icons.py} icons
    install -Dm644 icons/tlonix-keys.svg $out/share/icons/hicolor/scalable/apps/tlonix-keys.svg
    cat > $out/share/applications/tlonix-keys.desktop <<EOF
    [Desktop Entry]
    Type=Application
    Name=Keys
    Comment=Every key on this computer
    Exec=$out/bin/tlonix-keys show
    Icon=tlonix-keys
    Categories=Settings;
    EOF
    python3 ${words}/words.py entries $out/share/applications/*.desktop $out/share/kglobalaccel/*.desktop

    runHook postInstall
  '';

  meta = {
    description = "Tlonix keys: Plasma shortcuts, the Meta+K sheet, and the table the manuals print";
    mainProgram = "tlonix-keys";
    platforms = lib.platforms.linux;
  };
}
