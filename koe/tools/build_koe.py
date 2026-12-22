"""四国めたんのポップ解説を作る（有機化学）。
使い方: python3 koe/tools/build_koe.py [--no-audio] [--kana 出力ファイル]
 - daihon/*.txt（台本）と goku.txt（語句・化学式の説明）を読み、koe/kaisetsu.js と koe/audio/*.mp3 を作る
 - 音声は VOICEVOX エンジン(127.0.0.1:50021)の四国めたん ノーマル(id=2)。読む文が同じなら作り直さない
台本の書き方
  @u1 1 題名   単元IDと、その単元の何本目か
  S せりふ      ここから新しい場面。{表示:よみ} で読みを指定できる
  B / B2 板書   *強調* は黄色、〔#ff0000〕 は色の丸
  F F01        アプリの図（index.html の FIG.F01 など。答え入りの図が出る）
  T 語;語|説明  ポップで出す重要語句（説明を省くと goku.txt の説明を使う）
  Q 問い|正解|ほか|ほか|ヒント
  C            次の場面から板書と図を消す
"""
import queue, sys, os, re, json, glob, hashlib, subprocess, tempfile, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); KOE = os.path.dirname(HERE)
# エンジンを複数立てると速い（例 KOE_PORTS=50021,50022,50023）
PORTS = os.environ.get('KOE_PORTS', '50021').split(','); API = 'http://127.0.0.1:' + PORTS[0]; SPK = 2

# 読みまちがえやすい語（エンジンのユーザー辞書に登録する）
READ = json.load(open(os.path.join(HERE, 'yomi.json'), encoding='utf-8'))
# せりふの中の化学式の読み（長いものから順に置きかえる）
SHIKI = [('CH₃CH(OH)', 'シーエイチスリー、シーエイチ、オーエイチ'), ('C₄H₁₀O', 'シーヨン、エイチジュウ、オー'), ('C₅H₁₂', 'シーゴ、エイチジュウニ'),
         ('C₄H₈O₂', 'シーヨン、エイチハチ、オーニ'), ('C₂H₄O₂', 'シーニ、エイチヨン、オーニ'), ('C₂H₆O', 'シーニ、エイチロク、オー'),
         ('C₄H₈', 'シーヨン、エイチハチ'), ('CH₃CO', 'シーエイチスリー、シーオー'), ('CH₂O', 'シーエイチツーオー'), ('SO₃H', 'エスオースリーエイチ'),
         ('NH₂', 'エヌエイチツー'), ('pH', 'ピーエイチ'), ('NO₂', 'エヌオーツー'), ('NHCO', 'エヌエイチシーオー'), ('COOH', 'シーオーオーエイチ'), ('CHO', 'シーエイチオー'), ('COO', 'シーオーオー'),
         ('PET', 'ペット'), ('DNA', 'ディーエヌエー'), ('RNA', 'アールエヌエー'), ('ATP', 'エーティーピー'), ('TNT', 'ティーエヌティー'),
         ('SBR', 'エスビーアール'), ('NBR', 'エヌビーアール'), ('L形', 'エルがた'), ('2n＋2', 'にエヌたすに')]

def yomi(s):
    t = re.sub(r'\{([^{}:]+):([^{}]+)\}', r'\2', s)
    for a, b in SHIKI: t = t.replace(a, b)
    t = re.sub(r'(?<=[ァ-ヺーのた])基', 'キ', t)      # アミノ基・どちらの基
    t = re.sub(r'(?<!開)環(?![式境])', 'カン', t)          # ベンゼン環
    t = re.sub(r'側(?!鎖)', 'ガワ', t)
    return re.sub(r'(?<![食岩])塩(?![酸基素化析])', 'エン', t)      # 「塩」1字は「エン」

def show(s): return re.sub(r'\{([^{}:]+):([^{}]+)\}', r'\1', s)

