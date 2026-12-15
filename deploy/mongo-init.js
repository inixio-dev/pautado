// SPDX-License-Identifier: AGPL-3.0-only
try {
  rs.status();
} catch {
  rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: 'mongo:27017' }] });
}
const status = db.hello();
if (status.isWritablePrimary) {
  const app = db.getSiblingDB('pautado');
  const user = process.env.MONGO_APP_USER;
  const password = process.env.MONGO_APP_PASSWORD;
  if (!app.getUser(user)) {
    app.createUser({ user, pwd: password, roles: [{ role: 'readWrite', db: 'pautado' }] });
  }
}
quit(status.isWritablePrimary ? 0 : 1);
