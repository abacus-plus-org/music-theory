#!/usr/bin/env python3
"""Joins the MIDI module and the add-on into one file, addon/midi-answers.js."""
import os
import re

here = os.path.dirname(os.path.abspath(__file__))
parts = ["../input/parse.js", "../input/bridge.js", "../input/midi.js", "src/answer.js", "src/main.js"]
out = "// Built by addon/build.py. Edit the files in input/ and addon/src/ instead.\n(() => {\n\"use strict\";\n"
for p in parts:
    s = open(os.path.join(here, p), encoding="utf-8").read()
    s = re.sub(r"^import .*?;\n", "", s, flags=re.M)
    s = re.sub(r"^export ", "", s, flags=re.M)
    out += "\n/* %s */\n%s" % (p.replace("../", ""), s)
out += "})();\n"
with open(os.path.join(here, "midi-answers.js"), "w", encoding="utf-8", newline="\n") as f:
    f.write(out)
