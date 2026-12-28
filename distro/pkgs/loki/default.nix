# The Loki agent: what puts a computer on a person's Loki account. It is
# Loki's own agent without a window, built by Loki's own script
# (scripts/build-agent-runner.mjs) from its public repository. Loki's install
# command downloads the same program from the server; here the commit is
# pinned, with a checksum for everything fetched. update.mjs moves the pin.
#
#   nix build .#loki-agent
{
  lib,
  stdenv,
  fetchFromGitHub,
  fetchurl,
  makeWrapper,
  nodejs,
  python3,
}:

let
  source = lib.importJSON ./source.json;
  package =
    name:
    let
      p = source.packages.${name};
    in
    fetchurl {
      url = "https://registry.npmjs.org/${name}/-/${baseNameOf name}-${p.version}.tgz";
      inherit (p) hash;
    };
  unpack = name: ''
    mkdir -p node_modules/${name}
    tar xzf ${package name} -C node_modules/${name} --strip-components=1
  '';
in
stdenv.mkDerivation {
  pname = "loki-agent";
  inherit (source) version;

  src = fetchFromGitHub {
    owner = "bitbaum";
    repo = "loki";
    inherit (source) rev hash sparseCheckout;
  };

  nativeBuildInputs = [
    makeWrapper
    nodejs
    python3 # (node-gyp)
  ];

  buildPhase = ''
    runHook preBuild
    export HOME=$TMPDIR
    ${lib.concatMapStrings unpack [
      "@bitbaum/ai-kit"
      "date-fns"
      "zod"
      "node-pty"
      "node-addon-api"
      "esbuild"
      "@esbuild/linux-${stdenv.hostPlatform.node.arch}"
    ]}
    node scripts/build-agent-runner.mjs runner.mjs

    # Terminals: the one part that is compiled.
    (cd node_modules/node-pty && node ${nodejs}/lib/node_modules/npm/node_modules/node-gyp/bin/node-gyp.js \
      rebuild --nodedir=${nodejs})
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    lib=$out/lib/loki-agent
    pty=$lib/node_modules/node-pty
    install -Dm644 runner.mjs $lib/runner.mjs
    install -Dm755 node_modules/node-pty/build/Release/pty.node $pty/build/Release/pty.node
    cp -r node_modules/node-pty/{lib,package.json,LICENSE} $pty/
    makeWrapper ${lib.getExe nodejs} $out/bin/loki-agent --add-flags $lib/runner.mjs
    runHook postInstall
  '';

  # It opens a terminal, and without a sign-in it says so and stops.
  doInstallCheck = true;
  installCheckPhase = ''
    runHook preInstallCheck
    cat > $out/lib/loki-agent/check.mjs <<'JS'
    import { spawn } from "node-pty";
    let said = "";
    const pty = spawn("${stdenv.shell}", ["-c", "test -t 1 && echo a terminal"], {});
    pty.onData((d) => (said += d));
    pty.onExit(() => process.exit(said.includes("a terminal") ? 0 : 1));
    JS
    node $out/lib/loki-agent/check.mjs
    rm $out/lib/loki-agent/check.mjs
    ! HOME=$TMPDIR/nobody $out/bin/loki-agent > said 2>&1
    grep -q "no runner token" said
    runHook postInstallCheck
  '';

  meta = {
    description = "Loki's agent without a window: this computer on a person's Loki account";
    homepage = "https://github.com/bitbaum/loki";
    license = lib.licenses.mit; # (packages/agent/package.json)
    platforms = [
      "x86_64-linux"
      "aarch64-linux"
    ];
    mainProgram = "loki-agent";
  };
}
