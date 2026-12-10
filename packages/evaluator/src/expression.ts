/**
 * 最小安全表达式解析器,用于 json-assert 断言。
 * 仅支持:路径访问(records.length / data.items[0].id / obj.key)、
 * 字面量、比较(>= <= == != > <)、逻辑(&& || !)、算术(+ - * /)、
 * 字符串方法(includes / startsWith / endsWith)。
 * 不执行任意代码,无注入风险。
 */

type Tok =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "ident"; v: string }
  | { t: "op"; v: string }
  | { t: "lparen" }
  | { t: "rparen" }
  | { t: "lbracket" }
  | { t: "rbracket" }
  | { t: "dot" }
  | { t: "comma" }
  | { t: "eof" }

const TOKEN_RE =
  /\s*(?:(\d+(?:\.\d+)?)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([a-zA-Z_][a-zA-Z0-9_]*)|(>=|<=|==|!=|&&|\|\||[><=!+\-*/()\[\],.]))/y

function tokenize(src: string): Tok[] {
  const out: Tok[] = []
  let pos = 0
  while (pos < src.length) {
    TOKEN_RE.lastIndex = pos
    const m = TOKEN_RE.exec(src)
    if (!m || m[0] === "") throw new Error(`无法解析: 位置 ${pos} 处 "${src.slice(pos, pos + 12)}"`)
    pos += m[0].length
    if (m[1] !== undefined) out.push({ t: "num", v: parseFloat(m[1]) })
    else if (m[2] !== undefined) {
      const raw = m[2]
      out.push({ t: "str", v: raw.slice(1, -1).replace(/\\(["'\\])/g, "$1") })
    } else if (m[3] !== undefined) out.push({ t: "ident", v: m[3] })
    else if (m[4] !== undefined) {
      const op = m[4]
      if (op === "(") out.push({ t: "lparen" })
      else if (op === ")") out.push({ t: "rparen" })
      else if (op === "[") out.push({ t: "lbracket" })
      else if (op === "]") out.push({ t: "rbracket" })
      else if (op === ".") out.push({ t: "dot" })
      else if (op === ",") out.push({ t: "comma" })
      else out.push({ t: "op", v: op })
    }
  }
  out.push({ t: "eof" })
  return out
}

class Parser {
  private i = 0
  constructor(private toks: Tok[]) {}

  private peek(): Tok {
    return this.toks[this.i]!
  }
  private next(): Tok {
    const t = this.toks[this.i]!
    if (t.t !== "eof") this.i += 1
    return t
  }
  private expect(t: Tok["t"]): void {
    const cur = this.next()
    if (cur.t !== t) throw new Error(`期望 ${t},得到 ${cur.t}`)
  }
  private isOp(v: string): boolean {
    const t = this.peek()
    return t.t === "op" && t.v === v
  }

  parse(): (root: unknown) => unknown {
    const node = this.parseOr()
    this.expect("eof")
    return (root) => node(root)
  }

  private parseOr(): (r: unknown) => unknown {
    let left = this.parseAnd()
    while (this.isOp("||")) {
      this.next()
      const right = this.parseAnd()
      const l = left
      left = (r) => (truthy(l(r)) || truthy(right(r)))
    }
    return left
  }

  private parseAnd(): (r: unknown) => unknown {
    let left = this.parseNot()
    while (this.isOp("&&")) {
      this.next()
      const right = this.parseNot()
      const l = left
      left = (r) => (truthy(l(r)) && truthy(right(r)))
    }
    return left
  }

  private parseNot(): (r: unknown) => unknown {
    if (this.isOp("!")) {
      this.next()
      const inner = this.parseNot()
      return (r) => !truthy(inner(r))
    }
    return this.parseCompare()
  }

  private parseCompare(): (r: unknown) => unknown {
    const left = this.parseAdd()
    const t = this.peek()
    if (t.t === "op" && COMPARE_OPS.has(t.v)) {
      this.next()
      const right = this.parseAdd()
      const op = t.v
      return (r) => compare(op, left(r), right(r))
    }
    return left
  }

  private parseAdd(): (r: unknown) => unknown {
    let left = this.parseMul()
    for (;;) {
      if (this.isOp("+")) {
        this.next()
        const right = this.parseMul()
        const l = left
        left = (r) => num(l(r)) + num(right(r))
      } else if (this.isOp("-")) {
        this.next()
        const right = this.parseMul()
        const l = left
        left = (r) => num(l(r)) - num(right(r))
      } else break
    }
    return left
  }

  private parseMul(): (r: unknown) => unknown {
    let left = this.parseUnary()
    for (;;) {
      if (this.isOp("*")) {
        this.next()
        const right = this.parseUnary()
        const l = left
        left = (r) => num(l(r)) * num(right(r))
      } else if (this.isOp("/")) {
        this.next()
        const right = this.parseUnary()
        const l = left
        left = (r) => num(l(r)) / num(right(r))
      } else break
    }
    return left
  }

  private parseUnary(): (r: unknown) => unknown {
    if (this.isOp("-")) {
      this.next()
      const inner = this.parseUnary()
      return (r) => -num(inner(r))
    }
    return this.parsePrimary()
  }

  private parsePrimary(): (r: unknown) => unknown {
    const t = this.peek()
    if (t.t === "num") {
      this.next()
      return () => t.v
    }
    if (t.t === "str") {
      this.next()
      return () => t.v
    }
    if (t.t === "ident") {
      const word = t.v
      if (word === "true") { this.next(); return () => true }
      if (word === "false") { this.next(); return () => false }
      if (word === "null") { this.next(); return () => null }
      return this.parsePath()
    }
    if (t.t === "lparen") {
      this.next()
      const inner = this.parseOr()
      this.expect("rparen")
      return inner
    }
    throw new Error(`意外的 token: ${t.t}`)
  }

  private parsePath(): (r: unknown) => unknown {
    // 首个 ident 已确认
    const first = this.next() as { t: "ident"; v: string }
    const segments: Array<{ kind: "prop"; name: string } | { kind: "index"; key: number | string }> = [
      { kind: "prop", name: first.v },
    ]
    for (;;) {
      const t = this.peek()
      if (t.t === "dot") {
        this.next()
        const n = this.peek()
        if (n.t === "ident") {
          this.next()
          segments.push({ kind: "prop", name: n.v })
        } else if (n.t === "num") {
          this.next()
          segments.push({ kind: "index", key: n.v })
        } else {
          throw new Error("路径格式错误: . 后需为标识符或数字")
        }
      } else if (t.t === "lbracket") {
        this.next()
        const n = this.peek()
        if (n.t === "num") {
          this.next()
          this.expect("rbracket")
          segments.push({ kind: "index", key: n.v })
        } else if (n.t === "str") {
          this.next()
          this.expect("rbracket")
          segments.push({ kind: "index", key: n.v })
        } else {
          throw new Error("路径格式错误: [] 内需为数字或字符串")
        }
      } else break
    }
    // 方法调用(可选)
    let method: { name: string; args: Array<(r: unknown) => unknown> } | null = null
    if (this.peek().t === "dot" && this.toks[this.i + 1]?.t === "ident" && this.toks[this.i + 2]?.t === "lparen") {
      this.next() // dot
      const mname = (this.next() as { t: "ident"; v: string }).v
      this.next() // lparen
      const args: Array<(r: unknown) => unknown> = []
      if (this.peek().t !== "rparen") {
        for (;;) {
          args.push(this.parseOr())
          if (this.peek().t === "comma") { this.next(); continue }
          break
        }
      }
      this.expect("rparen")
      method = { name: mname, args }
    }
    return (root) => {
      let v: unknown = root
      for (const seg of segments) {
        v = seg.kind === "prop" ? getProp(v, seg.name) : getIndex(v, seg.key)
      }
      if (method) {
        const argVals = method.args.map((f) => f(root))
        v = callMethod(method.name, v, argVals)
      }
      return v
    }
  }
}

const COMPARE_OPS = new Set([">=", "<=", "==", "!=", ">", "<"])

function truthy(v: unknown): boolean {
  if (v === null || v === undefined) return false
  if (typeof v === "boolean") return v
  if (typeof v === "number") return v !== 0
  if (typeof v === "string") return v.length > 0
  if (Array.isArray(v)) return v.length > 0
  return true
}

function num(v: unknown): number {
  if (typeof v === "number") return v
  if (typeof v === "string") {
    const n = parseFloat(v)
    return Number.isNaN(n) ? 0 : n
  }
  if (typeof v === "boolean") return v ? 1 : 0
  return 0
}

function compare(op: string, a: unknown, b: unknown): boolean {
  if (op === "==") return looseEq(a, b)
  if (op === "!=") return !looseEq(a, b)
  const x = num(a)
  const y = num(b)
  switch (op) {
    case ">": return x > y
    case "<": return x < y
    case ">=": return x >= y
    case "<=": return x <= y
  }
  return false
}

function looseEq(a: unknown, b: unknown): boolean {
  if (a === null || b === null || a === undefined || b === undefined) return a === b
  if (typeof a === "boolean" || typeof b === "boolean") return Boolean(a) === Boolean(b)
  if (typeof a === "number" || typeof b === "number") return num(a) === num(b)
  return String(a) === String(b)
}

function getProp(v: unknown, name: string): unknown {
  if (name === "length") {
    if (typeof v === "string" || Array.isArray(v)) return v.length
  }
  if (v && typeof v === "object") return (v as Record<string, unknown>)[name]
  return undefined
}

function getIndex(v: unknown, key: number | string): unknown {
  if (v && typeof v === "object") return (v as Record<string, unknown>)[String(key)]
  return undefined
}

function callMethod(name: string, receiver: unknown, args: unknown[]): unknown {
  if (name === "includes") {
    if (typeof receiver === "string") return receiver.includes(String(args[0]))
    if (Array.isArray(receiver)) return receiver.some((x) => looseEq(x, args[0]))
    return false
  }
  if (name === "startsWith" && typeof receiver === "string") return receiver.startsWith(String(args[0]))
  if (name === "endsWith" && typeof receiver === "string") return receiver.endsWith(String(args[0]))
  if (name === "indexOf") {
    if (typeof receiver === "string") return receiver.indexOf(String(args[0]))
    if (Array.isArray(receiver)) return receiver.findIndex((x) => looseEq(x, args[0]))
    return -1
  }
  throw new Error(`不支持的方法: ${name}`)
}

/** 编译一条断言表达式;求值失败时抛出 */
export function compileAssert(expr: string): (root: unknown) => boolean {
  const fn = new Parser(tokenize(expr)).parse()
  return (root) => {
    const result = fn(root)
    if (typeof result === "boolean") return result
    return truthy(result)
  }
}

/** 便捷入口:对 JSON 根对象执行一条或多条断言 */
export function runAsserts(root: unknown, asserts: string[]): { ok: boolean; results: Array<{ expr: string; pass: boolean }> } {
  const results: Array<{ expr: string; pass: boolean }> = []
  let ok = true
  for (const expr of asserts) {
    let pass = false
    try {
      pass = compileAssert(expr)(root)
    } catch {
      pass = false
    }
    if (!pass) ok = false
    results.push({ expr, pass })
  }
  return { ok, results }
}
