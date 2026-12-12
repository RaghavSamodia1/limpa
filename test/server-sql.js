// Runs the server rules (supabase/migrations) against a throwaway local Postgres and checks them with test/sql/server.sql.
// Needs Postgres 16 binaries (initdb, pg_ctl, psql). Usage: node test/server-sql.js
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const root = path.resolve(__dirname, '..');
const bin = ['/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/17/bin', '/opt/homebrew/bin', '/usr/local/bin'].find((d) => fs.existsSync(path.join(d, 'initdb')));
if (!bin) { console.log('SKIP: no Postgres binaries found'); process.exit(0); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'limpa-pg-')), data = path.join(dir, 'data'), port = String(54000 + Math.floor(Math.random() * 900));
const asPg = process.getuid && process.getuid() === 0;           // Postgres refuses to run as root: use the postgres user
const run = (cmd, args, opt = {}) => {
  const full = path.join(bin, cmd);
  return asPg ? execFileSync('runuser', ['-u', 'postgres', '--', full, ...args], opt) : execFileSync(full, args, opt);
};
if (asPg) execFileSync('chown', ['-R', 'postgres', dir]);
let code = 1;
try {
  run('initdb', ['-D', data, '-A', 'trust', '-U', 'postgres'], { stdio: 'ignore' });
  run('pg_ctl', ['-D', data, '-o', `-p ${port} -k ${dir} -c listen_addresses=''`, '-w', 'start'], { stdio: 'ignore' });
  const psql = (file) => {
    const args = ['-h', dir, '-p', port, '-U', 'postgres', '-d', 'postgres', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', file];
    const r = asPg ? spawnSync('runuser', ['-u', 'postgres', '--', path.join(bin, 'psql'), ...args], { encoding: 'utf8' })
                   : spawnSync(path.join(bin, 'psql'), args, { encoding: 'utf8' });
    return r;
  };
  const files = [path.join(root, 'test/sql/supabase-shim.sql'),
    ...fs.readdirSync(path.join(root, 'supabase/migrations')).sort().map((f) => path.join(root, 'supabase/migrations', f)),
    path.join(root, 'test/sql/server.sql')];
  for (const f of files) {
    const copy = path.join(dir, path.basename(f)); fs.copyFileSync(f, copy); if (asPg) execFileSync('chown', ['postgres', copy]);
    const r = psql(copy);
    const lines = (r.stderr + r.stdout).split('\n').filter((l) => /PASS|FAIL|ERROR|ALL SERVER/.test(l)).map((l) => l.replace(/^.*NOTICE:\s*/, '').replace(/^psql:[^ ]+ /, ''));
    if (lines.length) console.log(lines.join('\n'));
    if (r.status !== 0) { console.log(`FAILED in ${path.basename(f)}`); throw new Error('sql'); }
  }
  code = 0;
} catch (e) { if (e.message !== 'sql') console.log(e.message); }
finally { try { run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop'], { stdio: 'ignore' }); } catch (e) {} fs.rmSync(dir, { recursive: true, force: true }); }
process.exit(code);
