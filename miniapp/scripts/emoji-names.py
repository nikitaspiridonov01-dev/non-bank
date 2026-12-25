#!/usr/bin/env python3
"""Writes src/lib/emoji-names.en.ts: what every emoji is called, to look one up by a word.

Made from two files of npm packages, both MIT:
  unicode-emoji-json (0.9.0)  data-by-emoji.json   the name of each emoji as Unicode has it, in the order of its chart
  emojilib (4.0.3)            emoji-en-US.json     more words each is known by

  python3 scripts/emoji-names.py <data-by-emoji.json> <emoji-en-US.json> > src/lib/emoji-names.en.ts

Their licenses are kept beside this script, in emoji-names.LICENSE.txt.

A line of the list is an emoji, a tab, its name, a bar and its other words. Left out: what came after Emoji 15.1 (few
phones draw it yet), a man and a woman of what there is a person of, skin tones (they were never in), and what is
longer than a picture of a category may be.
"""
import json
import re
import sys

NEWEST = 15.1
LONGEST = 16          # in the units a phone counts a text in, as MAX_PICTURE does
WORDS = 7             # besides the name
# Words that every flag has, and that say nothing about any of them.
FLAG_NOISE = {"banner", "flag", "nation", "country", "indicator", "letters", "regional", "symbol", "island", "islands", "saint", "st"}


def units(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


def words_of(text: str) -> list[str]:
    return [word for word in re.split(r"[^a-z0-9]+", text.lower()) if word]


def main() -> None:
    names = json.load(open(sys.argv[1], encoding="utf-8"))
    more = json.load(open(sys.argv[2], encoding="utf-8"))
    lines = []
    for emoji, about in names.items():
        name = " ".join(words_of(about["name"]))
        if float(about["emoji_version"]) > NEWEST or units(emoji) > LONGEST:
            continue
        if "\u200d" in emoji and re.match(r"(man|woman|men|women) ", name) and about["group"] == "People & Body":
            continue
        flag = about["group"] == "Flags" and name.startswith("flag ")
        if flag:
            name = name[5:] + " flag"
        seen = set(name.split())
        extra = []
        for phrase in more.get(emoji, [])[1:]:
            for word in words_of(phrase):
                if word in seen or len(word) < 2 or (flag and word in FLAG_NOISE):
                    continue
                seen.add(word)
                extra.append(word)
        lines.append(f"{emoji}\t{name}|{' '.join(extra[:WORDS])}")
    body = "\n".join(lines)
    assert "`" not in body and "\\" not in body and "${" not in body
    print("/*!")
    print(" * What every emoji is called. Made by scripts/emoji-names.py, not by hand: see there for what it is made of.")
    print(" * The names are those of the Unicode emoji charts (© Unicode, Inc.), taken from unicode-emoji-json, and the other")
    print(" * words are those of emojilib: both MIT, © Mu-An Chiou. The licenses are in scripts/emoji-names.LICENSE.txt.")
    print(" */")
    print()
    print("/** An emoji a line: the emoji, a tab, its name, a bar, and other words it is known by. */")
    print(f"export const NAMES = `{body}`;")


main()
