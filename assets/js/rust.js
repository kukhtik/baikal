/* РУСт — Первый словянский язык написания ведических программ. Ядро v0.2 «Байкал».
 * Один файл: работает в браузере (window.RustRus) и в Node (require).
 * Никаких зависимостей, никакой сборки мусора.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RustRus = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = '0.2 «Байкал»';
  const NUMERALS = {
    'ноль': 0, 'целковый': 1, 'полушка': 2, 'четвертушка': 3, 'осьмушка': 4,
    'пудовичок': 5, 'медячок': 6, 'серебрячок': 7, 'золотничок': 8,
    'девятичок': 9, 'десятичок': 10, 'сорок': 40, 'сто': 100
  };
  const TYPES = new Set(['целина', 'слово', 'розсуд', 'дробь', 'дружина']);
  const KEYWORDS = new Set(['вече', 'род', 'дело', 'коли', 'отнюдь', 'покуда', 'для',
    'стоп', 'дальше', 'воздать', 'молвить', 'и', 'или', 'не', 'правда', 'кривда',
    'твердь', 'отдать', 'гойда', 'дружина']);
  const STRUCT_WORDS = new Set(['род', 'вече', 'дело']);

  class Krivda extends Error {
    constructor(message, line, col) {
      super(message);
      this.name = 'Krivda';
      this.line = line || null;
      this.col = col || null;
    }
  }
  const kerr = (msg, line, col) => new Krivda(msg, line, col);

  function tokenize(src) {
    const out = [];
    let i = 0, line = 1, col = 1;
    const n = src.length;
    const adv = (k = 1) => {
      for (let j = 0; j < k; j++) {
        if (src[i] === '\n') { line++; col = 1; } else col++;
        i++;
      }
    };
    while (i < n) {
      const c = src[i];
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n') { adv(); continue; }
      if (c === '/' && src[i + 1] === '/') {
        while (i < n && src[i] !== '\n') adv();
        continue;
      }
      if (c === '/' && src[i + 1] === '*') {
        adv(2);
        while (i < n && !(src[i] === '*' && src[i + 1] === '/')) adv();
        if (i >= n) throw kerr('летопись оборвалась на комментарии', line, col);
        adv(2); continue;
      }
      const l0 = line, c0 = col;
      if (c === '"') {
        let s = '';
        adv();
        while (i < n && src[i] !== '"') {
          if (src[i] === '\\') {
            adv();
            const e = src[i];
            s += e === 'n' ? '\n' : e === 't' ? '\t' : e === '"' ? '"' : e === '\\' ? '\\' : e;
            if (i < n) adv();
          } else { s += src[i]; adv(); }
        }
        if (i >= n) throw kerr('не закрыта кавычка — летопись так не кончается', l0, c0);
        adv();
        out.push({ type: 'str', value: s, raw: s, line: l0, col: c0 });
        continue;
      }
      if (/[0-9]/.test(c)) {
        let j = i;
        while (j < n && /[0-9]/.test(src[j])) j++;
        const raw = src.slice(i, j);
        out.push({ type: 'num', value: Number(raw), raw, line: l0, col: c0 });
        adv(j - i); continue;
      }
      const idm = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(src.slice(i));
      if (idm) {
        const w = idm[0];
        if (Object.prototype.hasOwnProperty.call(NUMERALS, w)) {
          out.push({ type: 'num', value: NUMERALS[w], raw: w, line: l0, col: c0 });
        } else {
          out.push({ type: 'ident', value: w, raw: w, line: l0, col: c0 });
        }
        adv(w.length); continue;
      }
      const three = src.slice(i, i + 2);
      if (['==', '!=', '<=', '>=', ':=', '&&', '||', '->'].includes(three)) {
        out.push({ type: 'punct', value: three, raw: three, line: l0, col: c0 });
        adv(2); continue;
      }
      if ('{}()[];,.:+-*/%<>=!'.includes(c)) {
        out.push({ type: 'punct', value: c, raw: c, line: l0, col: c0 });
        adv(); continue;
      }
      throw kerr(`буква «${c}» не из нашего алфавита`, l0, c0);
    }
    out.push({ type: 'eof', value: '<конец>', raw: '', line, col });
    return out;
  }

  class Parser {
    constructor(tokens) { this.t = tokens; this.p = 0; }
    peek(k = 0) { return this.t[Math.min(this.p + k, this.t.length - 1)]; }
    at(v, k = 0) { const tok = this.peek(k); return tok.type !== 'str' && tokenIs(tok, v); }
    take() { return this.t[this.p++]; }
    eat(v) {
      if (this.at(v)) return this.take();
      return null;
    }
    expect(v, what) {
      if (this.at(v)) return this.take();
      const tok = this.peek();
      throw kerr(`строка ${tok.line}: ждал ${what || '«' + v + '»'}, а увидел «${tok.value}»`, tok.line, tok.col);
    }
    expectName(what = 'имя') {
      const tok = this.peek();
      if (tok.type !== 'ident') throw kerr(`строка ${tok.line}: ждал ${what}, а увидел «${tok.value}»`, tok.line, tok.col);
      this.p++;
      return tok.value;
    }
    parseProgram() {
      const structs = [], funcs = [], main = [];
      while (this.peek().type !== 'eof') {
        if (this.at('род')) structs.push(this.parseStruct());
        else if (this.at('дело')) funcs.push(this.parseFunc());
        else if (this.at('вече')) { this.take(); main.push(...this.parseBlock().body); }
        else {
          const tok = this.peek();
          throw kerr(`строка ${tok.line}: программа начинается с «род», «дело» или «вече», а не с «${tok.value}»`, tok.line, tok.col);
        }
      }
      if (!main.length) {
        const tok = this.peek();
        throw kerr('нет «вече» — где собираться русам?', tok.line, tok.col);
      }
      return { structs, funcs, main };
    }
    parseStruct() {
      const kw = this.take();
      const name = this.expectName('имя рода');
      this.expect('{');
      const fields = [];
      while (!this.at('}')) {
        const f = this.expectName('поле рода');
        this.expect(':');
        const ty = this.peek();
        if (ty.type !== 'ident' || !TYPES.has(ty.value)) {
          throw kerr(`строка ${ty.line}: поле «${f}» должно быть целина, слово, розсуд, дробь или дружина`, ty.line, ty.col);
        }
        this.take();
        fields.push({ name: f, type: ty.value });
        if (!this.eat(',') && !this.eat(';')) {
          if (!this.at('}')) throw kerr(`строка ${this.peek().line}: после поля «${f}» поставь запятую`, this.peek().line, this.peek().col);
        }
      }
      this.expect('}');
      return { name, fields, line: kw.line };
    }
    parseFunc() {
      const kw = this.take();
      const name = this.expectName('имя дела');
      this.expect('(');
      const params = [];
      if (!this.at(')')) {
        do {
          const pn = this.expectName('имя параметра');
          let ty = null;
          if (this.eat(':')) {
            const t = this.peek();
            if (t.type !== 'ident' || !TYPES.has(t.value)) throw kerr(`строка ${t.line}: тип параметра — целина, слово, розсуд, дробь или дружина`, t.line, t.col);
            ty = this.take().value;
          }
          params.push({ name: pn, type: ty });
        } while (this.eat(','));
      }
      this.expect(')');
      const body = this.parseBlock();
      return { name, params, body: body.body, line: kw.line };
    }
    parseBlock() {
      this.expect('{');
      const body = [];
      while (!this.at('}')) {
        if (this.peek().type === 'eof') throw kerr('блок не закрыт — где-то потерялась «}»', this.peek().line, this.peek().col);
        body.push(this.parseStmt());
      }
      this.expect('}');
      return { body };
    }
    parseStmt() {
      const tok = this.peek();
      if (this.at('коли')) return this.parseIf();
      if (this.at('покуда')) return this.parseWhile();
      if (this.at('для')) return this.parseFor();
      if (this.at('стоп')) { this.take(); this.expect(';'); return { type: 'break', line: tok.line }; }
      if (this.at('дальше')) { this.take(); this.expect(';'); return { type: 'continue', line: tok.line }; }
      if (this.at('воздать')) {
        this.take();
        const expr = this.at(';') ? null : this.parseExpr();
        this.expect(';');
        return { type: 'return', expr, line: tok.line };
      }
      if (this.at('гойда')) {
        this.take(); this.expect(';');
        return { type: 'hoyda', line: tok.line };
      }
      if (this.at('твердь')) {
        this.take();
        const name = this.expectName('имя тверди');
        if (!this.eat(':=') && !this.eat('=')) {
          const cur = this.peek();
          throw kerr(`строка ${cur.line}: твердь сразу куётся значением — нужен «:=»`, cur.line, cur.col);
        }
        const init = this.parseExpr();
        this.expect(';');
        return { type: 'vardecl', vtype: null, name, init, declare: true, immutable: true, line: tok.line };
      }
      if (this.at('отдать')) {
        this.take();
        const from = this.expectName('имя, которое отдают');
        this.expect('->', '«->»');
        const to = this.expectName('новое имя рода');
        this.expect(';');
        return { type: 'move', from, to, line: tok.line };
      }
      if (this.at('молвить')) {
        this.take();
        this.expect('(');
        const args = [];
        if (!this.at(')')) {
          do { args.push(this.parseExpr()); } while (this.eat(','));
        }
        this.expect(')');
        this.expect(';');
        return { type: 'print', args, line: tok.line };
      }
      if (tok.type === 'ident' && TYPES.has(tok.value)) {
        this.take();
        const name = this.expectName('имя');
        let init = null;
        if (this.eat('=')) init = this.parseExpr();
        this.expect(';');
        return { type: 'vardecl', vtype: tok.value, name, init, declare: true, line: tok.line };
      }
      const expr = this.parseExpr();
      if (this.eat('=') || this.at(':=')) {
        const opTok = this.at(':=') ? this.take() : null;
        const value = this.parseExpr();
        this.expect(';');
        const target = exprToTarget(expr);
        if (target.kind === 'ident' && opTok) {
          return { type: 'vardecl', vtype: null, name: target.name, init: value, declare: true, line: tok.line };
        }
        return { type: 'assign', target, value, line: tok.line };
      }
      this.expect(';');
      return { type: 'expr', expr, line: tok.line };
    }
    parseIf() {
      this.take();
      this.expect('(');
      const cond = this.parseExpr();
      this.expect(')');
      const body = this.parseBlock();
      const branches = [{ cond, body: body.body }];
      let elseBody = null;
      while (this.at('отнюдь')) {
        this.take();
        if (this.at('коли')) {
          this.take();
          this.expect('(');
          const c = this.parseExpr();
          this.expect(')');
          const b = this.parseBlock();
          branches.push({ cond: c, body: b.body });
        } else {
          elseBody = this.parseBlock().body;
          break;
        }
      }
      return { type: 'if', branches, elseBody };
    }
    parseWhile() {
      this.take();
      this.expect('(');
      const cond = this.parseExpr();
      this.expect(')');
      const body = this.parseBlock();
      return { type: 'while', cond, body: body.body };
    }
    parseFor() {
      this.take();
      this.expect('(');
      let init = null;
      if (!this.at(';')) {
        const t = this.peek();
        if (t.type === 'ident' && TYPES.has(t.value)) {
          this.take();
          const name = this.expectName('имя');
          let initExpr = null;
          if (this.eat('=')) initExpr = this.parseExpr();
          init = { type: 'vardecl', vtype: t.value, name, init: initExpr, declare: true, line: t.line };
        } else {
          const e = this.parseExpr();
          if (this.eat('=') || this.at(':=')) {
            if (this.at(':=')) this.take();
            const value = this.parseExpr();
            init = { type: 'assign', target: exprToTarget(e), value, line: t.line };
          } else {
            init = { type: 'expr', expr: e, line: t.line };
          }
        }
      }
      this.expect(';');
      const cond = this.at(';') ? null : this.parseExpr();
      this.expect(';');
      let step = null;
      if (!this.at(')')) {
        const e = this.parseExpr();
        if (this.eat('=') || this.at(':=')) {
          if (this.at(':=')) this.take();
          const value = this.parseExpr();
          step = { type: 'assign', target: exprToTarget(e), value, line: e.line };
        } else {
          step = { type: 'expr', expr: e, line: e.line };
        }
      }
      this.expect(')');
      const body = this.parseBlock();
      return { type: 'for', init, cond, step, body: body.body };
    }
    parseExpr() { return this.parseOr(); }
    parseOr() {
      let left = this.parseAnd();
      while (this.at('или') || this.at('||')) {
        const tok = this.take();
        left = { type: 'logical', op: 'или', left, right: this.parseAnd(), line: tok.line };
      }
      return left;
    }
    parseAnd() {
      let left = this.parseEq();
      while (this.at('и') || this.at('&&')) {
        const tok = this.take();
        left = { type: 'logical', op: 'и', left, right: this.parseEq(), line: tok.line };
      }
      return left;
    }
    parseEq() {
      let left = this.parseCmp();
      while (this.at('==') || this.at('!=')) {
        const tok = this.take();
        left = { type: 'binary', op: tok.value, left, right: this.parseCmp(), line: tok.line };
      }
      return left;
    }
    parseCmp() {
      let left = this.parseAdd();
      while (this.at('<') || this.at('<=') || this.at('>') || this.at('>=')) {
        const tok = this.take();
        left = { type: 'binary', op: tok.value, left, right: this.parseAdd(), line: tok.line };
      }
      return left;
    }
    parseAdd() {
      let left = this.parseMul();
      while (this.at('+') || this.at('-')) {
        const tok = this.take();
        left = { type: 'binary', op: tok.value, left, right: this.parseMul(), line: tok.line };
      }
      return left;
    }
    parseMul() {
      let left = this.parseUnary();
      while (this.at('*') || this.at('/') || this.at('%')) {
        const tok = this.take();
        left = { type: 'binary', op: tok.value, left, right: this.parseUnary(), line: tok.line };
      }
      return left;
    }
    parseUnary() {
      if (this.at('не') || this.at('!') || this.at('-')) {
        const tok = this.take();
        return { type: 'unary', op: tok.value === '!' ? 'не' : tok.value, expr: this.parseUnary(), line: tok.line };
      }
      return this.parsePostfix();
    }
    parsePostfix() {
      let e = this.parsePrimary();
      for (;;) {
        if (this.eat('.')) {
          const name = this.expectName('поле');
          e = { type: 'member', object: e, property: name, line: this.peek().line };
        } else if (this.eat('[')) {
          const index = this.parseExpr();
          this.expect(']');
          e = { type: 'index', object: e, index, line: e.line };
        } else if (this.eat('(')) {
          const args = [];
          if (!this.at(')')) {
            do { args.push(this.parseExpr()); } while (this.eat(','));
          }
          this.expect(')');
          e = { type: 'call', callee: e, args, line: e.line };
        } else break;
      }
      return e;
    }
    parsePrimary() {
      const tok = this.peek();
      if (tok.type === 'num') { this.take(); return { type: 'lit', value: tok.value, line: tok.line }; }
      if (tok.type === 'str') { this.take(); return { type: 'lit', value: tok.value, line: tok.line }; }
      if (this.at('правда')) { this.take(); return { type: 'lit', value: true, line: tok.line }; }
      if (this.at('кривда')) { this.take(); return { type: 'lit', value: false, line: tok.line }; }
      if (this.eat('(')) {
        const e = this.parseExpr();
        this.expect(')');
        return e;
      }
      if (this.eat('[')) {
        const items = [];
        if (!this.at(']')) {
          do { items.push(this.parseExpr()); } while (this.eat(','));
        }
        this.expect(']');
        return { type: 'listlit', items, line: tok.line };
      }
      if (tok.type === 'ident') {
        this.take();
        if (this.at('{')) {
          this.take();
          const fields = [];
          if (!this.at('}')) {
            do {
              const fn = this.expectName('поле');
              this.expect(':');
              fields.push({ name: fn, value: this.parseExpr() });
            } while (this.eat(','));
          }
          this.expect('}');
          return { type: 'structlit', name: tok.value, fields, line: tok.line };
        }
        return { type: 'ident', name: tok.value, line: tok.line };
      }
      throw kerr(`строка ${tok.line}: ждал значение, а увидел «${tok.value}»`, tok.line, tok.col);
    }
  }
  function tokenIs(tok, v) { return tok && (tok.type !== 'str') && tok.value === v; }
  function exprToTarget(expr) {
    if (expr.type === 'ident') return { kind: 'ident', name: expr.name };
    if (expr.type === 'index') return { kind: 'index', object: expr.object, index: expr.index };
    if (expr.type === 'member') return { kind: 'member', object: expr.object, property: expr.property };
    const t = expr;
    throw kerr(`строка ${t.line}: слева от «=» должно быть имя, а не заклинание`, t.line);
  }

  class Binding {
    constructor(value, type, immutable) { this.value = value; this.type = type || null; this.moved = false; this.immutable = !!immutable; }
  }
  class Env {
    constructor(parent) { this.parent = parent || null; this.vars = new Map(); }
    declare(name, value, type, line, immutable) {
      if (this.vars.has(name)) throw kerr(`«${name}» уже в этом роду. Дважды одно имя не крестят.`, line);
      this.vars.set(name, new Binding(value, type, immutable));
      return this.vars.get(name);
    }
    lookup(name, line) {
      let e = this;
      while (e) {
        if (e.vars.has(name)) {
          const b = e.vars.get(name);
          if (b.moved) throw kerr(`«${name}» уже отдан в другой род. Чужое не берём.`, line);
          return b;
        }
        e = e.parent;
      }
      throw kerr(`«${name}» не из твоего рода — такого имени в летописи нет.`, line);
    }
    assign(name, value, line) {
      const b = this.lookup(name, line);
      if (b.immutable) throw kerr(`«${name}» — твердь. Выковано — не перековывай.`, line);
      b.value = coerceType(value, b.type, line);
      return b.value;
    }
  }
  function typename(v) {
    if (Array.isArray(v)) return 'дружина';
    if (v && typeof v === 'object' && v.__struct) return 'род ' + v.__struct;
    return typeof v;
  }
  function checkType(v, type, line) {
    if (!type) return v;
    if (type === 'целина' && !(typeof v === 'number' && Number.isInteger(v)))
      throw kerr(`ждал целина, а получил ${typename(v)}.`, line);
    if (type === 'дробь' && typeof v !== 'number')
      throw kerr(`ждал дробь, а получил ${typename(v)}.`, line);
    if (type === 'слово' && typeof v !== 'string')
      throw kerr(`ждал слово, а получил ${typename(v)}.`, line);
    if (type === 'розсуд' && typeof v !== 'boolean')
      throw kerr(`ждал розсуд (правда/кривда), а получил ${typename(v)}.`, line);
    if (type === 'дружина' && !Array.isArray(v))
      throw kerr(`ждал дружина (список), а получил ${typename(v)}.`, line);
    return v;
  }
  function coerceType(v, type, line) { return checkType(v, type, line); }
  function fmt(v) {
    if (Array.isArray(v)) return '[' + v.map(fmt).join(', ') + ']';
    if (v && typeof v === 'object' && v.__struct) {
      const parts = Object.entries(v.fields).map(([k, x]) => `${k}: ${fmt(x)}`);
      return `${v.__struct} { ${parts.join(', ')} }`;
    }
    if (typeof v === 'boolean') return v ? 'правда' : 'кривда';
    if (typeof v === 'string') return v;
    if (v === undefined || v === null) return 'ничто';
    return String(v);
  }
  function truthy(v, line) {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    if (typeof v === 'string') return v.length > 0;
    if (Array.isArray(v)) return v.length > 0;
    if (v && v.__struct) return true;
    throw kerr('коли/покуда ждут правду или кривду, а не заклинание.', line);
  }
  class ReturnSignal { constructor(value) { this.value = value; } }
  class BreakSignal {}
  class ContinueSignal {}
  class HoydaSignal {}

  function execute(program, options) {
    const output = [];
    const opts = options || {};
    const env = new Env(null);
    const structs = new Map();
    const funcs = new Map();
    for (const s of program.structs) structs.set(s.name, s);
    for (const f of program.funcs) {
      funcs.set(f.name, f);
      env.declare(f.name, { __func: f }, 'дело', f.line);
    }
    let steps = 0;
    const MAX_STEPS = 200000;
    const tick = (line) => {
      if (++steps > MAX_STEPS) throw kerr('«покуда» закрутилась до бесконечности. Перун устал ждать.', line);
    };
    function evalExpr(e, scope) {
      switch (e.type) {
        case 'lit': return e.value;
        case 'listlit': return e.items.map(x => evalExpr(x, scope));
        case 'ident': return scope.lookup(e.name, e.line).value;
        case 'structlit': {
          const def = structs.get(e.name);
          if (!def) throw kerr(`рода «${e.name}» нет в летописи. Кто это придумал?`, e.line);
          const fields = {};
          const given = new Map(e.fields.map(f => [f.name, f]));
          for (const f of e.fields) {
            if (!def.fields.some(x => x.name === f.name))
              throw kerr(`у рода «${e.name}» нет поля «${f.name}».`, e.line);
          }
          for (const fd of def.fields) {
            if (!given.has(fd.name)) throw kerr(`в роду «${e.name}» не хватает поля «${fd.name}».`, e.line);
            const v = evalExpr(given.get(fd.name).value, scope);
            fields[fd.name] = checkType(v, fd.type, e.line);
          }
          return { __struct: e.name, fields };
        }
        case 'member': {
          const obj = evalExpr(e.object, scope);
          if (!obj || typeof obj !== 'object' || !obj.__struct)
            throw kerr(`у «${fmt(obj)}» нет поля «${e.property}» — это не род.`, e.line);
          if (!(e.property in obj.fields)) throw kerr(`у рода «${obj.__struct}» нет поля «${e.property}».`, e.line);
          return obj.fields[e.property];
        }
        case 'index': {
          const obj = evalExpr(e.object, scope);
          const idx = evalExpr(e.index, scope);
          if (Array.isArray(obj)) {
            if (typeof idx !== 'number' || !Number.isInteger(idx)) throw kerr('номер витязя в дружине — только целое число.', e.line);
            if (idx < 0 || idx >= obj.length) throw kerr(`В дружине нет витязя под номером ${idx}. Садись за сказки.`, e.line);
            return obj[idx];
          }
          if (typeof obj === 'string') {
            if (typeof idx !== 'number' || !Number.isInteger(idx)) throw kerr('буква в слове — только по целому номеру.', e.line);
            if (idx < 0 || idx >= obj.length) throw kerr(`В слове нет буквы под номером ${idx}.`, e.line);
            return obj[idx];
          }
          throw kerr('[...] — только для дружины и слова.', e.line);
        }
        case 'unary': {
          const v = evalExpr(e.expr, scope);
          if (e.op === 'не') return !truthy(v, e.line);
          if (e.op === '-') {
            if (typeof v !== 'number') throw kerr('минус — только для чисел.', e.line);
            return -v;
          }
          break;
        }
        case 'logical': {
          const l = truthy(evalExpr(e.left, scope), e.line);
          if (e.op === 'и') return l ? truthy(evalExpr(e.right, scope), e.line) : false;
          return l ? true : truthy(evalExpr(e.right, scope), e.line);
        }
        case 'binary': {
          const a = evalExpr(e.left, scope);
          const b = evalExpr(e.right, scope);
          switch (e.op) {
            case '+':
              if (typeof a === 'string' || typeof b === 'string') return fmt(a) + fmt(b);
              if (typeof a === 'number' && typeof b === 'number') return a + b;
              throw kerr('«+» не складывает такое с таким.', e.line);
            case '-': if (typeof a === 'number' && typeof b === 'number') return a - b; break;
            case '*': if (typeof a === 'number' && typeof b === 'number') return a * b; break;
            case '/':
              if (typeof a === 'number' && typeof b === 'number') {
                if (b === 0) throw kerr('делишь на ноль — Перун не одобряет.', e.line);
                return a / b;
              }
              break;
            case '%':
              if (typeof a === 'number' && typeof b === 'number') {
                if (b === 0) throw kerr('остаток от деления на ноль — это уже ящерская магия.', e.line);
                return a % b;
              }
              break;
            case '==': return a === b || !!(a && b && a.__struct && b.__struct && fmt(a) === fmt(b));
            case '!=': return !(a === b);
            case '<': case '<=': case '>': case '>=':
              if (typeof a === 'number' && typeof b === 'number') {
                return e.op === '<' ? a < b : e.op === '<=' ? a <= b : e.op === '>' ? a > b : a >= b;
              }
              if (typeof a === 'string' && typeof b === 'string') {
                return e.op === '<' ? a < b : e.op === '<=' ? a <= b : e.op === '>' ? a > b : a >= b;
              }
              break;
          }
          throw kerr(`«${e.op}» не работает с ${typename(a)} и ${typename(b)}.`, e.line);
        }
        case 'call': {
          const args = e.args.map(a => evalExpr(a, scope));
          let callee;
          if (e.callee.type === 'ident') callee = scope.lookup(e.callee.name, e.line).value;
          else callee = evalExpr(e.callee, scope);
          if (callee && callee.__native) return callee.__native(args, e.line);
          if (!callee || !callee.__func) throw kerr(`«${e.callee.name || 'это'}» не дело — вызвать нельзя.`, e.line);
          return callFunc(callee.__func, args, e.line);
        }
      }
      throw kerr('непонятное выражение. Летопись требует ясности.', e.line);
    }
    function callFunc(f, args, line) {
      if (args.length !== f.params.length)
        throw kerr(`дело «${f.name}» ждёт ${f.params.length} доводов, а дали ${args.length}.`, line);
      const local = new Env(env);
      f.params.forEach((p, idx) => {
        local.declare(p.name, checkType(args[idx], p.type, line), p.type, line);
      });
      try {
        execBlock(f.body, local, true);
      } catch (sig) {
        if (sig instanceof ReturnSignal) return sig.value;
        if (sig instanceof HoydaSignal) return undefined;
        throw sig;
      }
      return undefined;
    }
    function execBlock(body, scope, isFunc) {
      for (const st of body) execStmt(st, scope, isFunc);
    }
    function execStmt(st, scope, isFunc) {
      tick(st.line);
      switch (st.type) {
        case 'vardecl': {
          let v;
          if (st.init) {
            v = evalExpr(st.init, scope);
            if (v && v.__struct && st.init.type === 'ident') {
              const src = scope.lookup(st.init.name, st.line);
              src.moved = true;
            }
          } else {
            if (st.immutable) throw kerr(`твердь «${st.name}» без значения не куют.`, st.line);
            v = st.vtype === 'слово' ? '' : st.vtype === 'розсуд' ? false : st.vtype === 'целина' || st.vtype === 'дробь' ? 0 : st.vtype === 'дружина' ? [] : undefined;
            if (v === undefined) throw kerr(`«${st.name}» без значения и без типа — так только ящеры пишут.`, st.line);
          }
          if (st.vtype && v && v.__struct) throw kerr('род нельзя записать в целина/слово. Ты что, ящер?', st.line);
          scope.declare(st.name, checkType(v, st.vtype, st.line), st.vtype, st.line, !!st.immutable);
          return;
        }
        case 'assign': {
          const v = evalExpr(st.value, scope);
          if (v && v.__struct) throw kerr('род — не число, его не переписать. Заведи новый через «:=».', st.line);
          if (st.target.kind === 'ident') scope.assign(st.target.name, v, st.line);
          else if (st.target.kind === 'index') {
            const obj = evalExpr(st.target.object, scope);
            const idx = evalExpr(st.target.index, scope);
            if (!Array.isArray(obj)) throw kerr('писать по номеру можно только в дружину.', st.line);
            if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= obj.length)
              throw kerr(`В дружине нет витязя под номером ${fmt(idx)}. Садись за сказки.`, st.line);
            obj[idx] = v;
          } else {
            const obj = evalExpr(st.target.object, scope);
            if (!obj || !obj.__struct || !(st.target.property in obj.fields))
              throw kerr(`некуда писать «${st.target.property}» — такого поля нет.`, st.line);
            const def = structs.get(obj.__struct);
            const fd = def && def.fields.find(f => f.name === st.target.property);
            obj.fields[st.target.property] = checkType(v, fd ? fd.type : null, st.line);
          }
          return;
        }
        case 'move': {
          const src = scope.lookup(st.from, st.line);
          const v = src.value;
          if (!v || typeof v !== 'object' || !v.__struct) throw kerr('Отдать можно только род. Остальное и так твоё.', st.line);
          scope.declare(st.to, v, src.type, st.line);
          src.moved = true;
          return;
        }
        case 'hoyda': throw new HoydaSignal();
        case 'print': {
          const args = st.args.map(a => evalExpr(a, scope));
          if (!args.length) { output.push(''); return; }
          let s = fmt(args[0]);
          let k = 1;
          s = s.replace(/\{\}/g, () => (k < args.length ? fmt(args[k++]) : '{}'));
          while (k < args.length) s += ' ' + fmt(args[k++]);
          output.push(s);
          return;
        }
        case 'expr': evalExpr(st.expr, scope); return;
        case 'if': {
          for (const br of st.branches) {
            if (truthy(evalExpr(br.cond, scope), st.line)) { execBlock(br.body, new Env(scope), isFunc); return; }
          }
          if (st.elseBody) execBlock(st.elseBody, new Env(scope), isFunc);
          return;
        }
        case 'while': {
          const loopScope = new Env(scope);
          while (truthy(evalExpr(st.cond, loopScope), st.line)) {
            tick(st.line);
            try { execBlock(st.body, new Env(loopScope), isFunc); }
            catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (sig instanceof ContinueSignal) continue;
              throw sig;
            }
          }
          return;
        }
        case 'for': {
          const loopScope = new Env(scope);
          if (st.init) execStmt(st.init, loopScope, isFunc);
          while (st.cond === null || truthy(evalExpr(st.cond, loopScope), st.line)) {
            tick(st.line);
            let brk = false;
            try { execBlock(st.body, new Env(loopScope), isFunc); }
            catch (sig) {
              if (sig instanceof BreakSignal) brk = true;
              else if (!(sig instanceof ContinueSignal)) throw sig;
            }
            if (brk) break;
            if (st.step) execStmt(st.step, loopScope, isFunc);
          }
          return;
        }
        case 'break': throw new BreakSignal();
        case 'continue': throw new ContinueSignal();
        case 'return': {
          if (!isFunc) throw kerr('«воздать» можно только из «дело», а не из «вече».', st.line);
          throw new ReturnSignal(st.expr ? evalExpr(st.expr, scope) : undefined);
        }
      }
      throw kerr('летопись сломалась на неизвестном слове.', st.line);
    }
    // Small built-ins for the guides
    env.declare('длина', { __native: (args, line) => {
      if (args.length !== 1) throw kerr('длина() ждёт один довод.', line);
      if (typeof args[0] !== 'string' && !Array.isArray(args[0])) throw kerr('длина() меряет слово или дружину, а не это.', line);
      return args[0].length;
    }}, 'дело', 0);
    env.declare('добавить', { __native: (args, line) => {
      if (args.length !== 2) throw kerr('добавить() ждёт дружину и нового витязя.', line);
      if (!Array.isArray(args[0])) throw kerr('добавить() первым доводом ждёт дружину.', line);
      args[0].push(args[1]);
      return undefined;
    }}, 'дело', 0);
    env.declare('испить', { __native: (args, line) => {
      if (args.length !== 0) throw kerr('испить() — один глоток, без доводов.', line);
      return 10;
    }}, 'дело', 0);

    try {
      execBlock(program.main, env, false);
    } catch (sig) {
      if (!(sig instanceof HoydaSignal)) {
        try { sig.partialOutput = output; } catch (_) {}
        throw sig;
      }
    }
    output.push('Гойда!');
    return output;
  }

  const LIZARD_WORDS = {
    'import': 'Ящерская повадка: «import». У нас один свиток, без зависимостей.',
    'from': 'Ящерская повадка: «from». У нас один свиток, без зависимостей.',
    'def': 'Ящерская повадка: «def». Дела называй по-нашему.',
    'class': 'Ящерская повадка: «class». Род — наше слово.',
    'lambda': 'Ящерская повадка: «lambda». Дело называй делом.',
    'pass': 'Ящерская повадка: «pass». У нас «дальше» и «стоп».',
    'print': 'Ящерская повадка: «print». Молвить — наше слово.',
    'None': 'Ящерская повадка: «None». Есть «ничто».',
    'True': 'Ящерская повадка: «True». Правда и кривда — наши.',
    'False': 'Ящерская повадка: «False». Правда и кривда — наши.',
    'elif': 'Ящерская повадка: «elif». У нас «отнюдь».'
  };
  function run(source) {
    try {
      const tokens = tokenize(String(source || ''));
      let lizards = 0;
      const bad = [];
      for (const t of tokens) {
        if (t.type === 'ident' && Object.prototype.hasOwnProperty.call(LIZARD_WORDS, t.value)) {
          lizards++;
          bad.push(t);
        }
      }
      if (bad.length) {
        return { ok: false, output: [], checks: { rod: true, sovest: false, lizards }, error: LIZARD_WORDS[bad[0].value], line: bad[0].line };
      }
      const parser = new Parser(tokens);
      const program = parser.parseProgram();
      const output = execute(program, {});
      return { ok: true, output, hoyda: true, checks: { rod: true, sovest: true, lizards: 0 }, error: null, line: null };
    } catch (e) {
      if (e instanceof Krivda) {
        return { ok: false, output: e.partialOutput || [], checks: { rod: true, sovest: false, lizards: 0 }, error: e.message, line: e.line || null };
      }
      throw e;
    }
  }

  const examples = [
    {
      id: 'slava', tab: 'Первая твердь', file: 'первая_твердь.руст',
      note: 'Твердь не гнётся: выковал — держи. Гойда — печать успеха.',
      code: `// первая твердь
вече {
    твердь привет := "Горн разожжён.";
    молвить(привет);
    гойда;
}`
    },
    {
      id: 'schet', tab: 'Счёт и вода', file: 'счёт_и_вода.руст',
      note: 'Числа в ядре; испить() — один глоток и десятичок к силе.',
      code: `// счёт и вода
вече {
    целина рать = десятичок;
    целина сила = сорок + испить();
    молвить("В дружине {} богатырей. Сила: {}.", рать, сила);
    покуда (рать > ноль) {
        рать = рать - целковый;
    }
    гойда;
}`
    },
    {
      id: 'koli', tab: 'Коли да покуда', file: 'квас_и_код.руст',
      note: '«коли» — если, «покуда» — пока. «стоп» останавливает цикл, «дальше» идёт дальше.',
      code: `// квас и код
вече {
    целина квас = ноль;
    покуда (квас < четвертушка) {
        квас = квас + целковый;
        молвить("Нацедили {} кружек кваса.", квас);
    }
    коли (квас == четвертушка) {
        молвить("Квас готов. Можно и код писать.");
    } отнюдь {
        молвить("Квас не вышел.");
    }
    гойда;
}`
    },
    {
      id: 'bogatyr', tab: 'Богатырь', file: 'богатырь.руст',
      note: '«род» — своя структура. «отдать» передаёт богатыря новому имени по чести.',
      code: `род Богатырь {
    имя: слово,
    сила: целина
}

вече {
    Илья := Богатырь { имя: "Илья", сила: сорок };
    отдать Илья -> витязь;
    молвить("{} готов к бою. Сила: {}.", витязь.имя, витязь.сила);
    гойда;
}`
    },
    {
      id: 'druzhina', tab: 'Дружина', file: 'дружина.руст',
      note: 'Дружина — список. Первый — под номером ноль; длина() и добавить() под рукой.',
      code: `вече {
    дружина рать = ["Илья", "Добрыня", "Алёша"];
    добавить(рать, "Вольга");
    молвить("В дружине {} витязей.", длина(рать));
    молвить("Первый: {}, последний: {}.", рать[ноль], рать[длина(рать) - целковый]);
    гойда;
}`
    },
    {
      id: 'tverd', tab: 'Твердь', file: 'твердь.руст',
      note: 'Твердь — присяга переменной: выковал — держи, перековать не выйдет.',
      code: `вече {
    твердь закон := "Чужое не берём";
    молвить(закон);
    гойда;
}`
    },
    {
      id: 'krivda', tab: 'Кривда', file: 'кривда.руст',
      note: 'Проверка рода: отдал богатыря другому — не трогай. Печь не пропустит.',
      code: `род Богатырь {
    имя: слово,
    сила: целина
}

вече {
    а := Богатырь { имя: "Добрыня", сила: десятичок };
    б := а;
    молвить(а.имя);
}`
    }
  ];
  return { VERSION, NUMERALS, run, examples, _parse: (src) => new Parser(tokenize(String(src))).parseProgram() };
});

