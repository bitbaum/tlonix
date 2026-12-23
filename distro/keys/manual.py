#!/usr/bin/env python3
"""Fail if a manual page misses a Tlonix key, or prints it differently from the list.

  manual.py SCHEME PAGE...
"""
import json
import re
import sys
from pathlib import Path

actions = json.loads(Path(sys.argv[1]).read_text())["actions"]
wrong = []
for page in sys.argv[2:]:
    rows = dict(re.findall(r'<tr data-tlonix-key="(\w+)"><th scope="row">(.*?)</th>', Path(page).read_text()))
    for name, action in actions.items():
        printed = "+".join(re.findall(r"<kbd>(.*?)</kbd>", rows.get(name, ""))).replace("Enter", "Return")
        if printed != action["key"]:
            wrong.append(f"{page}: {name} is {action['key']}, the page says {printed or 'nothing'}")
print("\n".join(wrong) or f"ok  {len(actions)} keys on {len(sys.argv) - 2} pages")
sys.exit(bool(wrong))
