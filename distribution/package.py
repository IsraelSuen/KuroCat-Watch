"""Assemble the Windows GNU build in a fresh staging directory. Run after cargo build."""
from pathlib import Path
import hashlib, os, re, shutil, subprocess, sys, tempfile, tomllib, zipfile

ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'distribution'
OUT=Path(sys.argv[1]).resolve()
OUT.mkdir(exist_ok=True,parents=True)
TARGET='x86_64-pc-windows-gnu'
EXE=ROOT/'src-tauri'/'target'/TARGET/'release'/'KuroCat.exe'
registry=Path(os.getenv('CARGO_HOME',Path.home()/'.cargo'))/'registry'/'src'

def notices():
    docs=['KuroCat Watch | Third-party notices', 'Microsoft WebView2Loader.dll 1.0.3800.47']
    for file in [DIST/'WebView2-LICENSE.txt', DIST/'WebView2-NOTICE.txt',
                 ROOT/'node_modules'/'three'/'LICENSE',ROOT/'node_modules'/'@tauri-apps'/'api'/'LICENSE-MIT']:
        docs.extend([file.parent.name+' / '+file.name,file.read_text()])
    deps=subprocess.check_output(['cargo','tree','--target',TARGET,'-e','normal','--prefix','none','--locked'],cwd=ROOT/'src-tauri',text=True)
    for name,version in sorted(set(re.findall(r'^([\w-]+) v([^\s]+)',deps,re.M))):
        if name=='kuro-cat-pet':continue
        loc=next(registry.glob('*/'+name+'-'+version))
        meta=tomllib.loads((loc/'Cargo.toml').read_text())['package']
        docs.extend(['---- '+name+' '+version+' ----',meta.get('license',''),meta.get('repository','')])
        for file in sorted(loc.iterdir()):
            if file.is_file() and file.name.lower().startswith(('license','licence','notice','copying','copyright')):
                docs.append(file.read_text(errors='replace'))
    return '\n\n'.join(docs)

def crlf(text):
    return text.replace('\r\n','\n').replace('\n','\r\n').encode('utf-8-sig')

with tempfile.TemporaryDirectory() as temp:
    payload=Path(temp)
    loader=next(registry.glob('*/webview2-com-sys-0.39.1/x64/WebView2Loader.dll'))
    assert hashlib.sha256(loader.read_bytes()).hexdigest()=='86545b66cdb0603bc26b626fb9ad610cb6e71f28d468f5ea66df23b03dda96d5'
    exe=EXE.read_bytes()
    assert b'market_data' in exe and b'web.ifzq.gtimg.cn' in exe and b'/appstock/app/minute/query' in exe
    for html in ('index','menu'):
        js=re.search(r'/assets/([a-zA-Z0-9_-]+\.js)',(ROOT/'dist'/(html+'.html')).read_text())[1]
        assert js.encode() in exe,'rebuild after frontend changes'
    shutil.copyfile(EXE,payload/'KuroCat-Watch.exe')
    shutil.copyfile(loader,payload/'WebView2Loader.dll')
    shutil.copyfile(ROOT/'LICENSE',payload/'LICENSE.txt')
    (payload/'ReadMe.txt').write_bytes(crlf((DIST/'ReadMe.txt').read_text()))
    (payload/'ThirdPartyNotices.txt').write_bytes(crlf(notices()))
    with zipfile.ZipFile(OUT/'KuroCat-Watch-Portable-x64.zip','w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for f in sorted(payload.iterdir()):z.write(f,'KuroCat-Watch/'+f.name)
    subprocess.run(['makensis','-V3','-INPUTCHARSET','UTF8',f'-DOUTDIR={OUT}',f'-DPAYLOAD={payload}','setup.nsi'],cwd=DIST,check=True)
