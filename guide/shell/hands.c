// virgil-hands: his mouse and keyboard, on his own desktop only. Reads a line
// for each move from its input and answers "ok" once the desktop has it.
//   move X Y | press B | release B | scroll DX DY | keydown SYM | keyup SYM | wait MS
// SYM is an X keysym as a number, so any letter of any language can be typed.
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <wayland-client.h>
#include "fake-input.h"

static struct org_kde_kwin_fake_input *hands;

static void found(void *data, struct wl_registry *r, uint32_t name, const char *what, uint32_t version) {
  if (!strcmp(what, "org_kde_kwin_fake_input") && version >= 6)
    hands = wl_registry_bind(r, name, &org_kde_kwin_fake_input_interface, 6);
}
static void gone(void *data, struct wl_registry *r, uint32_t name) {}
static const struct wl_registry_listener listener = {found, gone};

int main(void) {
  struct wl_display *desk = wl_display_connect(NULL);
  if (!desk) return fputs("no desktop\n", stderr), 1;
  wl_registry_add_listener(wl_display_get_registry(desk), &listener, NULL);
  wl_display_roundtrip(desk);
  if (!hands) return fputs("this desktop takes no hands\n", stderr), 2;
  org_kde_kwin_fake_input_authenticate(hands, "Virgil", "his own desktop");
  char line[120], what[16];
  double a, b;
  while (fgets(line, sizeof line, stdin)) {
    a = b = 0;
    if (sscanf(line, "%15s %lf %lf", what, &a, &b) < 1) continue;
    if (!strcmp(what, "move")) org_kde_kwin_fake_input_pointer_motion_absolute(hands, wl_fixed_from_double(a), wl_fixed_from_double(b));
    else if (!strcmp(what, "press")) org_kde_kwin_fake_input_button(hands, (uint32_t)a, 1);
    else if (!strcmp(what, "release")) org_kde_kwin_fake_input_button(hands, (uint32_t)a, 0);
    else if (!strcmp(what, "scroll")) {
      if (b) org_kde_kwin_fake_input_axis(hands, 0, wl_fixed_from_double(b));
      if (a) org_kde_kwin_fake_input_axis(hands, 1, wl_fixed_from_double(a));
    }
    else if (!strcmp(what, "keydown")) org_kde_kwin_fake_input_keyboard_keysym(hands, (uint32_t)a, 1);
    else if (!strcmp(what, "keyup")) org_kde_kwin_fake_input_keyboard_keysym(hands, (uint32_t)a, 0);
    else if (!strcmp(what, "wait")) usleep((useconds_t)(a * 1000));
    if (wl_display_roundtrip(desk) < 0) return 3;
    puts("ok");
    fflush(stdout);
  }
  return 0;
}