def goku():
    """goku.txt → [[語, 意味, ひとこと], ...]"""
    r = []
    for l in open(os.path.join(HERE, 'goku.txt'), encoding='utf-8'):
        if l.strip() and l[0] != '#':
            k, m, d = l.rstrip('\n').split('|')
            r += [[w, m, d] for w in k.split(';')]
    dup = {x[0] for x in r if [y[0] for y in r].count(x[0]) > 1}
    if dup: raise SystemExit('goku.txt に同じ語が2つある %s' % dup)
    return r

def parse():
    units = {}; cur = None; clr = False
    for f in sorted(glob.glob(os.path.join(HERE, 'daihon', '*.txt'))):
        for n, line in enumerate(open(f, encoding='utf-8'), 1):
            line = line.rstrip('\n')
            if not line.strip(): continue
            if line[0] == '@': uid, no, title = line[1:].split(' ', 2); cur = []; units['%s_%s' % (uid, no)] = {'u': uid, 't': title, 's': cur}; clr = False; continue
            k, _, v = line.partition(' ')
            if k == 'C': clr = True; continue
            if k == 'S':
                cur.append({'say': show(v), '_y': v})
                if clr: cur[-1]['clr'] = 1; clr = False
                continue
            s = cur[-1]
            if k in ('B', 'B2'):
                h = re.sub(r'\*([^*]+)\*', r'<span class="y">\1</span>', v)
                h = re.sub(r'〔(#[0-9a-f]{6})〕', r'<i class="kdot" style="background:\1"></i>', h)
                s['b'] = s['b'] + '<br>' + h if 'b' in s else h
            elif k == 'F': s['f'] = v.strip()
            elif k == 'T': s['t'] = [x.split('|') for x in v.split(';')]
            elif k == 'Q':
                a = v.split('|'); assert len(a) == 5, (f, n, a)
                s['q'] = {'ask': a[0], 'opts': a[1:4], 'hint': a[4]}
            else: raise SystemExit('%s:%d わからない行 %s' % (f, n, line))
    return units

def check(units, words):
    """図のID・重要語句の書きもれを、アプリ本体のデータと照らし合わせる"""
    src = open(os.path.join(os.path.dirname(KOE), 'index.html'), encoding='utf-8').read()
    have = set(re.findall(r'\bid:"(u\d+)"', src)); keys = {w[0] for w in words}
    bad = ['台本がない単元 ' + u for u in have - {p['u'] for p in units.values()}] + ['アプリにない単元 ' + p['u'] for p in units.values() if p['u'] not in have]
    for pid, p in units.items():
        if not any('q' in s for s in p['s']): bad.append(pid + ' 問いがない')
        for s in p['s']:
            for t in s.get('t', []):
                if len(t) == 1 and t[0] not in keys: bad.append('%s goku.txt にない語 %s' % (pid, t[0]))
            if 'f' in s and 'FIG.%s=' % s['f'] not in src: bad.append(pid + ' 図がない ' + s['f'])
            if '*' in s.get('b', ''): bad.append(pid + ' * の数が合わない ' + s['b'])
    return bad

def post(path, data=None, api=None):
    r = urllib.request.Request((api or API) + path, data=data, headers={'Content-Type': 'application/json'}, method='POST')
    return urllib.request.urlopen(r).read()

def dictionary():
    have = {v['surface']: (k, v) for k, v in json.loads(urllib.request.urlopen(API + '/user_dict').read()).items()}
    for w, y in READ.items():
        fw = ''.join(chr(ord(c) + 0xFEE0) if '!' <= c <= '~' else c for c in w)
        if fw in have and have[fw][1]['pronunciation'] == y: continue
        q = urllib.parse.urlencode({'surface': w, 'pronunciation': y, 'accent_type': 0, 'priority': 9})
        if fw in have:
            urllib.request.urlopen(urllib.request.Request(API + '/user_dict_word/%s?%s' % (have[fw][0], q), method='PUT')).read()
        else: post('/user_dict_word?' + q)

