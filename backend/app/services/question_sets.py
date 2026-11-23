"""Question sets: shared stimuli (reading passage, DI table or chart, caselet, puzzle, input-output machine).

- `normalize_chart` turns the bank's several chart_data layouts into one shape the client draws.
- `validate_bank` checks a bank (stimuli + questions) for the problems that break a set on screen: missing
  tables or chart data, broken set links or positions, invalid options, answers outside the options.
- `stimulus_out` is the JSON the attempt, review and report APIs send for a set.
"""

import re
from collections import defaultdict

CHART_KINDS = ("bar", "grouped_bar", "stacked_bar", "line", "pie")
_TABLE_ROW = re.compile(r"^\s*\|.*\|\s*$", re.M)
_TABLE_SEP = re.compile(r"^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$")


def _num(v) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise ValueError(f"not a number: {v!r}")
    return float(v)


def _total(d: dict):
    """A pie's total: `total`, `total_amount` or any `total_*` key (e.g. total_rs_crore, total_hours)."""
    for k, v in d.items():
        if (k == "total" or k.startswith("total")) and isinstance(v, (int, float)) and not isinstance(v, bool):
            return v
    return None


def _unit_from_total_key(d: dict) -> str | None:
    for k in d:
        if k.startswith("total_") and k not in ("total_amount",):
            return k[len("total_"):].replace("_", " ")
    return None


def _pie(title, labels, values, total=None, total_unit=None) -> dict:
    labels, values = [str(x) for x in labels], [_num(v) for v in values]
    if not labels or len(labels) != len(values):
        raise ValueError("pie labels and values must be non-empty and the same length")
    return {"title": title, "labels": labels, "values": values, "total": total, "total_unit": total_unit}


def _pie_from_entry(entry: dict, fallback_labels=None, title=None) -> dict:
    """One pie from any of: series[{name,value}], slices[{label,value}], labels+values, values with outer labels,
    or a {total, percent[]} block."""
    title = entry.get("title") or entry.get("name") or title
    total, unit = _total(entry), _unit_from_total_key(entry)
    if isinstance(entry.get("series"), list) and entry["series"] and isinstance(entry["series"][0], dict) \
            and "value" in entry["series"][0]:
        return _pie(title, [s["name"] for s in entry["series"]], [s["value"] for s in entry["series"]], total, unit)
    if isinstance(entry.get("slices"), list):
        return _pie(title, [s["label"] for s in entry["slices"]], [s["value"] for s in entry["slices"]], total, unit)
    values = entry.get("values") or entry.get("percent")
    labels = entry.get("labels") or fallback_labels
    if isinstance(values, list) and labels:
        return _pie(title, labels, values, total, unit)
    raise ValueError("unrecognised pie layout")


def _humanize(key: str) -> str:
    return key.replace("_", " ").strip().capitalize()


def normalize_chart(cd: dict | None) -> dict | None:
    """Bank chart_data -> {"kind", "unit", ...}. Returns None for table-only data (columns/rows), which the
    stimulus already shows as a Markdown table. Raises ValueError for a chart it cannot read.

    Axis charts: {"kind": "bar"|"grouped_bar"|"stacked_bar"|"line", "unit", "x": [...],
                  "series": [{"name", "values": [...]}]}
    Pie charts:  {"kind": "pie", "unit": "degrees"|"percent"|..., "pies": [{"title", "labels", "values", "total",
                  "total_unit"}]}  (one or two pies)
    """
    if not cd:
        return None
    if not isinstance(cd, dict):
        raise ValueError("chart_data must be an object")
    kind = cd.get("chart") or cd.get("chart_type")
    if kind is None:
        if "columns" in cd and "rows" in cd:
            return None  # tabular data; the Markdown table in the stimulus is what students read
        raise ValueError("chart_data has no chart type")
    unit = cd.get("unit")
    if kind in ("bar", "grouped_bar", "stacked_bar", "line"):
        x = [str(v) for v in cd.get("x") or []]
        series = [{"name": str(s.get("name", "")), "values": [_num(v) for v in s.get("values") or []]}
                  for s in cd.get("series") or []]
        if not x or not series or any(len(s["values"]) != len(x) for s in series):
            raise ValueError(f"{kind}: x and every series' values must be non-empty and the same length")
        if kind == "bar" and len(series) > 1:
            kind = "grouped_bar"
        out = {"kind": kind, "unit": unit, "x": x, "series": series}
        extra = {k: v for k, v in cd.items() if k not in ("chart", "chart_type", "unit", "x", "series")}
        if extra:
            out["notes"] = extra  # e.g. base values for growth-rate line graphs
        return out
    if kind in ("pie", "two_pies", "pie_pair"):
        pies: list[dict] = []
        if isinstance(cd.get("pies"), list):
            pies = [_pie_from_entry(p, cd.get("labels")) for p in cd["pies"]]
        elif kind == "pie_pair" and isinstance(cd.get("series"), list):
            totals = next((v for k, v in cd.items() if k.startswith("totals") and isinstance(v, dict)), {})
            for s in cd["series"]:
                p = _pie_from_entry(s)
                if p["total"] is None and str(s.get("name")) in totals:
                    p["total"] = totals[str(s.get("name"))]
                pies.append(p)
        elif isinstance(cd.get("series"), list) and cd["series"] and isinstance(cd["series"][0], dict) \
                and "values" in cd["series"][0]:
            pies = [_pie_from_entry(s, cd.get("labels")) for s in cd["series"]]  # several pies, shared labels
        elif any(isinstance(v, dict) and ("percent" in v or "values" in v) for v in cd.values()):
            pies = [_pie_from_entry(v, cd.get("labels"), title=_humanize(k))
                    for k, v in cd.items() if isinstance(v, dict) and ("percent" in v or "values" in v)]
        else:
            pies = [_pie_from_entry(cd)]
        if not pies:
            raise ValueError("pie chart without slices")
        return {"kind": "pie", "unit": unit, "pies": pies}
    raise ValueError(f"unknown chart type {kind!r}")


