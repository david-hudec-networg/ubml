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
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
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
});
