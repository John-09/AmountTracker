"""Exercise real Android edge gestures without clearing or changing ledger data.

Run on a booted emulator with gesture navigation enabled:
    python3 tests/android/back-navigation.py
    python3 tests/android/back-navigation.py --serial emulator-5556
"""

import argparse
import os
import re
import shutil
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--app-id', default='com.john.amounttracker')
parser.add_argument('--serial', help='ADB device serial when multiple devices are connected')
args = parser.parse_args()
sdk = Path(os.environ.get('ANDROID_HOME', Path.home() / 'Library/Android/sdk'))
adb_path = shutil.which('adb') or str(sdk / 'platform-tools/adb')
adb_command = [adb_path] + (['-s', args.serial] if args.serial else [])


def adb(*command):
    return subprocess.check_output([*adb_command, *command], text=True, timeout=30)


def snapshot():
    # Remove the previous dump so a failed dump cannot pass assertions using stale UI.
    remote_path = '/sdcard/amounttracker-back-test.xml'
    adb('shell', 'rm', '-f', remote_path)
    result = adb('shell', 'uiautomator', 'dump', remote_path)
    if 'dumped to:' not in result:
        raise RuntimeError(result)
    return ET.fromstring(adb('shell', 'cat', remote_path))


def wait_for(label):
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        try:
            root = snapshot()
            if any(n.get('text') == label or n.get('content-desc') == label
                   for n in root.iter('node')):
                return root
        except (RuntimeError, subprocess.CalledProcessError, ET.ParseError):
            pass
        time.sleep(.5)
    raise AssertionError(f'Expected screen containing {label!r}')


def tap(label):
    root = wait_for(label)
    node = next(n for n in root.iter('node')
                if n.get('text') == label or n.get('content-desc') == label)
    x1, y1, x2, y2 = map(int, re.findall(r'\d+', node.get('bounds')))
    adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
    time.sleep(.6)


def foreground():
    return '\n'.join(line for line in adb('shell', 'dumpsys', 'activity', 'activities').splitlines()
                     if 'topResumedActivity' in line or 'mResumedActivity' in line)


def assert_app_visible():
    assert args.app_id + '/' in foreground(), 'Back unexpectedly left the app'


size = re.findall(r'(\d+)x(\d+)', adb('shell', 'wm', 'size'))[-1]
width, height = map(int, size)


def back(edge):
    start = width - 1 if edge == 'right' else 0
    end = int(width * .55) if edge == 'right' else int(width * .45)
    adb('shell', 'input', 'swipe', str(start), str(height // 2),
        str(end), str(height // 2), '400')
    time.sleep(.8)


def expect(label):
    wait_for(label)
    assert_app_visible()


navigation_mode = adb('shell', 'settings', 'get', 'secure', 'navigation_mode').strip()
assert navigation_mode == '2', 'Enable Android gesture navigation before running this test'
component = args.app_id + '/com.john.amounttracker.MainActivity'
adb('shell', 'am', 'force-stop', args.app_id)
adb('shell', 'am', 'start', '-W', '-n', component)
expect('Your money, clearly.')

# Back from Settings must visit Transactions before Dashboard.
tap('Transactions')
expect('Search and filter your complete ledger.')
tap('Settings')
expect('Your data stays on this device unless you export it.')
back('right')
expect('Search and filter your complete ledger.')
back('left')
expect('Your money, clearly.')
print('PASS: right and left edge gestures follow tab history', flush=True)

# Test the reverse tab order too, so Back cannot simply always open Dashboard.
tap('Settings')
expect('Your data stays on this device unless you export it.')
tap('Transactions')
expect('Search and filter your complete ledger.')
back('left')
expect('Your data stays on this device unless you export it.')
back('right')
expect('Your money, clearly.')
print('PASS: reverse tab history returns through Settings', flush=True)

# The first gesture hides the keyboard; the second dismisses the form.
for button, heading, edge in [('Add expense', 'Record expense', 'right'),
                              ('Add credit', 'Add credit', 'left')]:
    tap(button)
    wait_for('Amount')
    # Explicitly focus the field so keyboard dismissal is part of the test.
    tap('₹ 0.00')
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        if 'mInputShown=true' in adb('shell', 'dumpsys', 'input_method'):
            break
        time.sleep(.2)
    else:
        raise AssertionError('Expected the amount keyboard to be visible')
    back(edge)
    expect(heading)
    assert 'mInputShown=true' not in adb('shell', 'dumpsys', 'input_method'), 'Keyboard stayed visible'
    back(edge)
    expect('Your money, clearly.')
    print(f'PASS: {button} hides keyboard, then returns to Dashboard', flush=True)

# Exiting is appropriate only after the app has exhausted its navigation history.
back('right')
assert args.app_id + '/' not in foreground(), 'Back at the root should background the app'
adb('shell', 'am', 'start', '-W', '-n', component)
expect('Your money, clearly.')
tap('Transactions')
expect('Search and filter your complete ledger.')
back('left')
expect('Your money, clearly.')
print('PASS: root exits normally and Back still works after reopening', flush=True)
print(f'All back-navigation checks passed for {args.app_id}', flush=True)
