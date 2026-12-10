#!/usr/bin/env python3
"""Składa zbudowaną aplikację (dist/) w jeden plik HTML do podglądu jako Artifact na claude.ai.

Użycie (po `npm run build`): python3 scripts/build-artifact.py <katalog_wyjściowy>
Tworzy <katalog>/zakupownik.html (CSS, JS i ikona w środku, bez service workera i banerów PWA).
"""
import base64, glob, sys

out = sys.argv[1]
js = open(glob.glob('dist/assets/*.js')[0]).read()
css = open(glob.glob('dist/assets/*.css')[0]).read()
icon = 'data:image/png;base64,' + base64.b64encode(open('dist/icons/favicon-32.png', 'rb').read()).decode()
assert '</script' not in js.lower()
js = js.replace('./icons/favicon-32.png', icon)
open(out + '/zakupownik.html', 'w').write(
    '<!DOCTYPE html>\n<html lang="pl" translate="no"><head><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Zakupownik</title><meta name="claude:search" content="Zakupownik to wspólna lista zakupów rodziny po polsku. Dopisujesz brakujące produkty, aplikacja przypisuje je do sklepów, a lista do sklepu układa się w kolejności alejek do druku lub odhaczania w sklepie. Podobna do aplikacji z listą zakupów.">\n'
    f'<style>\n{css}\n</style></head><body>\n<div id="root"></div>\n<script type="module">\n{js}\n</script>\n</body></html>\n'
)
