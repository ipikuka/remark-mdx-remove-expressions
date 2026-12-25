import { describe, it, expect } from "vitest";
import dedent from "dedent";

import { processMdxWithPlugin } from "./util/index.js";

const D = "{process.env.KEY}";

// the cells of each row of the table in the output, without the delimiter row
async function getRows(source: string, onlyDangerousExpressions = true) {
  const output = await processMdxWithPlugin(source, { onlyDangerousExpressions });

  return output
    .trim()
    .split("\n")
    .filter((_, i) => i !== 1)
    .map((row) =>
      row
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim()),
    );
}

const table = (row: string) => dedent`
  | h1 | h2 | h3 |
  | -- | -- | -- |
  ${row}
`;

describe("the table cells", () => {
  const header = ["h1", "h2", "h3"];

  // ******************************************
  it.each([
    ["the first cell", `| ${D} | b | c |`, ["", "b", "c"]],
    ["the middle cell", `| a | ${D} | c |`, ["a", "", "c"]],
    ["the last cell", `| a | b | ${D} |`, ["a", "b", ""]],
    ["all the cells", `| ${D} | ${D} | ${D} |`, ["", "", ""]],
    ["two expressions in a cell", `| a | ${D}${D} | c |`, ["a", "", "c"]],
    ["in a strong", `| a | **${D}** | c |`, ["a", "", "c"]],
    ["in a link", `| a | [${D}](/x) | c |`, ["a", "", "c"]],
    ["with a text", `| a | [${D}](/x) b | c |`, ["a", "b", "c"]],
    ["with a safe expression", `| a | {1 + 1}${D} | c |`, ["a", "{1 + 1}", "c"]],
    ["an already empty cell", `| a | | ${D} |`, ["a", "", ""]],
  ])("keeps the place of the cells: %s", async (_, row, expected) => {
    expect(await getRows(table(row))).toEqual([header, expected]);
  });

  // ******************************************
  it("keeps the cells of the header", async () => {
    const source = dedent`
      | h1 | ${D} | h3 |
      | -- | -- | -- |
      | a | b | c |
    `;

    expect(await getRows(source)).toEqual([
      ["h1", "", "h3"],
      ["a", "b", "c"],
    ]);
  });

  // ******************************************
  it("does not turn the first row into the header", async () => {
    const source = dedent`
      | ${D} | ${D} |
      | -- | -- |
      | a | b |
    `;

    expect(await getRows(source)).toEqual([
      ["", ""],
      ["a", "b"],
    ]);
  });

  // ******************************************
  it("keeps the cells while removing all expressions", async () => {
    expect(await getRows(table("| a | {1 + 1} | c |"), false)).toEqual([
      header,
      ["a", "", "c"],
    ]);
  });

  // ******************************************
  it("produces the table in the README", async () => {
    const source = dedent`
      | Name | Key               | City   |
      | ---- | ----------------- | ------ |
      | Ali  | {process.env.KEY} | Ankara |
    `;

    expect(await processMdxWithPlugin(source, { onlyDangerousExpressions: true }))
      .toMatchInlineSnapshot(`
        "| Name | Key | City   |
        | ---- | --- | ------ |
        | Ali  |     | Ankara |
        "
      `);
  });
});

describe("the other emptied parents", () => {
  // ******************************************
  it.each([
    ["a paragraph", D],
    ["a link", `[${D}](https://example.com)`],
    ["a heading", `# ${D}`],
    ["a blockquote", `> ${D}`],
    ["a jsx cell", `<table><tr><td>${D}</td></tr></table>`],
  ])("are removed: %s", async (_, source) => {
    expect(
      (await processMdxWithPlugin(source, { onlyDangerousExpressions: true })).trim(),
    ).toBe("");
  });

  // ******************************************
  it("a link with an other text is kept", async () => {
    const output = await processMdxWithPlugin(`[go ${D}](https://example.com)`, {
      onlyDangerousExpressions: true,
    });

    expect(output).toMatch(/^\[go\b.*\]\(https:\/\/example\.com\)$/m);
  });
});
