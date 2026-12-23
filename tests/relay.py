"""Проверка посредника на ноутбуке (tools/alert-relay/relay.py): график света из кабинета и у Світлобота,
смена очереди, неверный пароль, замолчавший инвертор. Кабинет, Світлобот и Home Assistant подставные."""
import http.server,json,threading,time,subprocess,urllib.request,urllib.parse,os,sys,tempfile,datetime
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S={'cab':'ok','q':'4.3','logins':0,'frozen':False,'svb':'ok'}
today=time.strftime('%d.%m.%Y'); iso=time.strftime('%Y-%m-%d')
class M(http.server.BaseHTTPRequestHandler):
    def log_message(s,*a):pass
    def out(s,b,c=200,h={}):
        b=b if isinstance(b,bytes) else b.encode(); s.send_response(c)
        for k,v in h.items(): s.send_header(k,v)
        s.send_header('Content-Length',str(len(b)));s.end_headers();s.wfile.write(b)
    def do_GET(s):
        p=s.path
        if p.startswith('/svb/'):
            if S['svb']!='ok': return s.out('no',500)
            q=p[5:-5]; return s.out(json.dumps({'group':q,'days':[{'date':iso,'slots':[0]*12+[1]*2+[0]*10},{'date':'2099-01-01','slots':None}]}))
        if p.startswith('/api/states/'):
            e=p[12:]; t=datetime.datetime.now(datetime.timezone.utc)
            if S['frozen']: t-=datetime.timedelta(minutes=9)
            v={'battery_capacity_percent':'78','ac_output_active_power':'190','ac_output_voltage':'230.1','grid_voltage':'231'}
            st='on' if e.startswith('binary') else next((x for k,x in v.items() if e.endswith(k)),'1')
            if e.endswith('invertor_battery_voltage'): return s.out('{}',404)
            return s.out(json.dumps({'state':st,'last_updated':t.isoformat()}))
        if p=='/account_household':
            ok='sid=1' in (s.headers.get('Cookie') or '')
            if S['cab']=='wall': return s.out('<title>Just a moment...</title>',403)
            return s.out('<a href="account_household/view?a=777">' if ok else '<input name="password">')
        s.out('no',404)
    def do_POST(s):
        b=urllib.parse.parse_qs(s.rfile.read(int(s.headers['Content-Length'])).decode())
        if s.path.startswith('/registr'):
            S['logins']+=1
            if S['cab']=='wall': return s.out('<title>Just a moment...</title>',403)
            return s.out('ok',200,{'Set-Cookie':'sid=1; Path=/'} if b.get('password')==['p w&ї'] else {})
        if S['cab']=='wall': return s.out('<title>Just a moment...</title>',403)
        if S['cab']=='expired': S['cab']='ok'; return s.out('<html>login</html>')
        if 'sid=1' not in (s.headers.get('Cookie') or '') or b.get('a')!=['777']: return s.out('{}')
        if S['cab']=='empty': return s.out(json.dumps({'data':{'date_today':today,'no_data':True,'gpv_queue_list':[]}}))
        s.out(json.dumps({'data':{'cherga_n':S['q'],'date_today':today,'no_data':False,'lst_time_disc':[{'start_time':'07:00','end_time':'08:00'},{'start_time':'11:30','end_time':'12:00'},{'start_time':'20:00','end_time':'23:59'}],'dict_tom':{'cherga_n':S['q'],'date_today':'x','no_data':True,'lst_time_disc':[]}}}))
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8199),M); threading.Thread(target=srv.serve_forever,daemon=True).start()
d=tempfile.mkdtemp(); B='http://127.0.0.1:8198'
env=dict(os.environ,STATE_DIRECTORY=d,ESVITLO_URL='http://127.0.0.1:8199',SVITLOBOT_URL='http://127.0.0.1:8199/svb/',HA_URL='http://127.0.0.1:8199',RELAY_SOURCE='http://127.0.0.1:8199/none',POWER_EVERY='1',RELAY_EVERY='1',no_proxy='127.0.0.1')
os.environ['no_proxy']='127.0.0.1'
open(d+'/ha_token','w').write('x')
p=subprocess.Popen([sys.executable,ROOT+'/tools/alert-relay/relay.py','8198'],env=env,stdout=open(d+'/log','w'),stderr=subprocess.STDOUT)
get=lambda u:urllib.request.urlopen(B+u,timeout=5).read()
J=lambda:json.loads(get('/power.json'))
def post(u,**k): urllib.request.urlopen(B+u,urllib.parse.urlencode(k).encode(),timeout=5).read()
def ok(n,c,x=''): print('PASS' if c else 'FAIL',n,x)
day=lambda j:next(x['slots'] for x in j['days'] if x['date']==iso)
try:
    time.sleep(2.5)
    j=J(); ok('без кабинета: Світлобот 6.1',j['group']=='6.1' and j['source']=='Світлобот' and day(j)[12]==1)
    post('/queue',q='4,2'); time.sleep(1); ok('очередь вручную',J()['group']=='4.2')
    post('/esvitlo',login='u@x',password='bad'); time.sleep(2.2); n=S['logins']; ok('неверный пароль: одна попытка входа',n==1,n); ok('неверный пароль: график остаётся',J()['group']=='4.2'); ok('виден текст','не подошли' in get('/setup').decode())
    post('/esvitlo',login='u@x',password='p w&ї'); time.sleep(2); j=J(); ok('кабинет: очередь сама 4.3',j['group']=='4.3' and j['source']=='е‑Світло' and j['auto'])
    ok('часы из кабинета',day(j)==[0]*7+[1]+[0]*3+[3]+[0]*8+[1]*4,day(j)); ok('повторный вход не нужен',S['logins']==2,S['logins'])
    S['cab']='expired'; time.sleep(2.2); ok('истёкший вход: вошли заново',S['logins']==3 and J()['source']=='е‑Світло',S['logins'])
    S['q']='5.1'; time.sleep(2.2); ok('смена очереди сама',J()['group']=='5.1')
    S['cab']='empty'; time.sleep(2.2); j=J(); ok('кабинет без очереди: часы Світлобота и пометка',j['group']=='5.1' and j['source']=='Світлобот' and j['note'])
    S['cab']='wall'; time.sleep(2.2); j=J(); ok('проверка браузера: запасной источник',j['source']=='Світлобот' and 'проверку' in get('/').decode())
    S['svb']='no'; time.sleep(2.2); ok('всё упало: последний график жив',J()['group']=='5.1')
    ok('права файла',oct(os.stat(d+'/esvitlo').st_mode)[-3:]=='600'); ok('пароля нет на страницах','p w' not in get('/setup').decode()+get('/').decode()); ok('пароля нет в журнале','p w' not in open(d+'/log').read())
    ok('png',get('/power.png')[:4]==b'\x89PNG'); post('/token',t='zzz'); ok('ключ HA',open(d+'/ha_token').read()=='zzz')
    time.sleep(1.5); i=json.loads(get('/inv.json')); ok('инвертор живой',i['fresh'] and i['pct']==78,i)
    S['frozen']=True; time.sleep(2.5); i=json.loads(get('/inv.json')); ok('инвертор молчит',not i['fresh'] and i['pct'] is None and i['err']=='инвертор не отвечает',i)
finally: p.kill()
