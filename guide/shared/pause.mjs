// chatkit's rule for "somebody has finished speaking", for the service. In the
// package this file is bundled (nix/package.nix), so that chatkit's window
// parts and its PDF reader do not have to be installed for three functions.
export { finishedSpeaking, hearLevel, levelOf, PAUSE_START } from "@bitbaum/chatkit";
