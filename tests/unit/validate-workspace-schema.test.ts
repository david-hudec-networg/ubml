/**
 * Regression test: schema validation errors must surface from validateWorkspace().
 *
 * validateWorkspace() (used by `ubml validate <dir>`) previously dropped every
 * schema-level error, because the per-document schema check never attached a
 * `filepath` to its errors, and validateWorkspace() only attaches an error to
 * a file result when `filepath` is set. Malformed files therefore validated
 * clean under `ubml validate .` even though `ubml validate <file>` correctly
 * reported the same errors.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { basename, join } from 'path';
import { tmpdir } from 'os';
import { SCHEMA_VERSION } from '../../src/constants.js';
import { validateWorkspace } from '../../src/node/index.js';

describe('validateWorkspace schema errors', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'ubml-test-validate-workspace-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('says which names a file it skips can take, also for a name that ends in a type with no dot before it', async () => {
    writeFileSync(join(tempDir, 'test.workspace.ubml.yaml'), `ubml: "${SCHEMA_VERSION}"\nname: Test\n`);
    writeFileSync(join(tempDir, 'hr-actors.ubml.yaml'), `ubml: "${SCHEMA_VERSION}"\nactors: {}\n`);

    const result = await validateWorkspace(tempDir);

    const skipped = result.structureWarnings.find((w) => w.code === 'SKIPPED_FILE');
    expect(skipped?.message).toContain('hr-actors.ubml.yaml');
    expect(skipped?.message).toContain('its name is neither <type>.ubml.yaml nor <name>.<type>.ubml.yaml');
  });

  it('reports schema violations (not just reference/semantic issues) for a file in a workspace', async () => {
    writeFileSync(
      join(tempDir, 'actors.ubml.yaml'),
      `ubml: "${SCHEMA_VERSION}"
actors:
  AC00001:
    type: not-a-valid-type
    bogusProperty: "should fail schema validation"
`
    );

    const result = await validateWorkspace(tempDir);

    expect(result.valid).toBe(false);
    expect(result.errorCount).toBeGreaterThan(0);

    const fileResult = result.files.find((f) => f.path.endsWith('actors.ubml.yaml'));
    expect(fileResult).toBeDefined();
    expect(fileResult!.errors.length).toBeGreaterThan(0);
    expect(fileResult!.errors.some((e) => e.code === 'additionalProperties')).toBe(true);
    expect(fileResult!.errors.some((e) => e.code === 'enum')).toBe(true);
  });

  const processFile = (id: string, kind: string) => `ubml: "${SCHEMA_VERSION}"
processes:
  PR${id}:
    name: Order Fulfillment
    steps:
      ST${id}:
        name: Receive order
        kind: ${kind}
`;

  it('files an error under the file it is about, not under one whose name ends the same', async () => {
    writeFileSync(join(tempDir, 'process.ubml.yaml'), processFile('00001', 'not-a-kind'));
    writeFileSync(join(tempDir, 'order-fulfillment.process.ubml.yaml'), processFile('00010', 'action'));

    const result = await validateWorkspace(tempDir);
    const file = (name: string) => result.files.find((f) => basename(f.path) === name)!;

    expect(file('process.ubml.yaml').errors.some((e) => e.code === 'enum')).toBe(true);
    expect(file('order-fulfillment.process.ubml.yaml').errors).toEqual([]);
  });

  it('tells two files of one name in two folders apart', async () => {
    mkdirSync(join(tempDir, 'a'));
    mkdirSync(join(tempDir, 'b'));
    writeFileSync(join(tempDir, 'a', 'process.ubml.yaml'), processFile('00001', 'action') + '    bogusProperty: true\n');
    writeFileSync(join(tempDir, 'b', 'process.ubml.yaml'), processFile('00010', 'not-a-kind'));

    const result = await validateWorkspace(tempDir);
    const codes = (folder: string) => result.files.find((f) => f.path.endsWith(join(folder, 'process.ubml.yaml')))!.errors.map((e) => e.code);

    expect(codes('a')).toContain('additionalProperties');
    expect(codes('a')).not.toContain('enum');
    expect(codes('b')).toContain('enum');
    expect(codes('b')).not.toContain('additionalProperties');
  });
});