def query(text): return json.loads(post('/audio_query?speaker=%d&text=%s' % (SPK, urllib.parse.quote(text))))

FREE = queue.Queue()
for _p in PORTS: FREE.put(_p)

def synth(job):
    fn, text = job
    q = query(text); q['speedScale'] = 1.03; q['prePhonemeLength'] = 0.05; q['postPhonemeLength'] = 0.15
    port = FREE.get()
    api = 'http://127.0.0.1:' + port
    try: wav = post('/synthesis?speaker=%d' % SPK, json.dumps(q).encode(), api=api)
    finally: FREE.put(port)
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        f.write(wav); f.flush()
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f.name, '-ac', '1', '-ar', '24000', '-b:a', '40k', os.path.join(KOE, 'audio', fn)], check=True)

def main():
    units = parse(); words = goku(); bad = check(units, words)
    if bad: raise SystemExit('\n'.join(bad))
    texts = {}
    for pid, p in units.items():
        for i, s in enumerate(p['s']): texts['%s_%d.mp3' % (pid, i)] = yomi(s.pop('_y'))
    if '--kana' in sys.argv:
        dictionary()
        with ThreadPoolExecutor(4) as ex: ks = list(ex.map(lambda t: query(t)['kana'], texts.values()))
        open(sys.argv[sys.argv.index('--kana') + 1], 'w', encoding='utf-8').write(
            '\n'.join('%s\t%s\n\t%s' % (f, t, re.sub(r"['/_]", '', k)) for (f, t), k in zip(texts.items(), ks)))
        return
    if '--no-audio' not in sys.argv:
        dictionary(); ad = os.path.join(KOE, 'audio'); os.makedirs(ad, exist_ok=True)
        mfp = os.path.join(ad, 'manifest.json'); old = json.load(open(mfp, encoding='utf-8')) if os.path.exists(mfp) else {}
        # 読みの直し（辞書）も変化として見つけるため、文と辞書の該当語を合わせて比べる
        sig = {f: t + ''.join('|%s=%s' % (w, y) for w, y in READ.items() if w in t) for f, t in texts.items()}
        jobs = [(f, t) for f, t in texts.items() if old.get(f) != sig[f] or not os.path.exists(os.path.join(ad, f))]
        print('作る音声', len(jobs), '/', len(texts), flush=True)
        with ThreadPoolExecutor(len(PORTS) + 1) as ex:
            for n, _ in enumerate(ex.map(synth, jobs), 1):
                old[jobs[n - 1][0]] = sig[jobs[n - 1][0]]
                if n % 10 == 0: json.dump(old, open(mfp, 'w', encoding='utf-8'), ensure_ascii=False, indent=0); print(n, flush=True)
        for f in os.listdir(ad):
            if f.endswith('.mp3') and f not in texts: os.unlink(os.path.join(ad, f))
        json.dump(sig, open(mfp, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    # 音声を作り直したときに、端末に残った古い音声を使わせないための印
    out = {}
    for pid, p in units.items():
        for i, s in enumerate(p['s']): s['v'] = hashlib.md5(texts['%s_%d.mp3' % (pid, i)].encode()).hexdigest()[:6]
        out.setdefault(p['u'], []).append({'id': pid, 't': p['t'], 's': p['s']})
    js = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    body = ',\n'.join('%s:[\n%s\n]' % (u, ',\n'.join(map(js, ps))) for u, ps in out.items())
    open(os.path.join(KOE, 'kaisetsu.js'), 'w', encoding='utf-8').write(
        '/* build_koe.py が台本から作るファイル（直すときは koe/tools/ の daihon/ と goku.txt） */\nwindow.KAISETSU={\n%s\n};\nwindow.GOKU=[\n%s\n];\n' % (body, ',\n'.join(map(js, words))))
    print('解説', len(units), '本　場面', len(texts), '　語句', len(words))

if __name__ == '__main__': main()
