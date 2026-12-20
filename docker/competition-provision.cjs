// Run as the app's node user with the public edge stopped. Keep stdout private.
const { randomBytes } = require('node:crypto');
const { loadAuthConfig } = require('/workspace/DATA/server/auth/config');
const { createAuthService } = require('/workspace/DATA/server/auth/service');
const { openDatabase } = require('/workspace/DATA/server/database/connection');

async function provision() {
  const config = loadAuthConfig();
  if (!config.production || config.registrationEnabled || config.allowHttpLocal) {
    throw new Error('Provisioning requires the closed-registration production configuration.');
  }

  const username = `judge-${randomBytes(5).toString('hex')}`;
  const password = randomBytes(24).toString('base64url');
  const db = openDatabase({ fileMustExist: true, migrate: false });
  try {
    const auth = createAuthService({ db, config });
    await auth.ready;
    const { preToken, csrfToken } = auth.bootstrap(null, null);
    const proof = auth.csrfProof(null, preToken, csrfToken);
    await auth.register({ username, password, email: `${username}@example.invalid`, displayName: 'Competition Judge' }, proof);
    process.stdout.write(`${JSON.stringify({ username, password })}\n`);
  } finally {
    db.close();
  }
}

provision().catch((error) => {
  process.stderr.write(`Account provisioning failed (${error.code || error.name}).\n`);
  process.exitCode = 1;
});
