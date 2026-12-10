#!/usr/bin/env python3
"""
scripts/sync_android.py — copy the web app into the Capacitor Android shell.

The Android project is committed at android-pwa/ (it is the one Capacitor
generates). Every time the web app changes, run this to refresh the assets
that get packaged into the APK/AAB:

    python3 scripts/sync_android.py

It is intentionally dependency-free, so it also works in an environment
without the Capacitor CLI. If you do have the CLI, `npx cap sync android`
against a copied android-pwa folder produces the same result.
"""
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.path.join(ROOT, 'android-pwa', 'app', 'src', 'main', 'assets', 'public')

INCLUDE_DIRS = ['css', 'js', 'assets', 'data']
INCLUDE_FILES = ['index.html', 'manifest.json', 'service-worker.js']


def main():
    if not os.path.isdir(os.path.join(ROOT, 'android-pwa')):
        sys.exit('android-pwa/ not found — nothing to sync')
    if os.path.isdir(DEST):
        shutil.rmtree(DEST)
    os.makedirs(DEST, exist_ok=True)
    for name in INCLUDE_FILES:
        src = os.path.join(ROOT, name)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(DEST, name))
    for name in INCLUDE_DIRS:
        src = os.path.join(ROOT, name)
        if os.path.isdir(src):
            shutil.copytree(src, os.path.join(DEST, name))
    total = sum(len(files) for _, _, files in os.walk(DEST))
    print('synced %d files -> %s' % (total, os.path.relpath(DEST, ROOT)))


if __name__ == '__main__':
    main()
