{
  description = "My machine, as Tlonix";

  inputs = {
    # NixOS itself: the release every package comes from.
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";

    # Tlonix: the look and the base, added on top. "stable" only moves after
    # Tlonix's checks (its desktop in a virtual machine among them) passed.
    tlonix.url = "github:bitbaum/tlonix/stable";
    # Build Tlonix from the same NixOS as the rest of the machine.
    tlonix.inputs.nixpkgs.follows = "nixpkgs";
  };

  outputs =
    { nixpkgs, tlonix, ... }:
    {
      # "tlonix" is the name used in: sudo nixos-rebuild switch --flake .#tlonix
      nixosConfigurations.tlonix = nixpkgs.lib.nixosSystem {
        # A 64-bit Intel or AMD computer. On a 64-bit ARM one: "aarch64-linux".
        system = "x86_64-linux";

        modules = [
          # Your machine as it is now: users, disks, keyboard, time zone.
          # NixOS wrote this file (and hardware-configuration.nix, which it
          # imports) into /etc/nixos when it was installed.
          ./configuration.nix

          # The three lines that make it Tlonix.
          tlonix.nixosModules.tlonix
          {
            tlonix.enable = true;

            # Apps you install with Virgil (Meta+Space), and the local model
            # if you turn it on, are written to this file after you approve.
            # It does not exist until then.
            tlonix.guide.systemSettings = ./tlonix.json;

            # Desktop settings you Keep with Virgil live here, in the flake,
            # so a rebuild of this machine (or of another from the same
            # files) puts them back. Keep and Undo write this file.
            tlonix.guide.keptSettings = ./home/settings.json;

            # Everything below is optional. Remove a "#" to use a line.

            # Where the sky is. Without this it is the city your time zone is
            # named after. Used rounded to 0.1 degree.
            # tlonix.sky.location = { latitude = 38.7; longitude = -9.1; };

            # The sky asks api.open-meteo.com for the weather at that place
            # every 15 minutes. This line switches it off.
            # tlonix.sky.weather.enable = false;

            # Every hour the machine updates NixOS and Tlonix and builds the
            # result in the background (on mains power, not on a metered
            # connection); it is used from the next start, or at once when
            # you say "Use it now" to Virgil. This line stops it, and updating
            # is then yours to do.
            # tlonix.updates.enable = false;

            # Keep your own desktop and take only the base.
            # tlonix.look.enable = false;

            # Run a language model on this machine, for Virgil's wishes in
            # your own words. Downloads the model once; nothing you say to
            # Virgil leaves the computer.
            # tlonix.ai.local.enable = true;

            # Containers, without root: docker, docker compose, podman.
            # tlonix.containers.enable = true;

            # An NVIDIA card: "tlonix doctor" says whether you need these two
            # lines, and which. The driver is not free software; the second
            # line is your yes to NVIDIA's licence.
            # tlonix.graphics.nvidia = "current";
            # nixpkgs.config.allowUnfreePackages = [ "nvidia-x11" "nvidia-settings" ];

            # Loki's part, asleep: nothing of it runs and nothing is sent
            # until you say yes ("connect this computer to my Loki", to
            # Virgil). Then you can send this computer work from anywhere.
            # Without this line it is not on the computer at all (200 MB).
            tlonix.loki.enable = true;

            # Virgil, the guide on Meta+Space. This line removes him.
            # tlonix.guide.enable = false;
          }
        ];
      };
    };
}
