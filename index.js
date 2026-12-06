'use strict';

const padManager = require('ep_etherpad-lite/node/db/PadManager');
const exporthtml = require('ep_etherpad-lite/node/utils/ExportHtml');
const db = require('ep_etherpad-lite/node/db/DB');
const hasPadAccess = require('ep_etherpad-lite/node/padaccess');

const escapeAttr = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// The page is pad content rendered as HTML. It never needs script, so a
// strict CSP stops any markup that slips through export from running.
const CSP = [
  "default-src 'none'",
  'img-src * data:',
  "style-src 'unsafe-inline'",
  'font-src * data:',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

exports.expressServer = (hookName, args, cb) => {
  // Express 5 / path-to-regexp v6 rejects `:padId(*)`. Use a regex
  // route and copy the unnamed capture into req.params.padId.
  args.app.get(/^\/public\/(.+)$/, async (req, res) => {
    req.params.padId = req.params[0];
    const padId = req.params.padId.replace(/\.\./g, '').split('?')[0];

    if (!padManager.isValidPadId(padId)) return res.status(404).send('404 - Not Found');
    // Same per-pad access check as core's /p/:pad/export route.
    req.params.pad = padId;
    if (!await hasPadAccess(req, res)) return;
    // Don't create pads as a side effect of viewing them.
    if (!await padManager.doesPadExists(padId)) return res.status(404).send('404 - Not Found');

    const pad = await padManager.getPad(padId);
    let html = await exporthtml.getPadHTMLDocument(padId);
    const meta = await db.getSub(`pad:${padId}:revs:${pad.head}`, ['meta']);

    const link = `/p/${encodeURIComponent(padId)}`;
    html += `<p><a title='Edit this pad' href='${escapeAttr(link)}'>Link to the Pad</a></p>`;

    res.setHeader('Content-Security-Policy', CSP);
    res.setHeader('Last-Modified', (new Date(meta.timestamp)).toUTCString());
    res.send(html);
  });
  cb();
};
