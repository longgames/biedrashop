# Jednorazowo dostosowuje zbudowany index.html Zakupownika: PWA + wspólna baza.
import sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()
def rep(old, new, count=1):
    global s
    n = s.count(old)
    assert n == count, (old, n)
    s = s.replace(old, new)
rep('<meta name="viewport" content="width=device-width, initial-scale=1"><title>Zakupownik</title>',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Zakupownik</title>'
    '<meta name="theme-color" content="#2f7d4f"><meta name="application-name" content="Zakupownik">'
    '<meta name="apple-mobile-web-app-title" content="Zakupownik"><meta name="apple-mobile-web-app-capable" content="yes">'
    '<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">'
    '<link rel="manifest" href="manifest.webmanifest"><link rel="icon" type="image/png" sizes="32x32" href="icons/favicon-32.png">'
    '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png"><script src="js/firebase.js"></script>')
rep('new fi(i,null,localStorage)', 'new fi(i,window.zakupownikTransport??null,localStorage)')
rep('new fi(o,null,localStorage)', 'new fi(o,window.zakupownikTransport??null,localStorage)')
rep('new fi(mm(),null,localStorage,!0)', 'new fi(mm(),window.zakupownikTransport??null,localStorage,!0)', 2)
rep('return{local:"tylko', 'const zkSt={local:"tylko')
rep('}[i.state],r.jsxs("div",{className:"share"', '}[i.state];return r.jsxs("div",{className:"share"')
rep('r.jsx("p",{className:"warn",children:"Wspólna baza nie jest jeszcze ustawiona',
    'i.state!=="local"?r.jsx("p",{className:"muted",children:["Stan: ",r.jsx("b",{children:zkSt})]}):r.jsx("p",{className:"warn",children:"Wspólna baza nie jest jeszcze ustawiona')
banners = open(sys.argv[2], encoding='utf-8').read()
rep('<body>\n<div id="root"></div>', '<body>\n<div id="root"></div>\n' + banners)
open(p, 'w', encoding='utf-8').write(s)
print('ok')
