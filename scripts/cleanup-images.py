"""Production recipe images only. Run weekly with TCB_CLI (executable path) and optionally TCB_NODE.
A first scan records candidates only. --apply rechecks references and requires 7 days between sightings.
Run deletion during a write-free maintenance window (--maintenance); ordinary scans never delete."""
import argparse, datetime as dt, json, os, pathlib, re, subprocess, time
env = None
prefix = 'zdyp/'
allowed = re.compile(r'^zdyp/(?:covers/[a-f0-9]{64}/[a-zA-Z0-9-]+\.(?:jpeg|jpg|png|webp)|thumbs/[a-f0-9]{64}\.jpg)$')
def cli(*args):
    result = subprocess.run([os.environ.get('TCB_NODE','node'),os.environ['TCB_CLI'],*args,'-e',env,'--json'],capture_output=True,text=True,check=True)
    return json.loads(result.stdout)['data']
def references():
    refs=set()
    def visit(o):
        if isinstance(o,dict):
            for v in o.values(): visit(v)
        elif isinstance(o,list):
            for v in o: visit(v)
        elif isinstance(o,str) and o.startswith('cloud://'):
            key=o.split('/',3)[-1]
            if allowed.fullmatch(key): refs.add(key)
    for t in ('zdyp_kitchens','zdyp_public_recipes','zdyp_recipe_comments','zdyp_foods','zdyp_recipe_tags'):
        last=None
        while True:
            query={'find':t,'sort':{'_id':1},'limit':20}
            if last is not None: query['filter']={'_id':{'$gt':last}}
            packet=[{'TableName':t,'CommandType':'QUERY','Command':json.dumps(query)}]
            rows=cli('db','nosql','execute','--command',json.dumps(packet))['results'][0]
            if not isinstance(rows,list): raise ValueError('invalid database page')
            if not rows: break
            visit([r for r in rows if r.get("recordType") not in ("review_photo","photo_copy","media_review")])
            nxt=rows[-1]['_id']
            if not isinstance(nxt,str) or (last and nxt<=last): raise ValueError('invalid cursor')
            last=nxt
    return refs
def files():
    result={}
    for folder in ['covers/','thumbs/']:
        for f in cli('storage','list',prefix+folder):
            if allowed.fullmatch(f['key']):
                result[f['key']]=(f['eTag'],dt.datetime.fromisoformat(f['lastModified'].replace('Z','+00:00')).timestamp())
    return result
def main():
    parser=argparse.ArgumentParser();parser.add_argument('manifest',type=pathlib.Path);parser.add_argument('--env',required=True);parser.add_argument('--confirm-env');parser.add_argument('--apply',action='store_true');parser.add_argument('--maintenance',action='store_true');a=parser.parse_args()
    global env
    env=a.env
    if a.apply and a.confirm_env != env: parser.error('--confirm-env must match --env for deletion')
    if a.apply and not a.maintenance: parser.error('deletion requires paused writes')
    now=time.time();week=7*86400
    objects=files();refs=references()
    old=json.loads(a.manifest.read_text()) if a.manifest.exists() else {}
    candidates={};removed=0
    for key,(etag,modified) in objects.items():
        if key in refs or now-modified<week: continue
        rec=old.get(key,{})
        first=rec.get('first',now) if rec.get('etag')==etag else now
        if a.apply and now-first>=week and key not in references() and files().get(key)==(etag,modified):
            cli('storage','rm',key,'--force');removed+=1
        else: candidates[key]={'first':first,'etag':etag}
    tmp=a.manifest.with_suffix('.new');tmp.write_text(json.dumps(candidates));os.chmod(tmp,0o600);tmp.replace(a.manifest)
    print(json.dumps({'objects':len(objects),'referencedObjects':len(objects.keys() & refs),'candidates':len(candidates),'deleted':removed}))
if __name__=='__main__':main()
