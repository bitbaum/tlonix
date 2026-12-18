{
  description = "My machine, as Tlonix";

  inputs = {
    # NixOS itself: the release every package comes from.
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";

    # Tlonix: the look and the base, added on top.
    tlonix.url = "github:bitbaum/tlonix";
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

            # Everything below is optional. Remove a "#" to use a line.

            # Where the sky is. Without this it is the city your time zone is
            # named after. Used rounded to 0.1 degree.
            # tlonix.sky.location = { latitude = 38.7; longitude = -9.1; };

            # The sky asks api.open-meteo.com for the weather at that place
            # every 15 minutes. It is the only network call Tlonix adds; this
            # line switches it off.
            # tlonix.sky.weather.enable = false;

            # Keep your own desktop and take only the base.
            # tlonix.look.enable = false;

            # Run Ollama, for language models that work on this machine.
            # tlonix.ai.local.enable = true;
          }
        ];
      };
    };
}
