#!/usr/bin/env python3
"""Popup guard (Mr. Roni flags f1798182700 + f1798182720, 12/25).

"Every bottom sheet and modal in Jacked (iOS and PWA) must use the one shared pull tab, no exceptions" and
"add a check that fails if any popup is defined outside the shared components".

Exit 1 (with every offending file:line) if any sheet, modal, alert, confirm, popover, dropdown or toast is built
outside the shared components:

iOS (ios/Jacked)
  shared: WorkoutSheets.swift (SheetGrabberBar, sheetChrome/popup, SheetScaffold, sheetScreen, jkSheet host),
          ReelMotion.swift (holdConfirm, choiceConfirm, noticeAlert, textAsk, OriginMenu), Theme.swift (ConfirmCard),
          FriendsView.swift (ToastView).
  - no system .alert / .confirmationDialog / .popover / SwiftUI Menu / contextMenu anywhere
  - presentationDragIndicator, presentationCornerRadius, SheetGrabberBar() only in WorkoutSheets.swift
  - presentationBackground only in the shared files, except .clear (centred windows draw ConfirmCard-like chrome)
  - no grabber look-alike (Capsule/RoundedRectangle 30-44 wide, 3-6 tall) outside WorkoutSheets.swift
  - every .sheet / .jkSheet / .fullScreenCover presents content that goes through the shared chrome
  - one toast view
PWA (jacked-pwa/index.html)
  - no native alert()/confirm()/prompt()
  - the pull tab is only the .drag-handle element: no other CSS rule draws a 30-44 x 3-6 px bar
  - every bottom sheet (.mo without .ctr) has a .drag-handle; every .mo has one .md card
  - one toast(), one confirm dialog (#confirmModal), dropdowns only as .mo.pop popovers (no other *-menu/dropdown)

Run: python3 tests/popup-guard.py   (prints the inventory with --list)
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
IOS = ROOT / 'ios' / 'Jacked'
PWA = ROOT / 'jacked-pwa' / 'index.html'
bad = []
inv = []

def strip_comment(line):
    i = line.find('//')
    # keep // inside string literals like "https://"
    while i != -1 and line[:i].count('"') % 2 == 1:
        i = line.find('//', i + 2)
    return line if i == -1 else line[:i]

swift = {p: p.read_text().splitlines() for p in IOS.rglob('*.swift')}
SHEET_FILE = 'WorkoutSheets.swift'
SHARED = {SHEET_FILE, 'ReelMotion.swift', 'Theme.swift'}

# struct name -> body text, for "does this presented view use the shared chrome"
bodies = {}
for p, lines in swift.items():
    text = '\n'.join(lines)
    for m in re.finditer(r'^(?:private |fileprivate )?struct (\w+)', text, re.M):
        nxt = re.search(r'^(?:private |fileprivate )?struct \w+', text[m.end():], re.M)
        bodies[m.group(1)] = text[m.start(): m.end() + (nxt.start() if nxt else len(text))]
CHROME = re.compile(r'\.popup\(|\.sheetChrome\(|SheetScaffold\(|\.sheetScreen\(|ConfirmCard\(|WindowCard\(|\.floatingCardSheet\(')
# Not popups: the first-launch welcome page (a full screen) and the photo lightbox (a full-bleed image viewer, PWA #avLightbox too).
NOT_POPUPS = {'WelcomeStep', 'AvatarLightbox'}

for p, lines in swift.items():
    name = p.name
    for i, raw in enumerate(lines, 1):
        line = strip_comment(raw)
        where = f'{p.relative_to(ROOT)}:{i}'
        if re.search(r'\.alert\(|\.confirmationDialog\(|\.popover\(|\.contextMenu\b|(?<![\w.])Menu\s*[({]', line):
            bad.append(f'{where}: system alert/confirm/popover/menu, use noticeAlert/textAsk/choiceConfirm/holdConfirm/OriginMenu: {raw.strip()[:120]}')
        if name != SHEET_FILE and re.search(r'presentationDragIndicator|presentationCornerRadius|SheetGrabberBar\(\)', line):
            bad.append(f'{where}: sheet chrome or pull tab defined outside {SHEET_FILE}: {raw.strip()[:120]}')
        if name not in SHARED and re.search(r'presentationBackground\((?!\.clear\))', line):
            bad.append(f'{where}: own sheet background, use sheetChrome(): {raw.strip()[:120]}')
        if name != SHEET_FILE and re.search(r'(Capsule|RoundedRectangle)\([^)]*\).*\.frame\(width: *(3\d|4[0-4])(\.\d+)?, *height: *[3-6](\.\d+)?\)', line):
            bad.append(f'{where}: looks like its own grabber, use SheetGrabberBar: {raw.strip()[:120]}')
        if name != 'FriendsView.swift' and re.search(r'struct \w*Toast\w*\s*:\s*View', line):
            bad.append(f'{where}: second toast view, use ToastView: {raw.strip()[:120]}')
        m = re.search(r'\.(sheet|jkSheet|fullScreenCover)\((isPresented|item):', line)
        if m and name not in {'ReelMotion.swift'}:
            # the presented closure: the trailing { ... } after the call's own ( ... )
            text = '\n'.join(strip_comment(x) for x in lines[i - 1:i + 14])
            k = text.find(m.group(0)) + len(m.group(0)) - len(m.group(2)) - 2
            depth = 0
            while k < len(text):
                if text[k] == '(': depth += 1
                elif text[k] == ')':
                    depth -= 1
                    if depth == 0: break
                k += 1
            body = text[text.find('{', k) + 1:]
            body = re.sub(r'^\s*\w+ in\b', '', body)
            root = re.search(r'\b([A-Z]\w+)\(', body)
            rootname = root.group(1) if root else '?'
            ok = rootname in NOT_POPUPS or bool(CHROME.search(body)) or (rootname in bodies and CHROME.search(bodies[rootname]))
            inv.append(f'iOS {m.group(1):15} {rootname:28} {p.name}:{i}')
            if not ok:
                bad.append(f'{where}: {m.group(1)} presents {rootname} without the shared sheet/window chrome')

toasts = [p for p, l in swift.items() if any(re.search(r'struct ToastView\b', x) for x in l)]
if len(toasts) != 1: bad.append(f'iOS: expected one ToastView, found {len(toasts)}')

# ---------------- PWA ----------------
s = PWA.read_text()
lines = s.splitlines()
in_html_comment = False
for i, raw in enumerate(lines, 1):
    if in_html_comment or raw.lstrip().startswith('<!--'):
        in_html_comment = '-->' not in raw
        continue
    code = re.sub(r'/\*.*?\*/', '', raw)
    code = strip_comment(code) if not code.lstrip().startswith('<') else code
    where = f'jacked-pwa/index.html:{i}'
    if re.search(r'(?<![\w.$])(window\.)?(alert|confirm|prompt)\(', code):
        bad.append(f'{where}: native alert/confirm/prompt, use showConfirm/showPrompt: {raw.strip()[:120]}')
    for rule in re.finditer(r'([^{}]+)\{([^{}]*)\}', code):
        sel, decl = rule.group(1).strip(), rule.group(2)
        if re.search(r'width:\s*(3\d|4[0-4])px', decl) and re.search(r'height:\s*[3-6]px', decl) and sel != '.drag-handle':
            bad.append(f'{where}: "{sel}" draws its own pull-tab bar, use the .drag-handle element')
    if re.search(r'class="[^"]*\b([\w-]*-menu|dropdown|popover|popup|toast-box|sheet-handle|grabber|pull-tab)\b', code) and 'rmenu-row' not in code:
        bad.append(f'{where}: one-off popup element, use the shared .mo.pop popover / toast(): {raw.strip()[:120]}')

for m in re.finditer(r'<div class="(mo(?: [\w ]+)?)" id="([^"]+)"', s):
    cls, mid = m.group(1).split(), m.group(2)
    nxt = s.find('<div class="mo', m.end())
    chunk = s[m.end(): nxt if nxt != -1 else m.end() + 4000]
    kind = 'popover' if 'pop' in cls else 'window' if 'ctr' in cls else 'sheet'
    inv.append(f'PWA {kind:8} #{mid}')
    if mid != 'avLightbox' and '<div class="md' not in chunk[:400]:
        bad.append(f'PWA #{mid}: modal without the shared .md card')
    if kind == 'sheet' and 'drag-handle' not in chunk[:800]:
        bad.append(f'PWA #{mid}: bottom sheet without the shared .drag-handle pull tab')
if s.count('function toast(') != 1: bad.append('PWA: expected one toast()')
if s.count('id="confirmModal"') != 1: bad.append('PWA: expected one #confirmModal')

if '--list' in sys.argv:
    print('\n'.join(inv))
if bad:
    print('POPUP GUARD FAILED:'); print('\n'.join('  ' + b for b in bad)); sys.exit(1)
print(f'POPUP GUARD OK: {sum(1 for x in inv if x.startswith("iOS"))} iOS presentations, {sum(1 for x in inv if x.startswith("PWA"))} PWA popups, all on the shared components')
