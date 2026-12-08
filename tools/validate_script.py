#!/usr/bin/env python3
"""Checks the compiled story (the NV_DATA object) for things that can only be found by playing.

build_script.py runs this after compiling and prints the summary; `python3 tools/build_script.py --check` compiles in memory,
prints the full report and writes nothing (exit status 1 when there are errors, so it can run in CI).

ERRORS are things that break or soft-lock the game: an operation with an unknown mode, a choice nobody can pick, an effect on a stat that does
not exist, a side quest id that was never defined, a chapter without an operation, a missing ending.
WARNINGS are things worth a look: a condition that can only ever match one of the last few facts, an unknown speaker (it gets a colour made up
from the name, no portrait data), a very long line, a repeated line, two options with the same label.

The numbers of what is "known" (modes, stat keys, system kinds) mirror index.html: NV.Level.start, NV.Cond and the Story interpreter.
"""
import json
import os
import re
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HTML = os.path.join(ROOT, "index.html")

MODES = {"infiltrate", "hack", "explore", "retrieve", "defend", "arena", "boss"}
STATS = {"raven", "voss", "hope", "corp", "ai"}
SYS_KINDS = {"objective", "boss", "mission", "unlock", "area", "journal", "interlude", "consequence", "relation", "tag", "side", "quote",
             "mystery", "evidence", "sidedone", "star", "memory"}
LONG_LINE = 380


def known_speakers():
    """The names in NV.SPEAKERS (index.html); anyone else gets a colour made from the name."""
    try:
        html = open(HTML, encoding="utf-8").read()
        a = html.index("NV.SPEAKERS = {")
        b = html.index("NV.speakerInfo", a)
        return set(re.findall(r"'([^']+)':\s*\{\s*c:", html[a:b]))
    except (OSError, ValueError):
        return set()


