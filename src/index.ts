import type { Plugin } from "unified";
import type { Root, Node } from "mdast";
import type {
  MdxJsxFlowElement,
  MdxJsxTextElement,
  MdxJsxAttribute,
  MdxJsxExpressionAttribute,
} from "mdast-util-mdx-jsx";
import type { MdxFlowExpression, MdxTextExpression } from "mdast-util-mdx-expression";

import { remove } from "unist-util-remove";
import { visit } from "unist-util-visit";

import { isDangerousExpression } from "./is-dangerous-expression.js";

export { isDangerousExpression };

export type MdxRemoveExpressionsOptions = {
  includeJsxAttributes?: boolean;
  onlyDangerousExpressions?: boolean;
};

function isMdxExpression(node: Node): node is MdxFlowExpression | MdxTextExpression {
  return node.type === "mdxFlowExpression" || node.type === "mdxTextExpression";
}

function isMdxJsxElement(node: Node): node is MdxJsxFlowElement | MdxJsxTextElement {
  return node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement";
}

const RemarkMdxRemoveExpressions: Plugin<[MdxRemoveExpressionsOptions?], Root> = (options) => {
  const { includeJsxAttributes = true, onlyDangerousExpressions = false } = options || {};

  const shouldRemove = (node: Node): boolean => {
    // keep the emptied table cells, otherwise the next cells shift to the left
    if (node.type === "tableCell") {
      remove(node, shouldRemove);
      return false;
    }

    if (!isMdxExpression(node)) return false;

    // Remove everything mode
    if (!onlyDangerousExpressions) return true;

    // Remove only dangerous mode
    const estree = node.data?.estree;
    /* v8 ignore next -- @preserve */
    if (!estree) return false;
    return isDangerousExpression(estree);
  };

  return (tree: Root): undefined => {
    remove(tree, shouldRemove);

    if (!includeJsxAttributes) return;

    visit(tree, (node) => {
      if (!isMdxJsxElement(node)) return;
      /* v8 ignore next -- @preserve */
      if (!node.attributes) return;

      node.attributes = node.attributes.filter(
        (attr: MdxJsxAttribute | MdxJsxExpressionAttribute) => {
          // Remove spread attributes
          if (attr.type === "mdxJsxExpressionAttribute") {
            if (!onlyDangerousExpressions) return false;

            const estree = attr.data?.estree;
            /* v8 ignore next -- @preserve */
            if (!estree) return true;
            return !isDangerousExpression(estree);
          }

          // Keep boolean attributes
          if (!attr.value) return true;

          // Remove expression attributes
          if (
            typeof attr.value !== "string" &&
            attr.value &&
            attr.value.type === "mdxJsxAttributeValueExpression"
          ) {
            if (!onlyDangerousExpressions) return false;

            const estree = attr.value.data?.estree;
            /* v8 ignore next -- @preserve */
            if (!estree) return true;
            return !isDangerousExpression(estree);
          }

          // SKeep string attributes
          return true;
        },
      );
    });
  };
};

export default RemarkMdxRemoveExpressions;
