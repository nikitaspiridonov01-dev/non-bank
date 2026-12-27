#!/usr/bin/env python3
"""Writes src/lib/emoji-names.<code>.ts: what every emoji is called in a language other than English.

Made from two files of npm packages with the data of Unicode's CLDR (Unicode License v3):
  cldr-annotations-full (49.1.0)          annotations/<code>/annotations.json          the names and the words of most emoji
  cldr-annotations-derived-full (49.1.0)  annotationsDerived/<code>/annotations.json   those of flags, of jobs and of pairs

  python3 scripts/emoji-names-in.py <code> <annotations.json> <annotationsDerived.json> > src/lib/emoji-names.<code>.ts

The license is kept beside this script, in emoji-names.LICENSE.txt.

It has the emoji of src/lib/emoji-names.en.ts, in the same order and in lines of the same shape: write that one first
(scripts/emoji-names.py). Words are written the way what is typed is compared (lib/find.ts): in small letters, without
accents, and so "й" is "и" here.
"""
import json
import pathlib
import re
import sys
import unicodedata

LETTERS = {"đ": "d", "ł": "l", "ø": "o", "ı": "i", "ß": "ss", "æ": "ae", "œ": "oe"}   # as PLAIN in lib/find.ts
# Words that join others, and say nothing about any emoji.
SMALL = {
    "ru": "в во на с со и к ко о об от до за из по под над для без не но или у а при как это",
    "es": "de del la las el los un una unos unas con sin en y o a al por para que se su no lo es",
    "de": "der die das den dem des ein eine einen einer eines mit ohne und oder in im an am auf aus von vom zu zum zur fur bei ist nicht als",
    "fr": "de du des la le les l d un une avec sans en et ou a au aux sur sous dans par pour qui que se s n ne pas est",
}
FLAG = {"ru": "флаг", "es": "bandera", "de": "flagge", "fr": "drapeau"}


def plain(text: str) -> str:
    bare = "".join(letter for letter in unicodedata.normalize("NFD", text) if not unicodedata.category(letter).startswith("M"))
    return "".join(LETTERS.get(letter, letter) for letter in bare.lower())


def main() -> None:
    code = sys.argv[1]
    small, flag = set(SMALL[code].split()), FLAG[code]

    def words_of(text: str) -> list[str]:
        words = re.findall(r"[^\W_]+", plain(text))
        # A name may be nothing but such a word: "dés", the dice, is "des" without its accent.
        return [word for word in words if word not in small] or words

    about = {}
    for path, key in ((sys.argv[3], "annotationsDerived"), (sys.argv[2], "annotations")):
        for emoji, said in json.load(open(path, encoding="utf-8"))[key]["annotations"].items():
            about[emoji.replace("\ufe0f", "")] = said

    english = pathlib.Path(__file__).parent.parent / "src/lib/emoji-names.en.ts"
    lines = []
    for line in english.read_text(encoding="utf-8").split("`")[1].split("\n"):
        emoji = line.split("\t")[0]
        said = about[emoji.replace("\ufe0f", "")]
        name = words_of(said["tts"][0])
        # A country's flag is called by the country first.
        if len(name) > 1 and name[0] == flag:
            name = [*name[1:], flag]
        seen = set(name)
        extra = []
        for phrase in said.get("default", []):
            for word in words_of(phrase):
                if word not in seen and len(word) > 1:
                    seen.add(word)
                    extra.append(word)
        assert name, (emoji, said)
        lines.append(f"{emoji}\t{' '.join(name)}|{' '.join(extra)}")
    body = "\n".join(lines)
    assert "`" not in body and "\\" not in body and "${" not in body
    print("/*!")
    print(" * What every emoji is called. Made by scripts/emoji-names-in.py, not by hand: see there for what it is made of.")
    print(" * The names and the words are those of Unicode's CLDR: © Unicode, Inc., Unicode License v3, which is in")
    print(" * scripts/emoji-names.LICENSE.txt.")
    print(" */")
    print()
    print("/** An emoji a line: the emoji, a tab, its name, a bar, and other words it is known by. */")
    print(f"export const NAMES = `{body}`;")


main()