def validate(data, verbose=False):
    errors, warns = [], []
    err = lambda ch, msg: errors.append("[%s] %s" % (ch, msg))
    warn = lambda ch, msg: warns.append("[%s] %s" % (ch, msg))
    chapters = data["chapters"]
    ids = [c["id"] for c in chapters]
    for i, n in Counter(ids).items():
        if n > 1:
            err(i, "chapter id appears %d times" % n)
    for L in "ABCDEF":
        if "70" + L not in ids:
            err("70" + L, "ending chapter is missing")
        if L not in data.get("endings", {}):
            err("70" + L, "no ending blurb (the Journal and the ending card read it)")

    sq_defined, sq_used = set(), []
    speakers = Counter()
    stats = Counter()

    def walk(ns, ch, depth=0):
        prev = None
        for n in ns:
            t = n["t"]
            if t == "l":
                speakers[n["s"]] += 1
                if not n.get("v", "").strip():
                    err(ch, "an empty line by %s" % n["s"])
                elif len(n["v"]) > LONG_LINE:
                    warn(ch, "a %d character line by %s (the subtitle line gets long): %s..." % (len(n["v"]), n["s"], n["v"][:50]))
                if prev is not None and prev["t"] == "l" and prev["s"] == n["s"] and prev["v"] == n["v"]:
                    warn(ch, "%s says the same line twice in a row: %s..." % (n["s"], n["v"][:50]))
            elif t == "n":
                stats["narration"] += 1
                if not n.get("v", "").strip():
                    err(ch, "an empty narration node")
            elif t == "sys":
                k = n["k"]
                if k not in SYS_KINDS:
                    err(ch, "unknown system node kind %r (the Story interpreter ignores it)" % k)
                for m in re.finditer(r"SQ(\d+)", n.get("v", "")):
                    (sq_defined.add if k == "side" else lambda x: None)("SQ" + m.group(1))
                    sq_used.append((ch, "SQ" + m.group(1), k))
                for key, val in (n.get("fx") or {}).items():
                    if key not in STATS:
                        err(ch, "an effect on %r, which is not a stat (%s)" % (key, ", ".join(sorted(STATS))))
                    if not isinstance(val, (int, float)):
                        err(ch, "effect %s has a non-number value %r" % (key, val))
            elif t == "play":
                if n.get("m") not in MODES:
                    err(ch, "operation with unknown mode %r (NV.Level.start knows: %s)" % (n.get("m"), ", ".join(sorted(MODES))))
                if not n.get("d", "").strip():
                    err(ch, "an operation without a description (it is the objective text)")
                if n.get("m") == "boss" and not n.get("boss"):
                    err(ch, "a boss operation without a boss name")
                stats["ops"] += 1
            elif t == "choice":
                opts = n["o"]
                stats["choices"] += 1
                if not opts:
                    err(ch, "a choice with no options")
                labels = Counter()
                for o in opts:
                    if not (o.get("label") or "").strip() and not (o.get("text") or "").strip():
                        err(ch, "a choice option with neither a label nor a text")
                    if not o.get("b") and not o.get("post"):
                        stats["options without lines"] += 1   # a pure decision: it only records stats and the fact (by design)
                    if not o.get("ok"):
                        stats["options without stems"] += 1
                    for key, val in (o.get("fx") or {}).items():
                        if key not in STATS:
                            err(ch, "option %r has an effect on %r, which is not a stat" % ((o.get("label") or "")[:30], key))
                    labels[(o.get("label") or o.get("text") or "").strip().lower()] += 1
                    walk(o["b"], ch, depth + 1)
                    walk(o.get("post", []), ch, depth + 1)
                for lab, c in labels.items():
                    if c > 1 and lab:
                        warn(ch, "two options share the label %r" % lab[:40])
            elif t == "cond":
                stats["conds"] += 1
                if not n["b"]:
                    err(ch, "a conditional block with no branches")
                for b in n["b"]:
                    walk(b["n"], ch, depth + 1)
                    c = b.get("c")
                    if c and len(b.get("ck") or []) <= 1 and not re.search(r"high|low|strong|weak|trust|hope|integrity|leverage|sympathy|SQ ?\d+", c, re.I):
                        warn(ch, "weak condition %r: one stem only matches a fact from the last 6 (NV.Cond.test)" % c[:60]) if verbose else None
                        stats["weak conditions"] += 1
                if not n.get("each") and not n.get("br") and all(b.get("c") for b in n["b"]):
                    stats["conds without an else"] += 1   # an optional insert: nothing plays when no branch matches (by design)
            elif t not in ("scene", "final"):
                err(ch, "unknown node type %r" % t)
            prev = n

    for c in chapters:
        walk(c["n"], c["id"])
        if not c["n"]:
            err(c["id"], "chapter has no nodes")
        plays = []

        def count(ns):
            for n in ns:
                if n["t"] == "play":
                    plays.append(n)
                elif n["t"] == "choice":
                    for o in n["o"]:
                        count(o["b"]); count(o.get("post", []))
                elif n["t"] == "cond":
                    for b in n["b"]:
                        count(b["n"])
        count(c["n"])
        is_end = bool(re.match(r"^70[A-F]$", c["id"]))
        if not plays and not is_end and c["id"] != "1":
            err(c["id"], "chapter has no operation (the story would run past it without playing anything)")
        if c.get("ops") != len(plays) and c["id"] != "1":   # chapter 1 is built by hand (chapter_one)
            warn(c["id"], "ops says %s but %d operation nodes are in the chapter" % (c.get("ops"), len(plays)))

    nsq = max((int(s[2:]) for s in sq_defined), default=0)
    for s in range(1, nsq + 1):
        if "SQ%02d" % s not in sq_defined:
            warn("side", "SQ%02d is never announced by a side-quest node (ids run 1-%d)" % (s, nsq))
    for ch, s, k in sq_used:
        if k != "side" and s not in sq_defined:
            err(ch, "%s is referenced (%s) but no side-quest node defines it" % (s, k))

    known = known_speakers()
    if known:
        base = lambda s: re.sub(r"\s*\([^)]*\)\s*", " ", s).strip()
        unknown = [(s, n) for s, n in speakers.most_common() if s not in known and base(s) not in known and base(s).split(" ")[0] not in known]
        stats["speakers with a made-up colour"] = len(unknown)   # by design: NV.speakerInfo hashes the name
        if verbose and unknown:
            warn("speakers", "%d speakers without a NV.SPEAKERS entry: %s" % (len(unknown), ", ".join("%s x%d" % u for u in unknown[:25])))
    return errors, warns, stats, speakers


def report(data, verbose=False, out=print):
    errors, warns, stats, speakers = validate(data, verbose)
    out("validator: %d chapters, %d operations, %d choices, %d conditional blocks, %d speakers" % (
        len(data["chapters"]), stats["ops"], stats["choices"], stats["conds"], len(speakers)))
    notes = ["%d %s" % (v, k) for k, v in sorted(stats.items()) if k in ("conds without an else", "weak conditions", "options without stems", "options without lines", "speakers with a made-up colour") and v]
    if notes:
        out("validator notes (by design, listed with --verbose): " + "; ".join(notes))
    for w in warns[: (len(warns) if verbose else 12)]:
        out("  warning " + w)
    if len(warns) > 12 and not verbose:
        out("  ... %d more warnings (--verbose lists them)" % (len(warns) - 12))
    for e in errors:
        out("  ERROR " + e)
    out("validator: %d errors, %d warnings" % (len(errors), len(warns)))
    return errors


if __name__ == "__main__":
    html = open(HTML, encoding="utf-8").read()
    a = html.index("/*NV_DATA_BEGIN*/window.NV_DATA=") + len("/*NV_DATA_BEGIN*/window.NV_DATA=")
    data = json.JSONDecoder().raw_decode(html[a:].lstrip())[0]
    sys.exit(1 if report(data, "--verbose" in sys.argv) else 0)
