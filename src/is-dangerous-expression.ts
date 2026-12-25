import type { Node as EstreeNode } from "estree";

const BLOCKED_GLOBALS = [
  "eval",
  "Function",
  "AsyncFunction",
  "GeneratorFunction",
  "FunctionConstructor",
  "require",
  "process",
  "global",
  "globalThis",
  "window",
  "self",
  "module",
  "exports",
  "__dirname",
  "__filename",
  "child_process",
  "fs",
  "net",
  "http",
  "https",
  "vm",
  "worker_threads",
  "Reflect",
];

const BUILTIN_CONSTRUCTORS = [
  "Object",
  "Array",
  "String",
  "Number",
  "Boolean",
  "Symbol",
  "Error",
  "Date",
  "RegExp",
  "Promise",
  "Proxy",
  "Reflect",
  "WeakMap",
  "WeakSet",
  "Map",
  "Set",
];

const BLOCKED_PROPERTIES = [
  "constructor",
  "prototype",
  "__proto__",
  "eval",
  "Reflect",
  "Function",
  "AsyncFunction",
  "GeneratorFunction",
  "FunctionConstructor",
  "require",
  "getPrototypeOf",
  "setPrototypeOf",
  "getOwnPropertyDescriptor",
  "getOwnPropertyDescriptors",
  "getOwnPropertyNames",
  "defineProperty",
  "defineProperties",
  "__lookupGetter__",
  "__lookupSetter__",
  "__defineGetter__",
  "__defineSetter__",
];

/**
 * Checks whether a JavaScript expression (or any estree node, like a program) is
 * dangerous, as the option `onlyDangerousExpressions` does.
 *
 * It is a check of the known names and patterns in the syntax, not a sandbox.
 */
export function isDangerousExpression(expression: EstreeNode): boolean {
  return walk(expression, null);

  function isEstreeNode(value: unknown): value is EstreeNode {
    return (
      typeof value === "object" &&
      value !== null &&
      "type" in value &&
      typeof (value as { type?: unknown }).type === "string"
    );
  }

  // the value of a name that is known without running the code: "x" or `x`
  function staticName(node: EstreeNode): string | undefined {
    if (node.type === "Literal") return String(node.value);

    if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
      return String(node.quasis[0].value.cooked);
    }

    return undefined;
  }

  function walk(node: unknown, parent: EstreeNode | null): boolean {
    if (!node || typeof node !== "object") return false;

    if (!isEstreeNode(node)) return false;

    // -------------------------------------------------
    // 1️⃣ Block MetaProperty (e.g., import.meta)
    // -------------------------------------------------
    if (node.type === "MetaProperty") {
      return true;
    }

    // -------------------------------------------------
    // 2️⃣ Block Super
    // -------------------------------------------------
    if (node.type === "Super") {
      return true;
    }

    // -------------------------------------------------
    // 6️⃣ new Function(), new eval(), etc.
    // actually identifer check below is enough to catch these
    // -------------------------------------------------
    // if (node.type === "NewExpression") {
    //   if (node.callee.type === "Identifier" && BLOCKED_GLOBALS.includes(node.callee.name)) {
    //     return true;
    //   }
    // }

    // -------------------------------------------------
    // 3️⃣ Identifier checks
    // -------------------------------------------------
    if (node.type === "Identifier") {
      if (BLOCKED_GLOBALS.includes(node.name)) {
        const isProperty =
          parent?.type === "MemberExpression" && parent.property === node && !parent.computed;

        const isParam =
          parent &&
          (parent.type === "FunctionDeclaration" ||
            parent.type === "FunctionExpression" ||
            parent.type === "ArrowFunctionExpression") &&
          parent.params.includes(node); // safe: params are Pattern[]

        if (!isProperty && !isParam) {
          return true;
        }
      }
    }

    // -------------------------------------------------
    // 4️⃣ CallExpression checks
    // -------------------------------------------------
    if (node.type === "CallExpression") {
      // Direct call: eval(), require(), etc.
      if (node.callee.type === "Identifier" && BLOCKED_GLOBALS.includes(node.callee.name)) {
        return true;
      }

      // Computed call on blocked global: process[expr]()
      if (
        node.callee.type === "MemberExpression" &&
        node.callee.computed &&
        node.callee.object.type === "Identifier" &&
        BLOCKED_GLOBALS.includes(node.callee.object.name)
      ) {
        return true;
      }

      // Computed call on builtin constructor: Object[expr]()
      if (
        node.callee.type === "MemberExpression" &&
        node.callee.computed &&
        node.callee.object.type === "Identifier" &&
        BUILTIN_CONSTRUCTORS.includes(node.callee.object.name)
      ) {
        return true;
      }
    }

    // -------------------------------------------------
    // 5️⃣ MemberExpression checks
    // -------------------------------------------------
    if (node.type === "MemberExpression") {
      const prop = node.property;

      // obj.constructor / obj.prototype
      if (
        prop.type === "Identifier" &&
        !node.computed &&
        BLOCKED_PROPERTIES.includes(prop.name)
      ) {
        return true;
      }

      // obj["constructor"]
      if (prop.type === "Literal" && BLOCKED_PROPERTIES.includes(String(prop.value))) {
        return true;
      }

      // obj[`constructor`]
      if (
        prop.type === "TemplateLiteral" &&
        BLOCKED_PROPERTIES.includes(String(staticName(prop)))
      ) {
        return true;
      }

      // computed access with a name that is not known, it may be a blocked one:
      // obj["constr" + "uctor"], obj["con".concat("structor")], obj[key]
      if (node.computed && staticName(prop) === undefined) {
        return true;
      }

      // computed access on blocked global
      if (
        node.computed &&
        node.object.type === "Identifier" &&
        BLOCKED_GLOBALS.includes(node.object.name)
      ) {
        return true;
      }

      // direct access on blocked global
      if (node.object.type === "Identifier" && BLOCKED_GLOBALS.includes(node.object.name)) {
        return true;
      }
    }

    // -------------------------------------------------
    // 6️⃣ ImortExpreesions such as import("fs")
    // -------------------------------------------------
    if (node.type === "ImportExpression") {
      return true;
    }

    // -------------------------------------------------
    // 8️⃣ Destructuring a blocked property
    // such as ({ constructor }) => constructor
    // -------------------------------------------------
    if (node.type === "Property" && parent?.type === "ObjectPattern") {
      const key = node.key;

      // ({ constructor }), ({ constructor: f })
      if (
        key.type === "Identifier" &&
        !node.computed &&
        BLOCKED_PROPERTIES.includes(key.name)
      ) {
        return true;
      }

      // ({ "constructor": f }), ({ [`constructor`]: f })
      if (BLOCKED_PROPERTIES.includes(String(staticName(key)))) {
        return true;
      }

      // ({ ["constr" + "uctor"]: f }), ({ [key]: f })
      if (node.computed && staticName(key) === undefined) {
        return true;
      }
    }

    // -------------------------------------------------
    // 7️⃣ Structural recursion
    // -------------------------------------------------

    for (const key of Object.keys(node)) {
      const value = node[key as keyof typeof node];

      if (Array.isArray(value)) {
        for (const child of value) {
          if (walk(child, node)) return true;
        }
      } else {
        if (walk(value, node)) return true;
      }
    }

    return false;
  }
}
