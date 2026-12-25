import { describe, it, expect } from "vitest";
import { fromMarkdown } from "mdast-util-from-markdown";
import { mdxFromMarkdown } from "mdast-util-mdx";
import { mdxjs } from "micromark-extension-mdxjs";
import type { Expression, Program } from "estree";

import { isDangerousExpression } from "../src/index.js";

/**
 * The program of an MDX expression, and the expression in it.
 */
const parse = (expression: string): [Program, Expression] => {
  const tree = fromMarkdown(`{${expression}}`, {
    extensions: [mdxjs()],
    mdastExtensions: [mdxFromMarkdown()],
  });

  const [node] = tree.children;

  if (node.type !== "mdxFlowExpression" || !node.data?.estree) throw new Error("no estree");

  const program = node.data.estree;
  const [statement] = program.body;

  if (statement.type !== "ExpressionStatement") throw new Error("no expression");

  return [program, statement.expression];
};

describe("isDangerousExpression", () => {
  // ******************************************
  it.each([
    "process",
    "process.env.KEY",
    "globalThis.x",
    "eval('1')",
    "require('fs')",
    "new Function('1')",
    "import('fs')",
    "props.constructor",
    "props['constructor']",
    "props[key]",
    "props.x ?? process.env.KEY",
    "`a ${process.env.KEY}`",
  ])("is true for %s", (source) => {
    const [program, expression] = parse(source);

    expect(isDangerousExpression(program)).toBe(true);
    expect(isDangerousExpression(expression)).toBe(true);
  });

  // ******************************************
  it.each([
    "x",
    "props.x",
    "props['my-key']",
    "props.list[0]",
    "props.fn()",
    "props.process",
    "props.a ? 'process' : 'no'",
    "42",
  ])("is false for %s", (source) => {
    const [program, expression] = parse(source);

    expect(isDangerousExpression(program)).toBe(false);
    expect(isDangerousExpression(expression)).toBe(false);
  });
});
