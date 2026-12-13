// The newest email to ${EMAIL} that carries a ${PAGE} link, from the local stack's Mailpit (its
// API on localhost:8025), as the app's own link: https://wayfare.app/<page>#token=… (K22).
// Locally the emails point at identity's WEB_URL, so the token is lifted and the link rebuilt.
const MAILPIT = 'http://localhost:8025/api/v1';
// The email is sent after the request that asks for it answers, so it is looked for until a
// deadline. Maestro's scripts cannot sleep: each look is one search, read only when it is new.
const DEADLINE_MS = 15000;
const pattern = new RegExp('/' + PAGE + '#token=([A-Za-z0-9_%.~-]+)');
const read = {};
let link = null;
const start = Date.now();
while (link === null && Date.now() - start < DEADLINE_MS) {
  const search = json(
    http.get(MAILPIT + '/search?limit=20&query=' + encodeURIComponent('to:' + EMAIL)).body,
  );
  for (const message of search.messages) {
    if (read[message.ID]) continue;
    read[message.ID] = true;
    const match = pattern.exec(json(http.get(MAILPIT + '/message/' + message.ID).body).Text);
    if (match !== null) {
      link = 'https://wayfare.app/' + PAGE + '#token=' + match[1];
      break;
    }
  }
}
if (link === null) {
  throw new Error(
    'No email to ' +
      EMAIL +
      ' with a /' +
      PAGE +
      '#token= link reached Mailpit within ' +
      DEADLINE_MS / 1000 +
      ' s (' +
      Object.keys(read).length +
      ' other emails to it)',
  );
}
output.link = link;
