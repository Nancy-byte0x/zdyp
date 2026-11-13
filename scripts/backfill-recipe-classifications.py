"""Backfill existing prefixed records using an authenticated CloudBase CLI."""
import argparse
import json
import subprocess
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--env', required=True)
parser.add_argument('--node', required=True)
parser.add_argument('--cli', required=True)
parser.add_argument('--apply', action='store_true')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]

def normalize(value):
    if isinstance(value, list):
        return [normalize(item) for item in value]
    if isinstance(value, dict):
        if len(value) == 1:
            for key in ('$numberInt', '$numberLong', '$numberDouble'):
                if key in value:
                    return float(value[key]) if key == '$numberDouble' else int(value[key])
        return {key: normalize(item) for key, item in value.items()}
    return value

def execute(commands):
    result = subprocess.run([args.node, args.cli, 'db', 'nosql', 'execute', '-e', args.env,
                             '--command', json.dumps(commands), '--json'], capture_output=True, text=True)
    response = normalize(json.loads(result.stdout))
    if result.returncode or response.get('error'):
        raise RuntimeError(str(response.get('error', 'Cloud operation failed')))
    return response['data']['results']

def command(table, kind, body):
    return {'TableName': table, 'CommandType': kind, 'Command': json.dumps(body)}

for table in ['zdyp_kitchens', 'zdyp_public_recipes']:
    after = ''
    total = 0
    while True:
        rows = execute([command(table, 'QUERY', {'find': table, 'filter': {'_id': {'$gt': after}},
                         'sort': {'_id': 1}, 'limit': 20})])[0]
        if not rows:
            break
        updates = []
        for row in rows:
            recipes = row.get('state', {}).get('recipes') if table == 'zdyp_kitchens' else [row['recipe']]
            if recipes is None:
                continue
            transform = subprocess.run([args.node, '-e',
                'const c=require(process.argv[1]);let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>process.stdout.write(JSON.stringify(JSON.parse(s).map(c.decorate))));',
                str(root/'cloudfunctions/kitchen/recipe-classification.js')], input=json.dumps(recipes), capture_output=True, text=True, check=True)
            decorated = json.loads(transform.stdout)
            field = 'state.recipes' if table == 'zdyp_kitchens' else 'recipe'
            original = recipes if table == 'zdyp_kitchens' else row['recipe']
            value = decorated if table == 'zdyp_kitchens' else decorated[0]
            if value == original:
                continue
            updates.append({'q': {'_id': row['_id'], field: original}, 'u': {'$set': {field: value}}})
        if updates and args.apply:
            result = execute([command(table, 'UPDATE', {'update': table, 'updates': updates})])[0]
            result = result[0] if isinstance(result, list) else result
            if result.get('writeErrors') or result.get('n') != len(updates):
                raise RuntimeError('Concurrent change or update failure; rerun backfill')
        total += len(updates)
        after = rows[-1]['_id']
    print(table, 'updated' if args.apply else 'pending', total)

if args.apply:
    specs = json.loads((root/'deployment/recipe-filter-indexes.json').read_text())
    execute([command(table, 'COMMAND', {'createIndexes': table, 'indexes': indexes})
             for table, indexes in specs.items()])
    print('Filter indexes ensured')