def has_markdown_table(text: str) -> bool:
    lines = [ln for ln in (text or "").splitlines() if ln.strip()]
    return any(_TABLE_ROW.match(a) and _TABLE_SEP.match(b) for a, b in zip(lines, lines[1:]))


def table_problems(text: str) -> list[str]:
    """Every Markdown table must have the same number of cells in each row as in its header."""
    problems, block = [], []
    for ln in (text or "").splitlines() + [""]:
        if _TABLE_ROW.match(ln):
            block.append(ln)
            continue
        if len(block) >= 2:
            cells = [len(r.strip().strip("|").split("|")) for r in block]
            if len(set(cells)) > 1:
                problems.append(f"table rows have different cell counts {cells}")
        block = []
    return problems


def stimulus_out(s) -> dict | None:
    """API shape for a stimulus row (or None)."""
    if s is None:
        return None
    return {"id": str(s.id), "type": s.type, "title": s.title, "content": s.content, "chart": s.chart}


_VISUAL = {
    # "the table" alone is too loose (seating around a table, SQL tables, selling a table)
    "table": re.compile(r"\b(following|given|above|below) table\b|\btable (given )?below\b|\bstudy the table\b",
                        re.I),
    "chart": re.compile(r"\b(bar|pie|line)[- ](graph|chart|diagram)s?\b", re.I),
}


def validate_bank(stimuli: dict, questions: list[dict], min_set_size: int = 3) -> tuple[list[str], list[str]]:
    """(errors, warnings) for a bank. Errors break a question on screen and must be fixed before import."""
    errors: list[str] = []
    warnings: list[str] = []
    by_stim: dict[str, list[dict]] = defaultdict(list)
    for q in questions:
        if q.get("stimulus_id"):
            by_stim[q["stimulus_id"]].append(q)

    for sid, s in stimuli.items():
        members = by_stim.get(sid, [])
        if not members:
            warnings.append(f"{sid}: stimulus has no questions")
            continue
        try:
            chart = normalize_chart(s.get("chart_data"))
        except ValueError as e:
            errors.append(f"{sid}: invalid chart_data ({e})")
            chart = None
        if s["type"] == "chart" and chart is None and not has_markdown_table(s["content"]):
            errors.append(f"{sid}: chart set has neither drawable chart_data nor a data table")
        elif s["type"] == "chart" and chart is None:
            warnings.append(f"{sid}: chart set has no chart_data (only its data table is shown)")
        if s["type"] in ("data_table", "caselet") and _VISUAL["table"].search(s["content"]) \
                and not has_markdown_table(s["content"]):
            errors.append(f"{sid}: says 'table' but has no Markdown table")
        for p in table_problems(s["content"]):
            errors.append(f"{sid}: {p}")
        positions = sorted(q.get("set_position") or 0 for q in members)
        if positions != list(range(1, len(members) + 1)):
            errors.append(f"{sid}: set positions {positions} are not 1..{len(members)}")
        if len(members) < min_set_size:
            errors.append(f"{sid}: set has only {len(members)} question(s)")
        elif len(members) < 4:
            warnings.append(f"{sid}: set has {len(members)} questions (target 4-5)")

    for q in questions:
        qid = q["question_id"]
        sid = q.get("stimulus_id")
        if sid and sid not in stimuli:
            errors.append(f"{qid}: points to missing stimulus {sid}")
        if sid is None and q.get("set_position"):
            errors.append(f"{qid}: has a set position but no stimulus")
        opts = q.get("options") or []
        keys = [o.get("key") for o in opts]
        if len(opts) < 4 or len(set(keys)) != len(keys) or len({o.get("text", "").strip() for o in opts}) != len(opts):
            errors.append(f"{qid}: needs 4+ options with distinct keys and texts")
        if q.get("correct_answer") not in keys:
            errors.append(f"{qid}: correct answer {q.get('correct_answer')!r} is not an option")
        sol = q.get("solution") or {}
        if not (sol.get("explanation") or "").strip() or not sol.get("steps"):
            errors.append(f"{qid}: explanation or solution steps missing")
        stim = stimuli.get(sid) if sid else None
        text = q.get("question_text") or ""
        if _VISUAL["chart"].search(text) and stim is not None:
            try:
                drawable = normalize_chart(stim.get("chart_data")) is not None
            except ValueError:
                drawable = False
            if not drawable and not has_markdown_table(stim["content"]):
                errors.append(f"{qid}: refers to a chart but its set has no chart data or table")
        if _VISUAL["table"].search(text) and stim is None and not has_markdown_table(text):
            errors.append(f"{qid}: refers to a table that is not given")
    return errors, warnings
