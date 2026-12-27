// Re-encodes base64 PNG/JPEG images stored inside text columns as WebP (smaller rows).
// Looks at every long text column, so it also finds images inside JSON text. Run from the project folder:
//   node "changed database script/convert-stored-images-to-webp.cjs"                              (dry run: changes nothing, prints what it would save)
//   node "changed database script/convert-stored-images-to-webp.cjs" --apply --database <name>    (writes; take a backup first)
// Safe to run again: WebP images are skipped, and an image is only replaced when WebP is smaller.
// A row is updated only if it did not change since it was read. The audit log is never touched.
require('dotenv').config({ quiet: true });
const sql = require('mssql');
const sharp = require('sharp');

const IMAGE = /data:image\/(?:png|jpe?g);base64,[A-Za-z0-9+/]+=*/g;
const SKIP_TABLES = new Set(['AuditLog']);

// Returns the text with every PNG/JPEG data URL replaced by a smaller WebP one (when it decodes and is smaller).
async function convertDataUrls(text, quality = 82) {
  let out = '',
    last = 0,
    saved = 0,
    count = 0;
  for (const match of text.matchAll(IMAGE)) {
    const original = match[0];
    const bytes = Buffer.from(original.slice(original.indexOf(',') + 1), 'base64');
    let webp;
    try {
      webp = await sharp(bytes).webp({ quality }).toBuffer();
    } catch {
      continue;
    }
    const replacement = `data:image/webp;base64,${webp.toString('base64')}`;
    if (replacement.length >= original.length) continue;
    out += text.slice(last, match.index) + replacement;
    last = match.index + original.length;
    saved += original.length - replacement.length;
    count += 1;
  }
  return { text: out + text.slice(last), saved, count };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const { sqlConfig } = require('../database/config');
  const config = sqlConfig();
  if (apply) {
    const expected = process.argv[process.argv.indexOf('--database') + 1];
    if (!process.argv.includes('--database') || expected !== config.database)
      throw new Error('With --apply, give --database <name> and it must match the configured database.');
  }
  const pool = await new sql.ConnectionPool(config).connect();
  console.log(`${apply ? 'APPLY' : 'DRY RUN'} on database ${config.database}`);
  try {
    const columns = (
      await pool.request().query(`SELECT c.TABLE_SCHEMA s, c.TABLE_NAME t, c.COLUMN_NAME c FROM INFORMATION_SCHEMA.COLUMNS c
      JOIN INFORMATION_SCHEMA.TABLES x ON x.TABLE_SCHEMA = c.TABLE_SCHEMA AND x.TABLE_NAME = c.TABLE_NAME AND x.TABLE_TYPE = 'BASE TABLE'
      WHERE c.DATA_TYPE IN ('nvarchar', 'varchar') AND (c.CHARACTER_MAXIMUM_LENGTH = -1 OR c.CHARACTER_MAXIMUM_LENGTH >= 1000)`)
    ).recordset;
    let rows = 0,
      images = 0,
      saved = 0;
    for (const { s, t, c } of columns) {
      if (SKIP_TABLES.has(t)) continue;
      const keys = (
        await pool.request().input('s', s).input('t', t).query(`SELECT k.COLUMN_NAME n FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
        JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE k ON k.CONSTRAINT_NAME = tc.CONSTRAINT_NAME AND k.TABLE_SCHEMA = tc.TABLE_SCHEMA
        WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY' AND tc.TABLE_SCHEMA = @s AND tc.TABLE_NAME = @t ORDER BY k.ORDINAL_POSITION`)
      ).recordset.map(r => r.n);
      const table = `[${s}].[${t}]`,
        column = `[${c}]`;
      const found = (
        await pool.request().query(`SELECT ${keys.length ? keys.map(k => `[${k}]`).join(', ') + ', ' : ''}${column} AS v FROM ${table}
        WHERE ${column} LIKE '%data:image/png;base64,%' OR ${column} LIKE '%data:image/jpeg;base64,%' OR ${column} LIKE '%data:image/jpg;base64,%'`)
      ).recordset;
      if (found.length && !keys.length) {
        console.log(`SKIPPED ${t}.${c}: ${found.length} row(s) but the table has no primary key`);
        continue;
      }
      let tableRows = 0,
        tableSaved = 0;
      for (const row of found) {
        const result = await convertDataUrls(row.v);
        if (!result.count) continue;
        if (apply) {
          const request = pool.request().input('old', sql.NVarChar(sql.MAX), row.v).input('new', sql.NVarChar(sql.MAX), result.text);
          keys.forEach((k, i) => request.input(`k${i}`, row[k]));
          const done = await request.query(
            `UPDATE ${table} SET ${column} = @new WHERE ${keys.map((k, i) => `[${k}] = @k${i}`).join(' AND ')} AND ${column} = @old`
          );
          if (!done.rowsAffected[0]) {
            console.log(`  changed meanwhile, left alone: ${t} ${JSON.stringify(keys.map(k => row[k]))}`);
            continue;
          }
        }
        tableRows += 1;
        images += result.count;
        tableSaved += result.saved;
      }
      if (tableRows) console.log(`${t}.${c}: ${tableRows} row(s), saves ${(tableSaved / 1024).toFixed(0)} KB`);
      rows += tableRows;
      saved += tableSaved;
    }
    console.log(
      `${apply ? 'Converted' : 'Would convert'} ${images} image(s) in ${rows} row(s); ${apply ? 'saved' : 'would save'} about ${(saved / 1024).toFixed(0)} KB.`
    );
    if (!apply) console.log('Nothing was changed. Run again with --apply --database <name> after a backup.');
  } finally {
    await pool.close();
  }
}

module.exports = { convertDataUrls };
if (require.main === module)
  main().catch(error => {
    console.error('Image conversion failed:', error.message);
    process.exitCode = 1;
  });
