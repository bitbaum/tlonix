# The same wallpaper as one file, for a Plasma 6 desktop on any distribution:
#
#   kpackagetool6 --type Plasma/Wallpaper --install tlonix-sky-<version>.tar.gz
#
# The archive is the plugin folder itself (metadata.json and contents/ at its
# top), with the shader already compiled, and is the same byte for byte
# whenever it is built from the same source.
{
  runCommand,
  gnutar,
  gzip,
  sky,
}:

runCommand "tlonix-sky-${sky.version}-plasmoid"
  {
    nativeBuildInputs = [
      gnutar
      gzip
    ];
    passthru = {
      inherit (sky) version pluginId;
      archive = "tlonix-sky-${sky.version}.tar.gz";
    };
    meta = sky.meta // {
      description = "The Tlonix Sky wallpaper as an archive kpackagetool6 installs";
    };
  }
  ''
    mkdir -p $out
    tar --sort=name --owner=0 --group=0 --numeric-owner --mtime=@1 --mode=u+w,go-w \
      -C ${sky}/share/plasma/wallpapers/${sky.pluginId} -cf - metadata.json contents \
      | gzip -9 -n > $out/tlonix-sky-${sky.version}.tar.gz
  ''