/* CLI: node rust.js печь <файл.руст> | node rust.js пример <id> */
if (typeof require !== 'undefined' && require.main === module) {
  const fs = require('fs');
  const path = require('path');
  const api = module.exports;
  const args = process.argv.slice(2);
  const usage = () => {
    console.log(`РУСт ${api.VERSION} — Первый словянский язык написания ведических программ

  руст печь <файл.руст>     выковать твердь и запустить
  руст пример               показать примеры
  руст пример <id>          запустить пример (slava, schet, koli, bogatyr, druzhina, tverd, krivda)
  руст --version

Гойда!`);
  };
  if (!args.length || args[0] === '--help' || args[0] === '-h') { usage(); process.exit(0); }
  if (args[0] === '--version') { console.log('РУСт ' + api.VERSION); process.exit(0); }
  if (args[0] === 'пример' || args[0] === 'examples') {
    if (!args[1]) {
      for (const ex of api.examples) console.log(`${ex.id.padEnd(8)} ${ex.tab} — ${ex.file}`);
      process.exit(0);
    }
    const ex = api.examples.find(e => e.id === args[1]);
    if (!ex) { console.error('Нет такого жития: ' + args[1]); process.exit(2); }
    printResult(api.run(ex.code), ex.file);
    process.exit(0);
  }
  const file = args[0] === 'печь' ? args[1] : args[0];
  if (!file) { usage(); process.exit(2); }
  let src;
  try { src = fs.readFileSync(path.resolve(file), 'utf8'); }
  catch (e) { console.error('Кривда: не могу прочесть «' + file + '».'); process.exit(2); }
  printResult(api.run(src), path.basename(file));
}

function printResult(res, name) {
  if (!res.ok) {
    for (const line of res.output || []) console.log(line);
    const where = res.line ? ` (строка ${res.line})` : '';
    console.error(`Кривда${where}: ${res.error}`);
    process.exit(1);
  }
  for (const line of res.output) console.log(line);
}
