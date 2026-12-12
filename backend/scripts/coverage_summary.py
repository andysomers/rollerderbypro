"""Turns coverage.py's JSON report into Markdown for a GitHub job summary.

Same layout as frontend/scripts/coverage-summary.mjs. Python has no separate
line count, so Lines and Statements are both executable statements.

Usage: coverage json -o coverage.json && python scripts/coverage_summary.py coverage.json
"""
import json
import sys


def metric(covered, total):
    pct = round(100 * covered / total, 2) if total else 100
    return {'covered': covered, 'total': total, 'pct': pct}


def fmt(m):
    pct = f"{m['pct']:.2f}".rstrip('0').rstrip('.')
    return f"{pct}% ({m['covered']}/{m['total']})"


def metrics(data):
    s = data['summary']
    # Module-level code is reported under the "" key, which is not a function.
    functions = [f for name, f in data.get('functions', {}).items() if name]
    lines = metric(s['covered_lines'], s['num_statements'])
    return {
        'lines': lines,
        'statements': lines,
        'branches': metric(s['covered_branches'], s['num_branches']),
        'functions': metric(
            sum(1 for f in functions if f['summary']['covered_lines'] > 0), len(functions)
        ),
    }


def add(a, b):
    return metric(a['covered'] + b['covered'], a['total'] + b['total'])


def main(path):
    report = json.load(open(path))
    files = [(name, metrics(data)) for name, data in report['files'].items()]
    total = {}
    for _, m in files:
        for key, value in m.items():
            total[key] = add(total[key], value) if key in total else value
    untested = sum(1 for _, m in files if m['lines']['total'] > 0 and m['lines']['covered'] == 0)

    out = [
        '## Backend coverage',
        '',
        f"**Total: {fmt(total['lines']).split(' ')[0]} of lines** ({len(files)} files, {untested} with no coverage)",
        '',
        '| Metric | Covered |',
        '| --- | --- |',
        *(f'| {key.capitalize()} | {fmt(total[key])} |' for key in ('lines', 'statements', 'branches', 'functions')),
        '',
        '<details><summary>Per file (lowest line coverage first)</summary>',
        '',
        '| File | Lines | Branches | Functions |',
        '| --- | --- | --- | --- |',
        *(
            f"| {name} | {fmt(m['lines'])} | {fmt(m['branches'])} | {fmt(m['functions'])} |"
            for name, m in sorted(files, key=lambda f: (f[1]['lines']['pct'], -f[1]['lines']['total']))
        ),
        '',
        '</details>',
        '',
    ]
    print('\n'.join(out))


if __name__ == '__main__':
    main(sys.argv[1])
