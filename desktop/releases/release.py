"""For the workflow (.github/workflows/desktop.yml): which version is to be released, and what is written about it.

A version is released by its notes: desktop/releases/1.2.0.md, once it is on the main branch.
"""
import os
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
VERSION = re.compile(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*))?')


def order(version):
    """1.2.0-beta.2 < 1.2.0-beta.10 < 1.2.0"""
    *numbers, before = VERSION.fullmatch(version).groups()
    parts = [(0, int(p), '') if p.isdigit() else (1, 0, p) for p in (before or '').split('.')]
    return [int(n) for n in numbers], before is None, parts


def stop(why):
    sys.exit(f'::error::{why}')


def which(asked, on_main, by_hand, tags):
    """→ (version, publish): by hand a draft; else the newest notes, if that version isn't out."""
    out = [t[1:] for t in tags if t.startswith('v') and VERSION.fullmatch(t[1:])]
    if by_hand:
        asked = asked.strip().removeprefix('v')
        if not asked:
            return '', False
        if not VERSION.fullmatch(asked):
            stop('A version looks like 1.0.0, or 1.1.0-beta.1')
        if not on_main:
            stop('Releases are made from the main branch')
        if asked in out:
            stop(f'Version {asked} is out already')
        return asked, False
    notes = [f.stem for f in HERE.glob('*.md')]
    for name in notes:
        if not VERSION.fullmatch(name):
            stop(f'desktop/releases/{name}.md: the name is to be a version, such as 1.0.0.md')
    if not notes:
        return '', False
    newest = max(notes, key=order)
    if any(order(v) >= order(newest) for v in out):
        return '', False
    if not on_main:
        print(f'::notice::Once this is on the main branch, version {newest} is built, tested and published')
        return '', False
    return newest, True


def notes(version, repo):
    own = HERE / f'{version}.md'
    text = own.read_text('utf-8').strip() if own.exists() else '<!-- download -->'
    link = lambda end: f'[Folio-{version}-{end}](https://github.com/{repo}/releases/download/v{version}/Folio-{version}-{end})'
    download = f"""## Download

| Your computer | File |
| --- | --- |
| Windows | {link('windows-x64.exe')} |
| Mac with Apple silicon (M1 or later) | {link('mac-arm64.dmg')} |
| Mac with an Intel processor | {link('mac-x64.dmg')} |
| Linux | {link('linux-x86_64.AppImage')} |
| Debian and Ubuntu | {link('linux-amd64.deb')} |

**The first start:** the apps are not signed yet, so your system will warn you.
- **Windows:** choose *More info*, then *Run anyway*.
- **Mac:** try to open Folio once, then go to *System Settings ▸ Privacy & Security* and choose *Open Anyway*."""
    here = '<!-- download -->'
    return (text.replace(here, download, 1) if here in text else f'{text}\n\n{download}') + '\n'


if __name__ == '__main__':
    env = os.environ
    if sys.argv[1] == 'which':
        lines = subprocess.run(['git', 'ls-remote', '--tags', 'origin'], check=True, capture_output=True, text=True).stdout.splitlines()
        tags = {line.split('refs/tags/')[1].removesuffix('^{}') for line in lines}
        version, publish = which(env.get('ASKED', ''), env['GITHUB_REF'] == f"refs/heads/{env['MAIN']}", env['GITHUB_EVENT_NAME'] == 'workflow_dispatch', tags)
        print(f'Version: {version or "none"}, to be published: {publish}')
        with open(env['GITHUB_OUTPUT'], 'a') as f:
            f.write(f'version={version}\npublish={str(publish).lower()}\n')
    else:
        sys.stdout.write(notes(env['VERSION'], env['GITHUB_REPOSITORY']))
