/**
 * Intended uses the schema descriptions state.
 *
 * Each of these was written in the docs and nowhere a reader of the schema looks:
 * not in `ubml schema <type>`, `ubml help <type>`, or an editor's hover. Where the
 * description now carries it, a test pins the statement, so a rewrite of the text
 * cannot drop it without a test saying so.
 */

import { describe, it, expect } from 'vitest';
import { documentSchemas, typeSchemas } from '../../src/generated/bundled.js';

/** A description on one line, so a phrase is found wherever the schema wraps it. */
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

const documentDescription = (type: string) =>
  flat((documentSchemas as unknown as Record<string, { description: string }>)[type].description);

describe('the workspace description says what a workspace models', () => {
  it('one organization, or one business area of it', () => {
    expect(documentDescription('workspace')).toContain('A workspace models one organization, or one business area of it');
  });

  it('a self-contained unit: what is needed to understand it is inside it or referenced from it', () => {
    expect(documentDescription('workspace')).toContain(
      'It is a self-contained unit: everything needed to understand the business area is inside it or explicitly referenced from it.',
    );
  });

  it('no longer says a workspace is a business domain or an initiative', () => {
    expect(documentDescription('workspace')).not.toContain('business domain or initiative');
  });
});

describe('the status of an insight says where conflicting accounts go', () => {
  const status = flat(
    (typeSchemas.knowledge as unknown as { $defs: { Insight: { properties: { status: { description: string } } } } }).$defs
      .Insight.properties.status.description,
  );

  it('they are expected, tracked in the knowledge layer and not rejected', () => {
    expect(status).toContain('Accounts that conflict are expected. They are tracked here, in the knowledge layer, not rejected');
  });

  it('each stays an insight, disputed, until the conflict is settled', () => {
    expect(status).toContain('each stays an insight, `disputed`, until the conflict is settled.');
  });

  it('keeps what it said of deferred', () => {
    expect(status).toContain("'deferred' is an answer, not the absence of one");
  });
});

describe('a system actor is a black box', () => {
  const property = (type: string, definition: string, name: string) =>
    flat(
      (typeSchemas[type] as unknown as { $defs: Record<string, { properties: Record<string, { description: string }> }> })
        .$defs[definition].properties[name].description,
    );

  it('Actor.type: an application treated as a black box, with no application architecture and no data objects', () => {
    const description = property('actor', 'Actor', 'type');

    expect(description).toContain('A system actor is an application treated as a black box.');
    expect(description).toContain('UBML models no application architecture (components, interfaces, integrations between systems)');
    expect(description).toContain('no data objects (how an entity is stored or represented in a system)');
  });

  it('Entity.system: the system is named, not modelled, and how the entity is stored there is not either', () => {
    const description = property('entity', 'Entity', 'system');

    expect(description).toContain('The system is named, not modelled: a system actor is a black box');
    expect(description).toContain('how the entity is stored or represented there (a data object) is not modelled.');
  });

  it('keeps what Entity.system said of its use and its examples', () => {
    const description = property('entity', 'Entity', 'system');

    expect(description).toContain('Used for data lineage and integration planning.');
    expect(description).toContain('"SAP ERP", "Salesforce CRM"');
  });
});

describe('a department is a team, and an organization is a legal entity or a separate organization', () => {
  const actor = (
    typeSchemas.actor as unknown as {
      $defs: { Actor: { description: string; properties: { type: { description: string } } } };
    }
  ).$defs.Actor;

  /** The text of the list item for `type` in a description, or '' where it lists none. */
  const listed = (description: string, type: string) =>
    flat(description.split('\n').find((line) => line.trim().startsWith(`- ${type}:`)) ?? '');

  const places: [string, string][] = [
    ['Actor', actor.description],
    ['Actor.type', actor.properties.type.description],
  ];

  it.each(places)('%s lists a department under team, which is a lane', (_where, description) => {
    const team = listed(description, 'team');

    expect(team).toMatch(/- team: [Dd]epartment or other /);
    expect(team).toContain('(a lane in BPMN)');
  });

  it.each(places)('%s lists an organization as a legal entity or a separate organization, which is a pool', (_where, description) => {
    const organization = listed(description, 'organization');

    expect(organization).toMatch(/- organization: [Ll]egal entity or separate organization/);
    expect(organization).toContain('(a pool in BPMN)');
    expect(organization).not.toMatch(/department/i);
  });
});

describe('the links document says a link joins two steps of one process', () => {
  const links = () => documentDescription('links');

  it('a link joins two steps of one process, and a separate file only keeps the links apart from the process file', () => {
    expect(links()).toContain('A link joins two steps of one process.');
    expect(links()).toContain('A separate links document only keeps the links apart from the process file');
    expect(links()).toContain('it does not let a link reach into another process.');
  });

  it("another process is reached through a step's calls, to the process as a whole", () => {
    expect(links()).toContain("Another process is reached through a step's `calls`, to the process as a whole.");
  });

  it('says why: a process stands on its own, and a link into the middle of another would bind its inner steps', () => {
    expect(links()).toContain(
      'Each process stands on its own, so other processes can call it and it can be changed, moved or reused without breaking them.',
    );
    expect(links()).toContain("would make that process's inner steps something the first depends on, so renaming or reordering them would break it.");
    expect(links()).toContain("One process hands work to another through a step's `calls`, as BPMN does between pools.");
  });

  it('gives an example of a call in place of a link into another process', () => {
    expect(links()).toContain(
      `the Sales process's "Order approved" step calls the Warehouse's "Pick and ship" process instead of linking to its "Pick goods" step.`,
    );
  });

  it('no longer promises links across processes', () => {
    expect(links()).not.toMatch(/across (different )?process|cross-process/i);
  });

  it('says one process in the short description, and no cross-process example file name, which `ubml schema` and `ubml add` print', () => {
    const cli = (documentSchemas as unknown as Record<string, { 'x-ubml-cli': { shortDescription: string; exampleFilename: string } }>)
      .links['x-ubml-cli'];

    expect(cli.shortDescription).toBe('Define relationships between steps of one process.');
    expect(cli.exampleFilename).not.toContain('cross-process');
  });
});
