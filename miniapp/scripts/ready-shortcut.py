#!/usr/bin/env python3
"""Can this shared shortcut be given to everybody who pays with an iPhone?

  python3 scripts/ready-shortcut.py https://www.icloud.com/shortcuts/<number> [https://staging.non-bank.app/pay]

To be run before its link goes into src/pay/ready.ts. How the shortcut is made, and why each thing is looked at:
docs/telegram-bots.md, «Готовая команда для Apple Pay». A link keeps the shortcut as it was when the link was copied:
once something in it is put right, it takes a new link.

Whoever has somebody's token can write expenses into their list. So none is ever printed, only that there is one.
"""
import json
import plistlib
import re
import sys
import urllib.request

NAME = "Non Bank"   # of the shortcut, and of what it remembers
PAID = "WFWalletTransactionTrigger"
STEPS = ["getstoredcontent", "downloadurl", "gettext", "conditional", "setstoredcontent", "openurl", "conditional", "conditional"]
CONTAINS = 99
VARIABLE = "\ufffc"   # stands in a text where a variable is
UUID = re.compile(r"[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}")


def fetch(url):
    with urllib.request.urlopen(url, timeout=30) as answer:
        return answer.read()


def said(text):
    """What is written there; a variable is one sign of it."""
    return text if isinstance(text, str) else (text or {}).get("Value", {}).get("string", "")


def variable(text):
    """The variable that is all there is, or nothing."""
    if "Variable" in (text or {}):
        text = text["Variable"]
    value = (text or {}).get("Value", {})
    if "attachmentsByRange" in value:
        return value["attachmentsByRange"].get("{0, 1}", {}) if value["string"] == VARIABLE else {}
    return value


def rows(table):
    return (table or {}).get("Value", {}).get("WFDictionaryFieldValueItems", [])


def strings(value):
    if isinstance(value, dict):
        for key, each in value.items():
            yield str(key)
            yield from strings(each)
    elif isinstance(value, list):
        for each in value:
            yield from strings(each)
    else:
        yield value.decode("latin-1") if isinstance(value, bytes) else str(value)


def wrong(shortcut, address):
    """What of it isn't as it has to be."""
    found = []
    actions = [(each["WFWorkflowActionIdentifier"].rsplit(".", 1)[-1], each.get("WFWorkflowActionParameters", {})) for each in shortcut["WFWorkflowActions"]]
    if [kind for kind, _ in actions] != STEPS:
        found.append(f"its actions are {', '.join(kind for kind, _ in actions)}, and not {', '.join(STEPS)}")
    first = {}
    for kind, given in actions:
        first.setdefault(kind, given)
    taken, asked, text, asks, kept, opened = (first.get(kind, {}) for kind in STEPS[:6])

    def comes_from(place, action, what):
        if not action.get("UUID") or variable(place).get("OutputUUID") != action["UUID"]:
            found.append(what)

    for what, given in (("takes out", taken), ("keeps", kept)):
        if given.get("WFStoredContentKey") != NAME:
            found.append(f"what it {what} is called {given.get('WFStoredContentKey')!r}, and not {NAME!r}")
        # The switch «Глобальное значение» is in the file only when it is on, under a name that hasn't been seen yet.
        more = [key for key, value in given.items() if value and key not in ("WFStoredContentKey", "WFInput", "UUID", "CustomOutputName")]
        if more:
            found.append(f"what it {what} may be shared between all shortcuts: {', '.join(more)}")

    if asked.get("WFURL") != address:
        found.append(f"it doesn't write to {address}")
    if asked.get("WFHTTPMethod") != "POST" or asked.get("WFHTTPBodyType", "JSON") != "JSON":
        found.append("it doesn't send JSON by POST")
    if rows(asked.get("WFHTTPHeaders")):
        empty = sum(not said(row.get("WFKey")).strip() for row in rows(asked["WFHTTPHeaders"]))
        found.append(f"«Заголовки» has rows: {len(rows(asked['WFHTTPHeaders']))}, of them empty: {empty}. With an empty one the answer is «400 Bad Request»")
    fields = {said(row.get("WFKey")): row for row in rows(asked.get("WFJSONValues"))}
    if sorted(fields) != ["me", "shop", "sum"] or any(row.get("WFItemType") != 0 for row in fields.values()):
        found.append(f"the texts it sends are {', '.join(fields) or 'none'}, and not me, shop, sum")
    if "me" in fields:
        comes_from(fields["me"].get("WFValue"), taken, "`me` isn't what it has taken out")
    for name, part in (("shop", "Merchant"), ("sum", "Amount")):
        of = variable(fields.get(name, {}).get("WFValue"))
        if name in fields and (of.get("TriggerIdentifier"), [each.get("PropertyName") for each in of.get("Aggrandizements", [])]) != (PAID, [part]):
            found.append(f"`{name}` isn't the {part} of the payment")

    comes_from(text.get("WFTextActionText"), asked, "the text isn't what the server has answered")
    comes_from(asks.get("WFInput"), text, "it doesn't look into the text")
    if (asks.get("WFCondition"), asks.get("WFConditionalActionString")) != (CONTAINS, "://"):
        found.append("it doesn't ask whether the text contains ://")
    comes_from(kept.get("WFInput"), text, "what it keeps isn't the text")
    comes_from(opened.get("WFInput"), text, "what it opens isn't the text")

    triggers = [(each.get("WFTriggerIdentifier"), each.get("WFTriggerSerializedParameters")) for each in shortcut.get("WFWorkflowTriggers", [])]
    if triggers != [(PAID, {})]:
        found.append(f"what runs it isn't any card at a terminal: {triggers}")
    if shortcut.get("WFWorkflowImportQuestions"):
        found.append("it asks something as it is added")
    secrets = [run for each in strings(shortcut) for run in re.findall(r"[0-9A-Za-z_-]{22,}", UUID.sub("", each)) if not run.startswith("WF")]
    if secrets:
        found.append(f"SOMEBODY'S TOKEN may be in it: {len(secrets)} times")
    return found


def main(link, address="https://staging.non-bank.app/pay"):
    number = re.fullmatch(r"https://www\.icloud\.com/shortcuts/([0-9a-f]{32})/?", link)
    if not number:
        sys.exit("This isn't a link to a shortcut: https://www.icloud.com/shortcuts/ and 32 letters")
    record = json.loads(fetch(f"https://www.icloud.com/shortcuts/api/records/{number[1]}"))
    fields = record["fields"]
    shortcut = plistlib.loads(fetch(fields["shortcut"]["value"]["downloadURL"].replace("${f}", "shortcut.plist")))
    found = wrong(shortcut, address)
    if fields["name"]["value"] != NAME:
        found.insert(0, f"it is called {fields['name']['value']!r}, and not {NAME!r}")
    if record.get("deleted") or fields["signingStatus"]["value"] != "APPROVED":
        found.insert(0, "it can't be added: it is no longer shared, or Apple hasn't signed it")
    locked = sorted({each for each in strings(shortcut) if re.search("lock", each, re.I)})
    print("Of running while the iPhone is locked it says:", ", ".join(locked) or "nothing")
    for each in found:
        print("-", each)
    if found:
        sys.exit(f"Not to be given to anybody yet: {len(found)} to put right, and then a new link")
    print(f'All is as it has to be. In src/pay/ready.ts: READY = "{link}"')


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    main(*sys.argv[1:])
