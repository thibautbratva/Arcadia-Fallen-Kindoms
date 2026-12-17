'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const SLOTS = new Map([['fk-1', 30001], ['fk-2', 30002]]);
const TARGETS = new Map([
  ['1.7.10', { java: 25, series: '25', via: true, client: '1.7.10' }],
  ['1.8.9', { java: 8, series: '1.8', via: false, client: '1.8.9' }],
]);
const HOME = 'C:/MinecraftFK';
const BACKEND = 'pandaspigot-227.jar';
const VIA = ['ViaVersion-5.13.0.jar', 'ViaBackwards-5.13.0.jar', 'ViaRewind-4.2.1.jar'];

function plan(slot, version) {
  const port = SLOTS.get(slot);
  const target = TARGETS.get(version);
  if (!port) throw new RangeError('Slot non pris en charge');
  if (!target) throw new RangeError('Version legacy non prise en charge');
  const staged = [BACKEND, ...(target.via ? VIA : [])];
  return {
    slot, version, backend: '1.8.8', nativeClient: target.client,
    bind: '127.0.0.1:' + port, javaMajor: target.java,
    staged,
    args: ['-Xms512M', '-Xmx2560M', '-jar', 'server.jar', 'nogui'],
    props: [
      'server-ip=127.0.0.1', 'server-port=' + port, 'online-mode=false',
      'enable-rcon=false', 'enable-query=false', 'white-list=true', 'max-players=24',
    ].join('\n') + '\n',
    spigot: 'settings:\n  bungeecord: true\n',
    readyToStart: false,
    preflight: ['Garde BungeeGuard compatible chargée et connexion sans jeton refusée',
      'Accord EULA consigné dans le répertoire jetable de test',
      'Test d’un vrai client prévu et contrôle des limites mémoire'],
  };
}
function selftest() {
  let count = 0;
  for (const [slot, port] of SLOTS) for (const [version, spec] of TARGETS) {
    const p = plan(slot, version);
    assert.equal(p.bind, '127.0.0.1:' + port);
    assert.match(p.props, /^server-ip=127\.0\.0\.1$/m);
    assert.match(p.props, /^enable-rcon=false$/m);
    assert.match(p.props, /^enable-query=false$/m);
    assert.match(p.props, new RegExp('^server-port=' + port + '$', 'm'));
    assert.equal(p.javaMajor, spec.java);
    assert.equal(p.staged.length, spec.via ? 4 : 1);
    assert.equal(p.readyToStart, false);
    for (const jar of p.staged) {
      const file = path.join(HOME, 'downloads', jar);
      const fd = fs.openSync(file, 'r');
      try {
        const h = Buffer.alloc(4);
        assert.equal(fs.readSync(fd, h, 0, 4, 0), 4);
        assert.equal(h.toString('hex'), '504b0304');
      } finally { fs.closeSync(fd); }
    }
    count++;
  }
  assert.throws(() => plan('fk-3', '1.8.9'), RangeError);
  assert.throws(() => plan('fk-1', '26.3'), RangeError);
  console.log(count + ' plans isolés validés, 2 entrées rejetées, archives ZIP/JAR locales présentes. Aucun serveur lancé.');
}
if (require.main === module) {
  if (process.argv[2] === '--selftest') selftest();
  else console.log(JSON.stringify(plan(process.argv[2], process.argv[3]), null, 2));
}
module.exports = { plan };
