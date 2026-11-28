#!/usr/bin/env python3
"""Reading position: save → reload → reopen must bring back the same text, pīn on and off, on a phone-sized page in headless Chrome.
Also: a tap on 生词 during a scroll, a window resize, the app going to the background and the pīn toggle must not move the saved place,
and real scrolling must still move it. The book is made up of the sentences of tools/test_readings.expect (30 chapters, ~155,000 characters).
    python3 tools/test_position.py            (needs playwright for Python and Chrome: CHROME=/path/to/chrome; exit code 1 on a failure)"""
import asyncio, json, os, re, subprocess, sys, tempfile, time
from playwright.async_api import async_playwright
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = os.environ.get('PORT', '8790')
TOL = 15  # characters: about one line on a phone
def make_book():
    S = []
    for L in open(os.path.join(root, 'tools', 'test_readings.expect'), encoding='utf8'):
        k = L.split('\t')[0]; s = k.split(' ', 1)[1] if ' ' in k else k
        s = re.sub(r'\{[^}]*\}|[*/]', '', s).split('^')[-1].split('$')[0]
        if len(s) > 5: S.append(s if s[-1] in '。！？”' else s + '。')
    d = '零一二三四五六七八九'; cn = lambda n: d[n] if n < 10 else (d[n // 10] if n >= 20 else '') + '十' + (d[n % 10] if n % 10 else '')
    out, k = [], 0
    for ch in range(1, 31):
        out += [f'第{cn(ch)}章 雨天', '']
        for _ in range(150): out += [''.join(S[(k + i) % len(S)] for i in range(4)), '']; k += 4
    f = os.path.join(tempfile.mkdtemp(), 'livre-test.txt'); open(f, 'w', encoding='utf8').write('\n'.join(out)); return f
STATE = '''async () => { const top = Goal.posOnScreen(R.pending ? R.pending.c : null), db = (await DB.get('books', R.book.id)).pos;
  return { top: top == null ? null : Math.round(top), saved: db && Math.round(db.c), total: R.data.total }; }'''
fails = []
def check(name, ok, info):
    print(('ok   ' if ok else 'FAIL ') + name + '  ' + json.dumps(info, ensure_ascii=False), flush=True)
    if not ok: fails.append(name)
async def main():
    book = make_book()
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT, '--bind', '127.0.0.1'], cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
            ctx = await b.new_context(viewport={'width': 360, 'height': 780}, device_scale_factor=3, is_mobile=True, has_touch=True)
            pg = await ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(f'http://127.0.0.1:{PORT}/index.html'); await pg.wait_for_timeout(1500)
            await pg.set_input_files('#file-in', book); await pg.wait_for_timeout(2500)
            bid = await pg.evaluate("async () => (await DB.all('books'))[0].id")
            async def open_(pin):
                await pg.evaluate(f"() => {{ settings.pinyin = {'true' if pin else 'false'}; LS.set('settings', settings); }}")
                await pg.evaluate(f"() => openBook('{bid}')"); await pg.wait_for_timeout(3500)
            st = lambda: pg.evaluate(STATE)
            for pin in (True, False):
                await pg.reload(); await pg.wait_for_timeout(1200); await open_(pin)
                await pg.evaluate("() => { const el = R.data.sections[5].el; scrollTo(0, el.getBoundingClientRect().top + scrollY); }"); await pg.wait_for_timeout(1200)
                for i in range(5):  # read on by real scrolling, then reload and reopen: same text at the top
                    for _ in range(6 + i * 3): await pg.mouse.wheel(0, 173); await pg.wait_for_timeout(90)
                    await pg.wait_for_timeout(1500); a = await st()
                    await pg.reload(); await pg.wait_for_timeout(300); await open_(pin)  # cold: dictionary and word list still loading
                    z = await st()
                    check(f'pīn {"on" if pin else "off"}: reload #{i + 1}', a['saved'] is not None and abs(a['top'] - a['saved']) <= TOL and abs(z['top'] - a['saved']) <= TOL and abs(z['saved'] - a['saved']) <= TOL, {'before': a, 'after': z})
            # things that are not reading must not move the saved place
            a = await st()
            await pg.evaluate("() => { scrollBy(0, 2); onScroll(); $('#r-voc').click(); }"); await pg.wait_for_timeout(1500)  # 生词 in the scroll's frame
            await pg.evaluate("() => { show('reader'); restorePos(); }"); await pg.wait_for_timeout(1500); z = await st()
            check('生词 during a scroll', abs(z['saved'] - a['saved']) <= TOL and abs(z['top'] - a['saved']) <= TOL, {'before': a, 'after': z})
            a = await st()
            await pg.set_viewport_size({'width': 780, 'height': 360}); await pg.wait_for_timeout(100)
            await pg.evaluate("() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('pagehide')); }")
            await pg.wait_for_timeout(300); await pg.evaluate("() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }")
            await pg.set_viewport_size({'width': 360, 'height': 780}); await pg.wait_for_timeout(1500); z = await st()
            check('rotation + background', abs(z['saved'] - a['saved']) <= TOL and abs(z['top'] - a['saved']) <= TOL, {'before': a, 'after': z})
            a = await st()
            await pg.click('#r-py'); await pg.wait_for_timeout(1500); await pg.click('#r-py'); await pg.wait_for_timeout(1500); z = await st()
            check('pīn off and on', abs(z['saved'] - a['saved']) <= TOL and abs(z['top'] - a['saved']) <= TOL, {'before': a, 'after': z})
            a = await st()
            for _ in range(8): await pg.mouse.wheel(0, 173); await pg.wait_for_timeout(90)
            await pg.wait_for_timeout(1500); z = await st()
            check('scrolling still moves it', z['saved'] - a['saved'] > 100 and abs(z['top'] - z['saved']) <= TOL, {'before': a, 'after': z})
            check('no page errors', not errs, errs[:5])
            await b.close()
    finally: srv.terminate()
    print('\n' + (f'{len(fails)} FAILED: ' + ', '.join(fails) if fails else 'all passed')); sys.exit(1 if fails else 0)
asyncio.run(main())
