'use strict';

import {init, generateJWTToken} from 'ep_etherpad-lite/tests/backend/common';
import {randomString} from 'ep_etherpad-lite/static/js/pad_utils';

const padManager = require('ep_etherpad-lite/node/db/PadManager');

let agent: any;

const api = async (path: string) => {
  const res = await agent.get(`/api/1/${path}`)
      .set('Authorization', await generateJWTToken())
      .expect(200);
  if (res.body.code !== 0) throw new Error(`${path}: ${JSON.stringify(res.body)}`);
  return res.body.data;
};

describe('ep_public_view /public/:padId', function () {
  before(async function () { agent = await init(); });

  it('renders an existing pad with a link back to it', async function () {
    const padID = `pub_${randomString(8)}`;
    await padManager.getPad(padID, 'public hello\n');
    const res = await agent.get(`/public/${padID}`).expect(200);
    if (!res.text.includes('public hello')) throw new Error(res.text);
    if (!res.text.includes(`href='/p/${padID}'`)) throw new Error(res.text);
    const csp = res.headers['content-security-policy'] || '';
    if (!/default-src 'none'/.test(csp) || /script-src/.test(csp)) {
      throw new Error(`unexpected CSP: ${csp}`);
    }
  });

  it('escapes the pad id in the edit link', async function () {
    const padID = `x'><svg onload=alert(1)>${randomString(4)}`;
    await padManager.getPad(padID, 'x\n');
    const res = await agent.get(`/public/${encodeURIComponent(padID)}`).expect(200);
    if (res.text.includes('<svg onload')) throw new Error(`pad id not escaped: ${res.text}`);
    if (res.text.includes("href='/p/x'>")) throw new Error(`href broken out: ${res.text}`);
  });

  it('returns 404 for a pad that does not exist, without creating it', async function () {
    const padID = `nopad_${randomString(8)}`;
    await agent.get(`/public/${padID}`).expect(404);
    if (await padManager.doesPadExists(padID)) throw new Error('pad was created');
  });

  it('enforces pad access for group pads', async function () {
    const {groupID} = await api('createGroup');
    const {padID} = await api(`createGroupPad?groupID=${groupID}&padName=secret&text=secret%20text`);
    const res = await agent.get(`/public/${encodeURIComponent(padID)}`);
    if (res.status !== 403) throw new Error(`expected 403, got ${res.status}: ${res.text}`);
    if (res.text.includes('secret text')) throw new Error('group pad content leaked');
  });
});
