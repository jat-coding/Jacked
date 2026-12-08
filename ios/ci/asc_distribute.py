#!/usr/bin/env python3
"""Wait for an uploaded TestFlight build to finish processing, add it to the external group
'Jacked Testers', and submit it to Beta App Review. Idempotent (safe to re-run).

Usage: asc_distribute.py BUILD_NUMBER [--dry-run]   (dry-run = read-only, no group/review writes)
Env:   ASC_KEY_ID, ASC_ISSUER_ID, KEY_PATH (.p8 file), optional WAIT_MINUTES (default 50)
"""
import json, os, sys, time, urllib.request, urllib.error
import jwt  # pip install pyjwt cryptography

BUNDLE = 'com.inclineinstitute.jacked'
GROUP = 'Jacked Testers'
API = 'https://api.appstoreconnect.apple.com'
KEY_ID, ISSUER, KEY_PATH = os.environ['ASC_KEY_ID'], os.environ['ASC_ISSUER_ID'], os.environ['KEY_PATH']
_tok = [0, '']


def token():
    if time.time() > _tok[0] - 60:
        now = int(time.time())
        _tok[:] = [now + 1100, jwt.encode({'iss': ISSUER, 'iat': now, 'exp': now + 1100, 'aud': 'appstoreconnect-v1'},
                                          open(KEY_PATH).read(), algorithm='ES256', headers={'kid': KEY_ID, 'typ': 'JWT'})]
    return _tok[1]


def call(method, path, body=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read() or b'null')
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw or b'null')
        except ValueError:
            return e.code, {'raw': raw[:300].decode('utf8', 'replace')}


def fail(msg):
    print('::error::' + msg)
    sys.exit(1)


def need(status, payload, what, ok=(200,)):
    if status in ok:
        return payload
    if status == 403:
        fail(f'{what}: HTTP 403, the ASC API key lacks permission (needs App Manager or Admin role). {json.dumps(payload)[:300]}')
    fail(f'{what}: HTTP {status} {json.dumps(payload)[:400]}')


def main():
    if len(sys.argv) < 2:
        fail('usage: asc_distribute.py BUILD_NUMBER [--dry-run]')
    build_no, dry = sys.argv[1], '--dry-run' in sys.argv
    wait = float(os.environ.get('WAIT_MINUTES', '50'))
    s, p = call('GET', f'/v1/apps?filter[bundleId]={BUNDLE}')
    apps = need(s, p, 'find app')['data']
    if not apps:
        fail('app not found for ' + BUNDLE)
    app = apps[0]['id']
    s, p = call('GET', f'/v1/apps/{app}/betaGroups?limit=50')
    groups = [g for g in need(s, p, 'list beta groups')['data'] if g['attributes']['name'] == GROUP]
    if not groups:
        fail(f'external group {GROUP!r} not found')
    gid = groups[0]['id']

    deadline = time.time() + wait * 60
    build = None
    while True:
        s, p = call('GET', f'/v1/builds?filter[app]={app}&filter[version]={build_no}&limit=5')
        data = need(s, p, 'find build')['data']
        if data:
            build = data[0]
            state = build['attributes']['processingState']
            if state == 'VALID':
                break
            if state in ('FAILED', 'INVALID'):
                fail(f'build {build_no} processing ended as {state}')
            print(f'build {build_no} processing: {state}')
        else:
            print(f'build {build_no} not visible yet')
        if time.time() > deadline:
            fail(f'build {build_no} not VALID after {wait:.0f} minutes')
        time.sleep(30)
    bid = build['id']
    print(f'build {build_no} is VALID (id {bid})')

    # already in the group?
    s, p = call('GET', f'/v1/betaGroups/{gid}/builds?limit=200')
    in_group = any(b['id'] == bid for b in need(s, p, 'check group membership')['data'])
    s, p = call('GET', f'/v1/builds/{bid}/buildBetaDetail')
    detail = need(s, p, 'read build beta detail')['data']['attributes']
    s, p = call('GET', f'/v1/builds/{bid}/betaAppReviewSubmission')
    sub = (need(s, p, 'read review submission')['data'] or {}).get('attributes', {}).get('betaReviewState')
    print(f'group member={in_group} externalState={detail.get("externalBuildState")} reviewSubmission={sub}')
    if dry:
        print('dry-run: no changes made')
        return

    if not in_group:
        s, p = call('POST', f'/v1/betaGroups/{gid}/relationships/builds', {'data': [{'type': 'builds', 'id': bid}]})
        need(s, p, 'add build to group', ok=(200, 204))
        print('added to group')
    if sub is None:
        s, p = call('POST', '/v1/betaAppReviewSubmissions', {'data': {'type': 'betaAppReviewSubmissions', 'relationships': {
            'build': {'data': {'type': 'builds', 'id': bid}}}}})
        if s == 409:
            print('review submission not needed or already pending: ' + json.dumps(p)[:300])
        else:
            need(s, p, 'submit for beta review', ok=(200, 201))
            print('submitted for Beta App Review')
    else:
        print('review already submitted')
    s, p = call('GET', f'/v1/builds/{bid}/buildBetaDetail')
    print('final external state:', need(s, p, 'final read')['data']['attributes'].get('externalBuildState'))


main()
