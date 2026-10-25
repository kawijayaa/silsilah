import { expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const available =
  process.getuid?.() !== 0 &&
  ['initdb', 'pg_ctl', 'psql'].every(
    (binary) => spawnSync(binary, ['--version'], { stdio: 'ignore' }).status === 0,
  );

// Optional integration test: creates and destroys its own local PostgreSQL
// cluster. Never uses a configured database, credentials, or existing records.
it.skipIf(!available)(
  'enforces atomic shared budgets and private RPC permissions in PostgreSQL',
  async () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'silsilah-limiter-pg-'));
    const data = path.join(directory, 'db');
    let started = false;
    const options = { encoding: 'utf8' as const, timeout: 20_000 };
    const args = [
      '-h',
      directory,
      '-d',
      'postgres',
      '-X',
      '-q',
      '-t',
      '-A',
      '-v',
      'ON_ERROR_STOP=1',
    ];
    const sql = (statement: string) =>
      execFileSync('psql', [...args, '-c', statement], options).trim();
    try {
      execFileSync('initdb', ['-D', data, '-A', 'trust', '--no-locale'], options);
      execFileSync(
        'pg_ctl',
        [
          '-D',
          data,
          '-l',
          path.join(directory, 'postgres.log'),
          '-o',
          `-k ${directory} -h ''`,
          '-w',
          'start',
        ],
        options,
      );
      started = true;
      sql('create role anon; create role authenticated; create role service_role bypassrls;');
      const migration = readFileSync(
        path.join(process.cwd(), 'supabase/login-rate-limits.sql'),
        'utf8',
      );
      sql(migration);
      sql(migration);
      const ip = 'a'.repeat(64),
        account = 'b'.repeat(64);
      const query = (client: string = ip) =>
        `set role service_role; select public.reserve_family_login(array['${client}','${account}'], array[10,20]);`;
      const execute = promisify(execFile);
      const results = await Promise.all(
        Array.from({ length: 40 }, async () => {
          const result = await execute('psql', [...args, '-c', query()], options);
          return JSON.parse(result.stdout);
        }),
      );
      expect(results.filter((result) => result.retryAfter === 0)).toHaveLength(10);
      expect(results.filter((result) => result.retryAfter > 0)).toHaveLength(30);
      const receipt = results.find((result) => result.retryAfter === 0).receipt;
      sql(
        `set role service_role; select public.release_family_login('${JSON.stringify(receipt)}'::jsonb);`,
      );
      expect(JSON.parse(sql(query())).retryAfter).toBe(0);
      expect(JSON.parse(sql(query())).retryAfter).toBeGreaterThan(0);

      sql('truncate public.family_login_limits;');
      for (let i = 0; i < 20; i++) {
        expect(JSON.parse(sql(query((i + 100).toString(16).padStart(64, '0')))).retryAfter).toBe(0);
      }
      expect(JSON.parse(sql(query())).retryAfter).toBeGreaterThan(0);
      sql('truncate public.family_login_limits;');
      const staleReceipt = JSON.parse(sql(query())).receipt;
      sql('update public.family_login_limits set expires = 1;');
      expect(JSON.parse(sql(query())).retryAfter).toBe(0);
      sql(
        `set role service_role; select public.release_family_login('${JSON.stringify(staleReceipt)}'::jsonb);`,
      );
      expect(sql(`select attempts from public.family_login_limits where key = '${ip}';`)).toBe('1');

      for (const role of ['anon', 'authenticated']) {
        expect(
          sql(`select has_table_privilege('${role}', 'public.family_login_limits', 'select');`),
        ).toBe('f');
        expect(
          sql(
            `select has_function_privilege('${role}', 'public.reserve_family_login(text[],integer[])', 'execute');`,
          ),
        ).toBe('f');
        expect(
          sql(
            `select has_function_privilege('${role}', 'public.release_family_login(jsonb)', 'execute');`,
          ),
        ).toBe('f');
      }
    } finally {
      if (started) execFileSync('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop'], options);
      rmSync(directory, { recursive: true, force: true });
    }
  },
  30_000,
);
