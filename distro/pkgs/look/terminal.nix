# The terminals' colours (terminal.json), as each terminal writes them. Two
# uses, one text: the system's settings in /etc have the night with the gold,
# and `tlonix-colours` fills in the desktop's own accent, by night or by day,
# wherever @accent@ stands.
{ lib }:

let
  palettes = removeAttrs (lib.importJSON ./terminal.json) [ "//" ];
  numbered = write: p: lib.concatStrings (lib.imap0 write p.colours);
  names = [
    "black"
    "red"
    "green"
    "yellow"
    "blue"
    "magenta"
    "cyan"
    "white"
  ];
  # The number the prompt, fzf and zellij call the accent by.
  accentSlot = 179;
in
rec {
  inherit palettes accentSlot;

  kitty = p: ''
    background ${p.ground}
    foreground ${p.ink}
    cursor @accent@
    cursor_text_color ${p.ground}
    url_color @accent@
    selection_background ${p.marked}
    selection_foreground ${p.ink}
    active_border_color @accent@
    inactive_border_color ${p.faint}
    tab_bar_background ${p.ground}
    active_tab_foreground ${p.ground}
    active_tab_background @accent@
    inactive_tab_foreground ${p.quiet}
    inactive_tab_background ${p.surface}
    ${numbered (i: c: "color${toString i} ${c}\n") p}color${toString accentSlot} @accent@
  '';

  ghostty = p: ''
    background = ${p.ground}
    foreground = ${p.ink}
    cursor-color = @accent@
    cursor-text = ${p.ground}
    selection-background = ${p.marked}
    selection-foreground = ${p.ink}
    ${numbered (i: c: "palette = ${toString i}=${c}\n") p}palette = ${toString accentSlot}=@accent@
  '';

  alacritty =
    p:
    let
      eight =
        from:
        lib.concatStrings (
          lib.imap0 (i: name: "${name} = \"${lib.elemAt p.colours (from + i)}\"\n") names
        );
    in
    ''
      [colors.primary]
      background = "${p.ground}"
      foreground = "${p.ink}"
      [colors.cursor]
      text = "${p.ground}"
      cursor = "@accent@"
      [colors.selection]
      text = "${p.ink}"
      background = "${p.marked}"
      [colors.normal]
      ${eight 0}[colors.bright]
      ${eight 8}'';
  # (A list, and Alacritty adds a list to the one before it, whose accent would
  # stay. So this is not in the default, which is read first.)
  alacrittyAccent = ''
    [[colors.indexed_colors]]
    index = ${toString accentSlot}
    color = "@accent@"
  '';

  wezterm =
    p:
    let
      eight = from: lib.concatMapStringsSep ", " (c: "'${c}'") (lib.sublist from 8 p.colours);
      tab = bg: fg: "{ bg_color = '${bg}', fg_color = '${fg}' }";
    in
    ''
      return {
        background = '${p.ground}',
        foreground = '${p.ink}',
        cursor_bg = '@accent@',
        cursor_border = '@accent@',
        cursor_fg = '${p.ground}',
        selection_bg = '${p.marked}',
        selection_fg = '${p.ink}',
        split = '${p.faint}',
        ansi = { ${eight 0} },
        brights = { ${eight 8} },
        indexed = { [${toString accentSlot}] = '@accent@' },
        tab_bar = {
          background = '${p.ground}',
          active_tab = ${tab "@accent@" p.ground},
          inactive_tab = ${tab p.surface p.quiet},
          inactive_tab_hover = ${tab p.surface p.ink},
          new_tab = ${tab p.surface p.quiet},
          new_tab_hover = ${tab p.surface p.ink},
        },
      }
    '';

  # (Konsole has no place for the accent: its prompt takes the yellow.)
  konsole =
    p:
    let
      entry = name: c: "[${name}]\nColor=${c}\n";
    in
    ''
      [General]
      Description=Tlonix
      Opacity=1
      ${entry "Background" p.ground}${entry "BackgroundIntense" p.surface}${entry "Foreground" p.ink}${entry "ForegroundIntense" p.ink}${
        lib.concatStrings (
          lib.genList (
            i:
            entry "Color${toString i}" (lib.elemAt p.colours i)
            + entry "Color${toString i}Intense" (lib.elemAt p.colours (i + 8))
          ) 8
        )
      }'';

  # zellij draws with colours of its own. The accent it takes from the
  # terminal, by number, so that a session follows it without a new start;
  # and it asks the terminal whether its ground is dark or light.
  zellij =
    name: p:
    let
      of = base: background: ''
        base ${base}
        background "${background}"
        emphasis_0 ${accent}
        emphasis_1 ${accent}
        emphasis_2 "${p.ink}"
        emphasis_3 "${lib.elemAt p.colours 1}"
      '';
      accent = toString accentSlot;
      ink = ''"${p.ink}"'';
      onAccent = lib.concatMapStrings (k: "${k} \"${p.ground}\"\n") [
        "base"
        "emphasis_0"
        "emphasis_1"
        "emphasis_2"
        "emphasis_3"
      ];
    in
    "${name} {\n"
    + lib.concatStrings (
      lib.mapAttrsToList (part: colours: "${part} {\n${colours}}\n") {
        text_unselected = of ink p.ground;
        text_selected = of ink p.surface;
        ribbon_selected = onAccent + "background ${accent}\n";
        ribbon_unselected = of ''"${p.quiet}"'' p.surface;
        table_title = of accent p.ground;
        table_cell_unselected = of ink p.ground;
        table_cell_selected = of ink p.surface;
        list_unselected = of ink p.ground;
        list_selected = of ink p.surface;
        frame_unselected = of ''"${p.faint}"'' p.ground;
        frame_selected = of accent p.ground;
        frame_highlight = of ink p.ground;
        exit_code_success = of ''"${p.quiet}"'' p.ground;
        exit_code_error = of ''"${lib.elemAt p.colours 1}"'' p.ground;
      }
    )
    + "}\n";

  # The files by name, as `tlonix-colours` writes them.
  files = p: {
    "kitty.conf" = kitty p;
    "ghostty.conf" = ghostty p;
    "alacritty.toml" = alacritty p + alacrittyAccent;
    "wezterm.lua" = wezterm p;
    "Tlonix.colorscheme" = konsole p;
  };
  # The night with its own gold: what a terminal has before anything is chosen.
  gold = lib.replaceStrings [ "@accent@" ] [ palettes.night.accent ];
  default = lib.mapAttrs (_: gold) (
    files palettes.night // { "alacritty.toml" = alacritty palettes.night; }
  );
}
