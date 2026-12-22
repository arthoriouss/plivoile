// Faithful PDF copies. The pages of the original keep their own content:
// fonts, drawings, images and layout. Only the glyphs of each protected value
// leave the content stream; its code is written in their place, inside the
// same line, so that the rest of the line follows it. A restoration does the
// reverse, in the original font when that font holds every letter of the
// value.
//
// Nothing else of the file is kept: no metadata, bookmarks, links, forms,
// attachments, structure tree or alternate texts. Whatever this module cannot
// read with certainty throws `Unsupported`, and the copy is made as page
// images instead (pdfRead.ts). The caller also reads the result back and
// compares its text with the expected one before using it.
import { unzlibSync, inflateSync, zlibSync } from "fflate";

export class Unsupported extends Error {}
const no = (why: string): never => {
  throw new Unsupported(why);
};

// ---------------------------------------------------------------------------
// Objects

export class PName {
  constructor(public name: string) {}
}
export class PRef {
  constructor(
    public num: number,
    public gen: number,
  ) {}
}
export class PStr {
  constructor(public bytes: Uint8Array) {}
}
export class POp {
  constructor(public op: string) {}
}
export type Dict = Map<string, Value>;
export class PStream {
  constructor(
    public dict: Dict,
    public data: Uint8Array,
  ) {}
}
export type Value =
  null | boolean | number | PName | PRef | PStr | Value[] | Dict | PStream;

const isSpace = (c: number) =>
  c === 0 || c === 9 || c === 10 || c === 12 || c === 13 || c === 32;
const isDelim = (c: number) =>
  c === 40 ||
  c === 41 ||
  c === 60 ||
  c === 62 ||
  c === 91 ||
  c === 93 ||
  c === 123 ||
  c === 125 ||
  c === 47 ||
  c === 37;
const latin1 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 8192)
    s += String.fromCharCode(...b.subarray(i, i + 8192));
  return s;
};

type Token = Value | POp | { open: string } | { close: string };

/** Reads PDF tokens from `pos`; objects and content streams alike. */
export class Lexer {
  constructor(
    public b: Uint8Array,
    public pos = 0,
  ) {}
  skip() {
    const b = this.b;
    while (this.pos < b.length) {
      const c = b[this.pos];
      if (isSpace(c)) this.pos++;
      else if (c === 37) {
        while (this.pos < b.length && b[this.pos] !== 10 && b[this.pos] !== 13)
          this.pos++;
      } else break;
    }
  }
  /** Next raw token, or undefined at the end. */
  token(): Token | undefined {
    this.skip();
    const b = this.b;
    if (this.pos >= b.length) return undefined;
    const c = b[this.pos];
    if (c === 47) {
      let i = ++this.pos,
        name = "";
      while (i < b.length && !isSpace(b[i]) && !isDelim(b[i])) {
        if (b[i] === 35 && i + 2 < b.length) {
          name += String.fromCharCode(
            parseInt(latin1(b.subarray(i + 1, i + 3)), 16),
          );
          i += 3;
        } else name += String.fromCharCode(b[i++]);
      }
      this.pos = i;
      return new PName(name);
    }
    if (c === 40) return this.literal();
    if (c === 60) {
      if (b[this.pos + 1] === 60) {
        this.pos += 2;
        return { open: "<<" };
      }
      const end = b.indexOf(62, this.pos);
      if (end < 0) no("hex string");
      const hex = latin1(b.subarray(this.pos + 1, end)).replace(/\s/g, "");
      this.pos = end + 1;
      const padded = hex.length % 2 ? hex + "0" : hex;
      const out = new Uint8Array(padded.length / 2);
      for (let i = 0; i < out.length; i++) {
        const v = parseInt(padded.slice(2 * i, 2 * i + 2), 16);
        if (Number.isNaN(v)) no("hex string");
        out[i] = v;
      }
      return new PStr(out);
    }
    if (c === 62) {
      if (b[this.pos + 1] !== 62) no("stray >");
      this.pos += 2;
      return { close: ">>" };
    }
    if (c === 91) {
      this.pos++;
      return { open: "[" };
    }
    if (c === 93) {
      this.pos++;
      return { close: "]" };
    }
    if (c === 123 || c === 125) {
      this.pos++;
      return new POp(String.fromCharCode(c));
    }
    let i = this.pos;
    while (i < b.length && !isSpace(b[i]) && !isDelim(b[i])) i++;
    if (i === this.pos) no("unexpected byte");
    const word = latin1(b.subarray(this.pos, i));
    this.pos = i;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) return Number(word);
    if (word === "true") return true;
    if (word === "false") return false;
    if (word === "null") return null;
    return new POp(word);
  }
  private literal(): PStr {
    const b = this.b;
    const out: number[] = [];
    let depth = 1,
      i = this.pos + 1;
    while (i < b.length) {
      const c = b[i++];
      if (c === 92) {
        const e = b[i++];
        const map: Record<number, number> = {
          110: 10,
          114: 13,
          116: 9,
          98: 8,
          102: 12,
          40: 40,
          41: 41,
          92: 92,
        };
        if (e in map) out.push(map[e]);
        else if (e >= 48 && e <= 55) {
          let v = e - 48;
          for (let k = 0; k < 2 && b[i] >= 48 && b[i] <= 55; k++)
            v = v * 8 + b[i++] - 48;
          out.push(v & 255);
        } else if (e === 13) {
          if (b[i] === 10) i++;
        } else if (e !== 10) out.push(e);
      } else if (c === 40) {
        depth++;
        out.push(c);
      } else if (c === 41) {
        if (--depth === 0) break;
        out.push(c);
      } else out.push(c);
    }
    if (depth) no("open string");
    this.pos = i;
    return new PStr(Uint8Array.from(out));
  }
  /** A whole value: arrays, dictionaries and `n g R` references included. */
  value(first?: Token): Value {
    const t = first === undefined ? this.token() : first;
    if (t === undefined) return no("end of data");
    if (t instanceof POp) return no("unexpected " + t.op);
    if (typeof t === "object" && t !== null && "open" in t) {
      if (t.open === "[") {
        const items: Value[] = [];
        for (;;) {
          const n = this.token();
          if (n && typeof n === "object" && "close" in n) {
            if (n.close !== "]") no("bad array");
            return items;
          }
          items.push(this.value(n));
        }
      }
      const dict: Dict = new Map();
      for (;;) {
        const k = this.token();
        if (k && typeof k === "object" && "close" in k) {
          if (k.close !== ">>") no("bad dictionary");
          return dict;
        }
        if (!(k instanceof PName)) return no("bad key");
        dict.set(k.name, this.value());
      }
    }
    if (typeof t === "object" && t !== null && "close" in t)
      return no("unexpected close");
    if (typeof t === "number" && Number.isInteger(t) && t >= 0) {
      const save = this.pos;
      const g = this.token();
      if (typeof g === "number" && Number.isInteger(g)) {
        const r = this.token();
        if (r instanceof POp && r.op === "R") return new PRef(t, g);
      }
      this.pos = save;
    }
    return t as Value;
  }
}

// ---------------------------------------------------------------------------
// Document

const fieldOf = (d: Dict | undefined, key: string) => d?.get(key);

export class Doc {
  private offsets = new Map<number, number>();
  private packed = new Map<number, [number, number]>();
  private cache = new Map<number, Value>();
  private loading = new Set<number>();
  trailer: Dict = new Map();

  constructor(public bytes: Uint8Array) {
    const tail = latin1(bytes.subarray(Math.max(0, bytes.length - 2048)));
    const m =
      /startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail.trimEnd() + "\n") ??
      /startxref\s+(\d+)/.exec(tail);
    if (!m) no("no startxref");
    const seen = new Set<number>();
    let at: number | undefined = Number(m![1]);
    while (at !== undefined) {
      if (seen.has(at)) no("xref loop");
      seen.add(at);
      at = this.section(at);
    }
    if (this.trailer.has("Encrypt")) no("encrypted");
  }

  /** Reads one xref section, newest first; returns the previous one. */
  private section(at: number): number | undefined {
    const lx = new Lexer(this.bytes, at);
    const first = lx.token();
    let trailer: Dict;
    if (first instanceof POp && first.op === "xref") {
      for (;;) {
        const t = lx.token();
        if (t instanceof POp && t.op === "trailer") break;
        const count = lx.token();
        if (typeof t !== "number" || typeof count !== "number")
          no("bad xref table");
        for (let i = 0; i < (count as number); i++) {
          const off = lx.token(),
            _gen = lx.token(),
            kind = lx.token();
          void _gen;
          if (typeof off !== "number" || !(kind instanceof POp)) no("bad xref");
          const num = (t as number) + i;
          if (kind instanceof POp && kind.op === "n" && !this.known(num))
            this.offsets.set(num, off as number);
          else if (!this.known(num)) this.offsets.set(num, -1);
        }
      }
      const v = lx.value();
      if (!(v instanceof Map)) return no("bad trailer");
      trailer = v;
      const hybrid = trailer.get("XRefStm");
      if (typeof hybrid === "number") this.section(hybrid);
    } else {
      // Cross-reference stream: "n g obj << ... >> stream".
      lx.pos = at;
      const obj = this.objectAt(at);
      if (
        !(obj instanceof PStream) ||
        fieldOf(obj.dict, "Type") instanceof PName === false
      )
        no("bad xref stream");
      const s = obj as PStream;
      trailer = s.dict;
      const w = s.dict.get("W");
      if (!Array.isArray(w) || w.length !== 3) return no("bad /W");
      const widths = w as number[];
      const size = s.dict.get("Size") as number;
      const index = (s.dict.get("Index") as number[] | undefined) ?? [0, size];
      const data = this.decode(s);
      const row = widths[0] + widths[1] + widths[2];
      let p = 0;
      const read = (n: number) => {
        let v = 0;
        for (let k = 0; k < n; k++) v = v * 256 + data[p++];
        return v;
      };
      for (let k = 0; k < index.length; k += 2)
        for (let i = 0; i < index[k + 1]; i++) {
          if (p + row > data.length) no("short xref stream");
          const type = widths[0] ? read(widths[0]) : 1;
          const a = read(widths[1]),
            c = read(widths[2]);
          const num = index[k] + i;
          if (this.known(num)) continue;
          if (type === 1) this.offsets.set(num, a);
          else if (type === 2) this.packed.set(num, [a, c]);
          else this.offsets.set(num, -1);
        }
    }
    for (const [k, v] of trailer)
      if (!this.trailer.has(k)) this.trailer.set(k, v);
    const prev = trailer.get("Prev");
    return typeof prev === "number" ? prev : undefined;
  }
  private known(num: number) {
    return this.offsets.has(num) || this.packed.has(num);
  }

  private objectAt(at: number): Value {
    const lx = new Lexer(this.bytes, at);
    const n = lx.token(),
      g = lx.token(),
      o = lx.token();
    if (
      typeof n !== "number" ||
      typeof g !== "number" ||
      !(o instanceof POp) ||
      o.op !== "obj"
    )
      no("bad object header");
    const v = lx.value();
    const save = lx.pos;
    const s = lx.token();
    if (s instanceof POp && s.op === "stream") {
      if (!(v instanceof Map)) return no("stream without dictionary");
      let start = lx.pos;
      if (this.bytes[start] === 13) start++;
      if (this.bytes[start] === 10) start++;
      let length = v.get("Length");
      if (length instanceof PRef) length = this.get(length);
      let end: number;
      if (typeof length === "number" && start + length <= this.bytes.length) {
        end = start + length;
        const after = new Lexer(this.bytes, end).token();
        if (!(after instanceof POp && after.op === "endstream")) end = -1;
      } else end = -1;
      if (end < 0) {
        const found = latin1(this.bytes.subarray(start)).indexOf("endstream");
        if (found < 0) no("no endstream");
        end = start + found;
        while (end > start && isSpace(this.bytes[end - 1])) end--;
      }
      return new PStream(v, this.bytes.subarray(start, end));
    }
    lx.pos = save;
    return v;
  }

  get(v: Value | undefined): Value {
    if (!(v instanceof PRef)) return v ?? null;
    const num = v.num;
    if (this.cache.has(num)) return this.cache.get(num)!;
    if (this.loading.has(num)) no("reference loop");
    this.loading.add(num);
    let out: Value = null;
    const off = this.offsets.get(num);
    if (off !== undefined && off >= 0) out = this.objectAt(off);
    else {
      const p = this.packed.get(num);
      if (p) out = this.fromStream(p[0], p[1], num);
    }
    this.loading.delete(num);
    this.cache.set(num, out);
    return out;
  }
  dict(v: Value | undefined): Dict | undefined {
    const o = this.get(v);
    if (o instanceof Map) return o;
    if (o instanceof PStream) return o.dict;
    return undefined;
  }
  private fromStream(stm: number, index: number, num: number): Value {
    const s = this.get(new PRef(stm, 0));
    if (!(s instanceof PStream)) return no("bad object stream");
    const data = this.decode(s);
    const n = s.dict.get("N") as number,
      first = s.dict.get("First") as number;
    const lx = new Lexer(data, 0);
    let offset = -1;
    for (let i = 0; i < n; i++) {
      const on = lx.token(),
        oo = lx.token();
      if (i === index) {
        if (on !== num) no("object stream mismatch");
        offset = oo as number;
      }
    }
    if (offset < 0) no("object not in stream");
    return new Lexer(data, first + offset).value();
  }

  /** Decoded data of a stream: Flate, with or without PNG predictors, and
   * the ASCII85 and hex wrappers some generators put around it. */
  decode(s: PStream): Uint8Array {
    const f = s.dict.get("Filter");
    const filters = (Array.isArray(f) ? f : f ? [f] : []).map((x) =>
      x instanceof PName ? x.name : no("bad filter"),
    );
    const p = s.dict.get("DecodeParms");
    const parms = Array.isArray(p) ? p : [p];
    let data = s.data;
    filters.forEach((name, i) => {
      if (name === "ASCII85Decode" || name === "A85") {
        data = ascii85(data);
        return;
      }
      if (name === "ASCIIHexDecode" || name === "AHx") {
        data = asciiHex(data);
        return;
      }
      if (name !== "FlateDecode" && name !== "Fl") no("filter " + name);
      try {
        data = unzlibSync(data);
      } catch {
        try {
          data = inflateSync(data.subarray(2));
        } catch {
          no("bad flate data");
        }
      }
      const dp = this.get(parms[i] as Value);
      if (dp instanceof Map) data = unpredict(data, dp);
    });
    return data;
  }
}

/** ASCII base-85 data, up to its `~>` end mark. */
export function ascii85(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  const group: number[] = [];
  const flush = (n: number) => {
    let v = 0;
    for (let k = 0; k < 5; k++) v = v * 85 + (group[k] ?? 84);
    if (v > 0xffffffff) no("bad ASCII85 data");
    for (let k = 0; k < n; k++) out.push((v >>> (24 - 8 * k)) & 255);
    group.length = 0;
  };
  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    if (isSpace(c)) continue;
    if (c === 126) {
      if (data[i + 1] !== 62) no("bad ASCII85 data");
      if (group.length === 1) no("bad ASCII85 data");
      if (group.length) flush(group.length - 1);
      return Uint8Array.from(out);
    }
    if (c === 122 && !group.length) {
      out.push(0, 0, 0, 0);
      continue;
    }
    if (c < 33 || c > 117) no("bad ASCII85 data");
    group.push(c - 33);
    if (group.length === 5) flush(4);
  }
  return no("bad ASCII85 data");
}

/** Hexadecimal data, up to its `>` end mark. */
export function asciiHex(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let high = -1;
  for (const c of data) {
    if (isSpace(c)) continue;
    if (c === 62) {
      if (high >= 0) out.push(high << 4);
      return Uint8Array.from(out);
    }
    const v =
      c >= 48 && c <= 57
        ? c - 48
        : c >= 65 && c <= 70
          ? c - 55
          : c >= 97 && c <= 102
            ? c - 87
            : no("bad hex data");
    if (high < 0) high = v;
    else {
      out.push((high << 4) | v);
      high = -1;
    }
  }
  return no("bad hex data");
}

function unpredict(data: Uint8Array, dp: Dict): Uint8Array {
  const predictor = (dp.get("Predictor") as number) ?? 1;
  if (predictor === 1) return data;
  if (predictor < 10) return no("TIFF predictor");
  const colors = (dp.get("Colors") as number) ?? 1;
  const bpc = (dp.get("BitsPerComponent") as number) ?? 8;
  const columns = (dp.get("Columns") as number) ?? 1;
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
  const row = Math.ceil((colors * bpc * columns) / 8);
  const rows = Math.floor(data.length / (row + 1));
  const out = new Uint8Array(rows * row);
  for (let r = 0; r < rows; r++) {
    const type = data[r * (row + 1)];
    const src = data.subarray(r * (row + 1) + 1, (r + 1) * (row + 1));
    const at = r * row;
    for (let i = 0; i < row; i++) {
      const left = i >= bpp ? out[at + i - bpp] : 0;
      const up = r ? out[at - row + i] : 0;
      const ul = r && i >= bpp ? out[at - row + i - bpp] : 0;
      let v = src[i];
      if (type === 1) v += left;
      else if (type === 2) v += up;
      else if (type === 3) v += (left + up) >> 1;
      else if (type === 4) {
        const pa = Math.abs(up - ul),
          pb = Math.abs(left - ul),
          pc = Math.abs(left + up - 2 * ul);
        v += pa <= pb && pa <= pc ? left : pb <= pc ? up : ul;
      } else if (type !== 0) no("bad predictor row");
      out[at + i] = v & 255;
    }
  }
  return out;
}

/** Pages in order, with what they inherit from the page tree. */
export function pagesOf(doc: Doc) {
  const root = doc.dict(doc.trailer.get("Root"));
  const pages: { ref: PRef; dict: Dict; inherited: Dict }[] = [];
  const walk = (ref: Value | undefined, inherited: Dict, depth: number) => {
    if (depth > 32) no("page tree too deep");
    const node = doc.dict(ref);
    if (!node) return no("bad page tree");
    const own: Dict = new Map(inherited);
    for (const k of ["Resources", "MediaBox", "CropBox", "Rotate"])
      if (node.has(k)) own.set(k, node.get(k)!);
    const kids = doc.get(node.get("Kids"));
    if (Array.isArray(kids)) for (const k of kids) walk(k, own, depth + 1);
    else if (ref instanceof PRef)
      pages.push({ ref, dict: node, inherited: own });
    else no("bad page");
  };
  walk(fieldOf(root, "Pages"), new Map(), 0);
  return pages;
}

// ---------------------------------------------------------------------------
// Fonts

/** Glyph names of Windows-1252, from 0x20: enough for most Differences. */
const names1252 = (
  "space exclam quotedbl numbersign dollar percent ampersand quotesingle " +
  "parenleft parenright asterisk plus comma hyphen period slash zero one two " +
  "three four five six seven eight nine colon semicolon less equal greater " +
  "question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z bracketleft " +
  "backslash bracketright asciicircum underscore grave a b c d e f g h i j k l " +
  "m n o p q r s t u v w x y z braceleft bar braceright asciitilde - Euro - " +
  "quotesinglbase florin quotedblbase ellipsis dagger daggerdbl circumflex " +
  "perthousand Scaron guilsinglleft OE - Zcaron - - quoteleft quoteright " +
  "quotedblleft quotedblright bullet endash emdash tilde trademark scaron " +
  "guilsinglright oe - zcaron Ydieresis nbspace exclamdown cent sterling " +
  "currency yen brokenbar section dieresis copyright ordfeminine " +
  "guillemotleft logicalnot sfthyphen registered macron degree plusminus " +
  "twosuperior threesuperior acute mu paragraph periodcentered cedilla " +
  "onesuperior ordmasculine guillemotright onequarter onehalf threequarters " +
  "questiondown Agrave Aacute Acircumflex Atilde Adieresis Aring AE Ccedilla " +
  "Egrave Eacute Ecircumflex Edieresis Igrave Iacute Icircumflex Idieresis " +
  "Eth Ntilde Ograve Oacute Ocircumflex Otilde Odieresis multiply Oslash " +
  "Ugrave Uacute Ucircumflex Udieresis Yacute Thorn germandbls agrave aacute " +
  "acircumflex atilde adieresis aring ae ccedilla egrave eacute ecircumflex " +
  "edieresis igrave iacute icircumflex idieresis eth ntilde ograve oacute " +
  "ocircumflex otilde odieresis divide oslash ugrave uacute ucircumflex " +
  "udieresis yacute thorn ydieresis"
).split(" ");
const cp1252 = new TextDecoder("windows-1252");
const glyphNames = new Map<string, string>();
names1252.forEach((n, i) => {
  if (n !== "-") glyphNames.set(n, cp1252.decode(Uint8Array.of(0x20 + i)));
});
glyphNames.set("space", " ");
glyphNames.set("nbspace", " ");
glyphNames.set("fi", "fi");
glyphNames.set("fl", "fl");
glyphNames.set("ff", "ff");
glyphNames.set("ffi", "ffi");
glyphNames.set("ffl", "ffl");
glyphNames.set("minus", "−");
glyphNames.set("quoteright", "’");
function unicodeOfName(name: string) {
  const known = glyphNames.get(name);
  if (known !== undefined) return known;
  const uni = /^uni([0-9A-F]{4})+$/.exec(name);
  if (uni)
    return name
      .slice(3)
      .match(/.{4}/g)!
      .map((h) => String.fromCharCode(parseInt(h, 16)))
      .join("");
  const u = /^u([0-9A-F]{4,6})$/.exec(name);
  if (u) return String.fromCodePoint(parseInt(u[1], 16));
  const base = name.split(".")[0];
  if (base !== name && glyphNames.has(base)) return glyphNames.get(base)!;
  return no("glyph name " + name);
}

function baseEncoding(name: string | undefined): (code: number) => string {
  if (name === "WinAnsiEncoding")
    return (c) => (c >= 32 ? cp1252.decode(Uint8Array.of(c)) : "");
  if (name === "MacRomanEncoding") {
    const mac = new TextDecoder("macintosh");
    return (c) => (c >= 32 ? mac.decode(Uint8Array.of(c)) : "");
  }
  if (name === "StandardEncoding" || name === undefined)
    return (c) => {
      if (c === 0x27) return "’";
      if (c === 0x60) return "‘";
      if (c >= 32 && c < 127) return String.fromCharCode(c);
      return no("standard encoding beyond ASCII");
    };
  return no("encoding " + name);
}

/** UTF-16BE bytes of a ToUnicode destination. */
const utf16 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i + 1 < b.length; i += 2)
    s += String.fromCharCode((b[i] << 8) | b[i + 1]);
  return s;
};
const codeOf = (b: Uint8Array) => b.reduce((v, x) => v * 256 + x, 0);

function toUnicode(doc: Doc, v: Value | undefined) {
  const s = doc.get(v);
  if (!(s instanceof PStream)) return undefined;
  const lx = new Lexer(doc.decode(s));
  const map = new Map<number, string>();
  const stack: Value[] = [];
  for (let t = lx.token(); t !== undefined; t = lx.token()) {
    if (t instanceof POp) {
      if (t.op === "endbfchar")
        for (let i = 0; i + 1 < stack.length; i += 2) {
          const [src, dst] = [stack[i], stack[i + 1]];
          if (src instanceof PStr && dst instanceof PStr)
            map.set(codeOf(src.bytes), utf16(dst.bytes));
        }
      else if (t.op === "endbfrange")
        for (let i = 0; i + 2 < stack.length; i += 3) {
          const [lo, hi, dst] = [stack[i], stack[i + 1], stack[i + 2]];
          if (!(lo instanceof PStr) || !(hi instanceof PStr)) continue;
          const a = codeOf(lo.bytes),
            z = codeOf(hi.bytes);
          if (z - a > 65535) no("huge bfrange");
          for (let c = a; c <= z; c++) {
            if (dst instanceof PStr) {
              const d = Uint8Array.from(dst.bytes);
              d[d.length - 1] += c - a;
              map.set(c, utf16(d));
            } else if (Array.isArray(dst) && dst[c - a] instanceof PStr)
              map.set(c, utf16((dst[c - a] as PStr).bytes));
          }
        }
      stack.length = 0;
    } else if (t && typeof t === "object" && "open" in t) {
      stack.push(lx.value(t));
    } else if (t && typeof t === "object" && "close" in t) no("bad cmap");
    else stack.push(t as Value);
  }
  return map;
}

export type Font = {
  /** Code length in bytes: 1 for simple fonts, 2 for Identity-H. */
  bytes: number;
  unicode: (code: number) => string;
  /** Advance in 1/1000 of the font size. */
  width: (code: number) => number;
  /** Code of a character when the font has it, with its glyph. */
  encode: (ch: string) => number | undefined;
  style: number;
  family: Family;
  ours: boolean;
  /** The font program is in the file, maybe only the glyphs it shows. */
  embedded: boolean;
  /** Codes the document shows with this font: their glyphs exist. */
  used: Set<number>;
};
export type Family = "sans" | "serif" | "mono";
export type Measure = (text: string, style: number, family: Family) => number;

const flagsOf = (d: Dict | undefined) => (d?.get("Flags") as number) ?? 0;
function styleOf(base: string, descriptor: Dict | undefined) {
  const flags = flagsOf(descriptor);
  const weight = (descriptor?.get("FontWeight") as number) ?? 0;
  let style = 0;
  if (
    /bold|black|heavy|semibold|demi/i.test(base) ||
    flags & (1 << 18) ||
    weight >= 600
  )
    style |= 1;
  if (/italic|oblique/i.test(base) || flags & (1 << 6)) style |= 2;
  return style;
}
function familyOf(base: string, descriptor: Dict | undefined): Family {
  const flags = flagsOf(descriptor);
  if (/courier|mono/i.test(base) || flags & 1) return "mono";
  if (
    /times|serif|roman|georgia|garamond|cambria/i.test(base) &&
    !/sans/i.test(base)
  )
    return "serif";
  if (flags & 2 && !/sans|arial|helvetica|calibri/i.test(base)) return "serif";
  return "sans";
}

const standard14 =
  /^(Helvetica|Arial|Times|TimesNewRoman|Courier|CourierNew)([,-].*)?$/;

const isEmbedded = (d: Dict | undefined) =>
  !!d && (d.has("FontFile") || d.has("FontFile2") || d.has("FontFile3"));

export function readFont(doc: Doc, ref: Value, measure: Measure): Font {
  const d = doc.dict(ref);
  if (!d) return no("bad font");
  const subtype = (d.get("Subtype") as PName | undefined)?.name;
  const base = ((d.get("BaseFont") as PName | undefined)?.name ?? "").replace(
    /^[A-Z]{6}\+/,
    "",
  );
  const ours = d.get("PlivoileCode") === true;
  const uni = toUnicode(doc, d.get("ToUnicode"));
  const reverse = (forward: (c: number) => string, max: number) => {
    const out = new Map<string, number>();
    for (let c = 0; c <= max; c++) {
      let u: string;
      try {
        u = forward(c);
      } catch {
        continue;
      }
      if ([...u].length === 1 && !out.has(u)) out.set(u, c);
    }
    return out;
  };
  if (subtype === "Type0") {
    const enc = d.get("Encoding");
    if (!(enc instanceof PName) || enc.name !== "Identity-H")
      return no("CID encoding");
    const kids = doc.get(d.get("DescendantFonts"));
    const cid = Array.isArray(kids) ? doc.dict(kids[0]) : undefined;
    if (!cid || !uni) return no("CID font without ToUnicode");
    const descriptor = doc.dict(cid.get("FontDescriptor"));
    const embedded = isEmbedded(descriptor);
    const dw = (cid.get("DW") as number) ?? 1000;
    const widths = new Map<number, number>();
    const w = doc.get(cid.get("W"));
    if (Array.isArray(w))
      for (let i = 0; i < w.length;) {
        const first = doc.get(w[i]) as number;
        const next = doc.get(w[i + 1]);
        if (Array.isArray(next)) {
          next.forEach((x, k) => widths.set(first + k, doc.get(x) as number));
          i += 2;
        } else {
          const last = next as number,
            value = doc.get(w[i + 2]) as number;
          if (last - first > 65535) no("huge W range");
          for (let c = first; c <= last; c++) widths.set(c, value);
          i += 3;
        }
      }
    const unicode = (c: number) => uni.get(c) ?? "";
    let rev: Map<string, number> | undefined;
    return {
      bytes: 2,
      unicode,
      width: (c) => widths.get(c) ?? dw,
      encode: (ch) => {
        rev ??= new Map(
          [...uni]
            .filter(([, u]) => [...u].length === 1)
            .map(([c, u]) => [u, c]),
        );
        return rev.get(ch);
      },
      style: styleOf(base, descriptor),
      family: familyOf(base, descriptor),
      ours: false,
      embedded,
      used: new Set(),
    };
  }
  if (subtype !== "Type1" && subtype !== "TrueType" && subtype !== "MMType1")
    return no("font " + subtype);
  const descriptor = doc.dict(d.get("FontDescriptor"));
  const embedded = isEmbedded(descriptor);
  const style = styleOf(base, descriptor);
  const family = familyOf(base, descriptor);
  const enc = doc.get(d.get("Encoding"));
  let differences: Value[] = [];
  let encName: string | undefined;
  if (enc instanceof PName) encName = enc.name;
  else if (enc instanceof Map) {
    const b = enc.get("BaseEncoding");
    encName = b instanceof PName ? b.name : undefined;
    const diff = doc.get(enc.get("Differences"));
    if (Array.isArray(diff)) differences = diff;
  }
  const diffs = new Map<number, string>();
  let at = 0;
  for (const x of differences) {
    if (typeof x === "number") at = x;
    else if (x instanceof PName) diffs.set(at++, x.name);
  }
  const fallback =
    uni && !encName && !differences.length ? undefined : baseEncoding(encName);
  const unicode = (c: number) => {
    const u = uni?.get(c);
    if (u !== undefined) return u;
    const n = diffs.get(c);
    if (n !== undefined) return unicodeOfName(n);
    if (!fallback) return no("code without unicode");
    return fallback(c);
  };
  const first = (d.get("FirstChar") as number) ?? 0;
  const ws = doc.get(d.get("Widths"));
  const missing = (descriptor?.get("MissingWidth") as number) ?? 0;
  let width: (c: number) => number;
  if (Array.isArray(ws))
    width = (c) => {
      const v = doc.get(ws[c - first]);
      return typeof v === "number" ? v : missing;
    };
  else if (standard14.test(base) && !descriptor?.has("FontFile2")) {
    const cache = new Map<number, number>();
    width = (c) => {
      if (!cache.has(c))
        cache.set(c, measure(unicode(c), style, family) * 1000);
      return cache.get(c)!;
    };
  } else return no("font without widths");
  let rev: Map<string, number> | undefined;
  return {
    bytes: 1,
    unicode,
    width,
    encode: (ch) => (rev ??= reverse(unicode, 255)).get(ch),
    style,
    family,
    ours,
    embedded,
    used: new Set(),
  };
}

// ---------------------------------------------------------------------------
// Content streams

export type Op = {
  op: string;
  args: Value[];
  /** Byte range of the operator and its operands in the stream. */
  start: number;
  end: number;
};

export function parseContent(data: Uint8Array): Op[] {
  const lx = new Lexer(data);
  const ops: Op[] = [];
  let args: Value[] = [];
  let start = -1;
  for (;;) {
    lx.skip();
    const at = lx.pos;
    const t = lx.token();
    if (t === undefined) break;
    if (start < 0) start = at;
    if (t instanceof POp) {
      if (t.op === "BI") {
        // Inline image: its dictionary up to ID, then raw data up to EI.
        for (;;) {
          const k = lx.token();
          if (k === undefined) no("open inline image");
          if (k instanceof POp && k.op === "ID") break;
          lx.value(k);
        }
        let i = lx.pos + 1;
        for (; i + 1 < data.length; i++)
          if (
            data[i] === 69 &&
            data[i + 1] === 73 &&
            isSpace(data[i - 1]) &&
            (i + 2 >= data.length ||
              isSpace(data[i + 2]) ||
              isDelim(data[i + 2]))
          )
            break;
        if (i + 1 >= data.length) no("open inline image");
        lx.pos = i + 2;
      }
      ops.push({ op: t.op, args, start, end: lx.pos });
      args = [];
      start = -1;
    } else args.push(lx.value(t));
  }
  if (args.length) no("operands without operator");
  return ops;
}

export type Matrix = [number, number, number, number, number, number];
const mul = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];
const apply = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];
function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det) return no("flat matrix");
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}

type TextState = {
  font?: Font;
  fontName?: string;
  size: number;
  tc: number;
  tw: number;
  th: number;
  rise: number;
  leading: number;
};
/** One glyph shown by the page, in drawing order. */
export type Glyph = {
  /** Index of its show operator in the page content, -1 inside a form. */
  op: number;
  /** Index among the elements of that operator (strings and kerning). */
  el: number;
  code: number;
  raw: Uint8Array;
  unicode: string;
  /** Displacement along the line, text space, horizontal scaling included. */
  tx: number;
  /** Text space to user space at the glyph origin, font size excluded. */
  m: Matrix;
  state: TextState;
  /** Text state before the font of the glyph was chosen. */
  before: TextState;
  /**
   * Glyphs of one chain are placed one after the other: no text positioning
   * between them. Changing the width of one moves those after it.
   */
  chain: number;
};
type Box = [number, number, number, number];

type Walk = {
  glyphs: Glyph[];
  images: Box[];
  /** Elements of each show operator: glyph indices or kerning numbers. */
  elements: Map<number, (number | { kern: number })[]>;
};

function boxOf(m: Matrix, x0: number, y0: number, x1: number, y1: number): Box {
  const pts = [
    apply(m, x0, y0),
    apply(m, x1, y0),
    apply(m, x0, y1),
    apply(m, x1, y1),
  ];
  return [
    Math.min(...pts.map((p) => p[0])),
    Math.min(...pts.map((p) => p[1])),
    Math.max(...pts.map((p) => p[0])),
    Math.max(...pts.map((p) => p[1])),
  ];
}

/** Follows the content of a page: where each glyph lands, and the images. */
export function walk(
  doc: Doc,
  ops: Op[],
  resources: Dict | undefined,
  measure: Measure,
  fonts = new Map<string, Font>(),
): Walk {
  const out: Walk = { glyphs: [], images: [], elements: new Map() };
  let chain = 0;
  const run = (
    ops: Op[],
    res: Dict | undefined,
    ctm0: Matrix,
    top: boolean,
    depth: number,
  ) => {
    if (depth > 8) no("forms too deep");
    let ctm = ctm0;
    const stack: Matrix[] = [];
    let ts: TextState = { size: 0, tc: 0, tw: 0, th: 1, rise: 0, leading: 0 };
    const tstack: TextState[] = [];
    let before = ts;
    let tm: Matrix = [1, 0, 0, 1, 0, 0],
      tlm: Matrix = tm;
    const fontRes = doc.dict(res?.get("Font"));
    const xobjects = doc.dict(res?.get("XObject"));
    const fontOf = (name: string) => {
      const ref = fontRes?.get(name);
      if (!ref) return no("missing font " + name);
      const key = ref instanceof PRef ? "r" + ref.num : top + name + depth;
      if (!fonts.has(key)) fonts.set(key, readFont(doc, ref, measure));
      return fonts.get(key)!;
    };
    const move = (x: number, y: number) => {
      chain++;
      tlm = mul([1, 0, 0, 1, x, y], tlm);
      tm = tlm;
    };
    const show = (i: number, items: Value[]) => {
      const f = ts.font;
      if (!f) return no("text without font");
      const els: (number | { kern: number })[] = [];
      for (const item of items) {
        if (typeof item === "number") {
          const tx = (-item / 1000) * ts.size * ts.th;
          tm = mul([1, 0, 0, 1, tx, 0], tm);
          els.push({ kern: item });
          continue;
        }
        if (!(item instanceof PStr)) return no("bad string");
        const b = item.bytes;
        if (b.length % f.bytes) no("odd code length");
        for (let k = 0; k < b.length; k += f.bytes) {
          const raw = b.subarray(k, k + f.bytes);
          const code = codeOf(raw);
          const space = f.bytes === 1 && code === 32 ? ts.tw : 0;
          const tx = ((f.width(code) / 1000) * ts.size + ts.tc + space) * ts.th;
          const m = mul(tm, ctm);
          const g: Glyph = {
            op: top ? i : -1,
            el: els.length,
            code,
            raw,
            unicode: f.unicode(code),
            tx,
            m: mul([1, 0, 0, 1, 0, ts.rise], m),
            state: ts,
            before,
            chain,
          };
          f.used.add(code);
          els.push(out.glyphs.length);
          out.glyphs.push(g);
          tm = mul([1, 0, 0, 1, tx, 0], tm);
        }
      }
      if (top) out.elements.set(i, els);
    };
    ops.forEach((o, i) => {
      const a = o.args;
      const n = (k: number) => {
        const v = a[k];
        return typeof v === "number" ? v : no("bad operand for " + o.op);
      };
      switch (o.op) {
        case "q":
          stack.push(ctm);
          tstack.push(ts);
          break;
        case "Q":
          ctm = stack.pop() ?? ctm0;
          ts = tstack.pop() ?? ts;
          break;
        case "cm":
          ctm = mul([n(0), n(1), n(2), n(3), n(4), n(5)], ctm);
          break;
        case "BT":
          chain++;
          tm = tlm = [1, 0, 0, 1, 0, 0];
          break;
        case "Tc":
          ts = { ...ts, tc: n(0) };
          break;
        case "Tw":
          ts = { ...ts, tw: n(0) };
          break;
        case "Tz":
          ts = { ...ts, th: n(0) / 100 };
          break;
        case "TL":
          ts = { ...ts, leading: n(0) };
          break;
        case "Ts":
          ts = { ...ts, rise: n(0) };
          break;
        case "Tf": {
          const name = a[0];
          if (!(name instanceof PName)) return no("bad Tf");
          before = ts;
          ts = {
            ...ts,
            font: fontOf(name.name),
            fontName: name.name,
            size: n(1),
          };
          break;
        }
        case "Td":
          move(n(0), n(1));
          break;
        case "TD":
          ts = { ...ts, leading: -n(1) };
          move(n(0), n(1));
          break;
        case "Tm":
          chain++;
          tm = tlm = [n(0), n(1), n(2), n(3), n(4), n(5)];
          break;
        case "T*":
          move(0, -ts.leading);
          break;
        case "Tj":
          show(i, [a[0]]);
          break;
        case "'":
          move(0, -ts.leading);
          show(i, [a[0]]);
          break;
        case '"':
          ts = { ...ts, tw: n(0), tc: n(1) };
          move(0, -ts.leading);
          show(i, [a[2]]);
          break;
        case "TJ":
          if (!Array.isArray(a[0])) return no("bad TJ");
          show(i, a[0]);
          break;
        case "BI":
          out.images.push(boxOf(ctm, 0, 0, 1, 1));
          break;
        case "gs": {
          const gs = doc.dict(
            doc.dict(res?.get("ExtGState"))?.get((a[0] as PName)?.name),
          );
          if (gs?.has("Font")) no("font in graphics state");
          break;
        }
        case "BDC":
        case "DP": {
          const tag = a[0];
          if (tag instanceof PName && tag.name === "OC") no("optional content");
          break;
        }
        case "Do": {
          const name = a[0];
          if (!(name instanceof PName)) return no("bad Do");
          const x = doc.get(xobjects?.get(name.name));
          if (!(x instanceof PStream)) return no("missing XObject");
          const sub = (x.dict.get("Subtype") as PName | undefined)?.name;
          if (x.dict.has("OC")) no("optional content");
          if (sub === "Image") out.images.push(boxOf(ctm, 0, 0, 1, 1));
          else if (sub === "Form") {
            const fm = (doc.get(x.dict.get("Matrix")) as number[] | null) ?? [
              1, 0, 0, 1, 0, 0,
            ];
            const fres = doc.dict(x.dict.get("Resources")) ?? res;
            run(
              parseContent(doc.decode(x)),
              fres,
              mul(fm as Matrix, ctm),
              false,
              depth + 1,
            );
          } else no("XObject " + sub);
          break;
        }
        case "d0":
        case "d1":
          no("glyph procedure");
      }
    });
  };
  run(ops, resources, [1, 0, 0, 1, 0, 0], true, 0);
  return out;
}

// ---------------------------------------------------------------------------
// Editing

/** A change in the text of one pdf.js run: `[start, end)` becomes `text`. */
export type Edit = { item: number; start: number; end: number; text: string };

export const strip = (s: string) =>
  s.normalize("NFKC").replace(/[\s\u00ad\u200b\ufeff]/g, "");

/**
 * Glyph ranges of the edits. The text of the glyphs must be the text pdf.js
 * read, character for character once spaces are left out; otherwise the page
 * is not understood well enough to be edited.
 */
export function locate(glyphs: Glyph[], items: string[], edits: Edit[]) {
  const owner: number[] = [];
  glyphs.forEach((g, i) => {
    for (let n = [...strip(g.unicode)].length; n > 0; n--) owner.push(i);
  });
  const chars: { item: number; at: number }[] = [];
  let text = "";
  items.forEach((s, item) => {
    [...s].forEach((ch, at) => {
      const kept = strip(ch);
      for (const c of kept) {
        chars.push({ item, at });
        text += c;
      }
    });
  });
  const shown = glyphs.map((g) => strip(g.unicode)).join("");
  if (shown !== text) no("text does not match");
  return edits.map((e) => {
    const inside = chars
      .map((c, k) =>
        c.item === e.item && c.at >= e.start && c.at < e.end ? k : -1,
      )
      .filter((k) => k >= 0);
    if (!inside.length) return { first: -1, last: -1, text: e.text };
    const first = owner[inside[0]],
      last = owner[inside[inside.length - 1]];
    // A glyph shared with the text around (a ligature) cannot be split.
    const kFirst = owner.indexOf(first),
      kLast = owner.lastIndexOf(last);
    if (kFirst < inside[0] || kLast > inside[inside.length - 1])
      no("value inside a ligature");
    return { first, last, text: e.text };
  });
}

const fmt = (n: number) => {
  if (!Number.isFinite(n)) return no("bad number");
  const s = n.toFixed(4).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
};
const hexOf = (b: ArrayLike<number>) =>
  "<" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("") + ">";
const nameOut = (n: string) =>
  "/" +
  [...n]
    .map((ch) => {
      const c = ch.charCodeAt(0);
      return c < 33 || c > 126 || "()<>[]{}/%#".includes(ch)
        ? "#" + c.toString(16).padStart(2, "0")
        : ch;
    })
    .join("");

export const codeFonts = [
  "Helvetica",
  "Helvetica-Bold",
  "Helvetica-Oblique",
  "Helvetica-BoldOblique",
];
const ourName = (style: number) => "PvCode" + (style & 3);
const toCp1252 = new Map<string, number>();
for (let c = 32; c < 256; c++) {
  const u = cp1252.decode(Uint8Array.of(c));
  if (u !== "�" && !toCp1252.has(u)) toCp1252.set(u, c);
}

type Range = { first: number; last: number; text: string };

/**
 * New content of a page. Each range of glyphs leaves the stream and its text
 * is written where it began: a code in Helvetica, a restored value in the
 * font of the text around the code when that font has every letter. What is
 * placed after it on the same chain follows it; glyphs of the range placed on
 * their own leave their place empty, so that what follows them does not move.
 */
export function rewrite(
  data: Uint8Array,
  ops: Op[],
  w: Walk,
  ranges: Range[],
  measure: Measure,
): Uint8Array {
  const { glyphs } = w;
  const gone = new Set<number>();
  const starts = new Map<number, Range>();
  for (const r of ranges) {
    if (r.first < 0) continue;
    for (let g = r.first; g <= r.last; g++) {
      if (gone.has(g)) no("overlapping values");
      if (glyphs[g].op < 0) no("value inside a form");
      gone.add(g);
    }
    starts.set(r.first, r);
  }
  // Values drawn over a picture may be in the picture too.
  for (const g of gone) {
    const gl = glyphs[g];
    const s = gl.state.size;
    const box = boxOf(gl.m, 0, -0.2 * s, gl.tx, 0.9 * s);
    for (const im of w.images)
      if (box[0] < im[2] && im[0] < box[2] && box[1] < im[3] && im[1] < box[3])
        no("value over an image");
  }
  // Glyphs of a value that follow its new text on the same chain close up
  // behind it.
  const closed = new Set<number>();
  for (const e of gone) {
    for (
      let k = e;
      k >= 0 && gone.has(k) && glyphs[k].chain === glyphs[e].chain;
      k--
    )
      if (starts.get(k)?.text) {
        closed.add(e);
        break;
      }
  }
  // The right edge of the text that runs the same way, and where the line of
  // a glyph goes on: the next text placed on its own. Up to half an em of the
  // blank before that text is kept, or a minus sign there would read as the
  // hyphen of a longer value.
  const edgeOf = (g: Glyph) => {
    const inv = invert(g.m);
    const len = Math.hypot(g.m[0], g.m[1]);
    let edge = -Infinity,
      next = Infinity,
      end = 0;
    glyphs.forEach((o, k) => {
      const cross = o.m[0] * g.m[1] - o.m[1] * g.m[0];
      const dot = o.m[0] * g.m[0] + o.m[1] * g.m[1];
      if (dot <= 0 || Math.abs(cross) > 0.01 * len * Math.hypot(o.m[0], o.m[1]))
        return;
      const [x, y] = apply(inv, o.m[4], o.m[5]);
      edge = Math.max(edge, x + o.tx);
      if (o.chain === g.chain) end = Math.max(end, x + o.tx);
      if (gone.has(k) || o.chain === g.chain) return;
      if (Math.abs(y) < 0.5 * g.state.size && x > 0.01)
        next = Math.min(next, x);
    });
    const gap = Math.max(0, Math.min(0.5 * g.state.size, next - end));
    return { room: Math.min(next - gap, edge), bounded: next - gap <= edge };
  };

  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  let at = 0;
  const emit = (s: string) => parts.push(enc.encode(s));
  const stateOps = (s: TextState) =>
    `${nameOut(s.fontName!)} ${fmt(s.size)} Tf ${fmt(s.tc)} Tc ${fmt(s.tw)} Tw ${fmt(s.th * 100)} Tz`;

  ops.forEach((o, i) => {
    let rewritten: string | undefined;
    if (o.op === "BDC") rewritten = `${nameOut((o.args[0] as PName).name)} BMC`;
    else if (o.op === "DP")
      rewritten = `${nameOut((o.args[0] as PName).name)} MP`;
    const els = w.elements.get(i);
    if (els && els.some((e) => typeof e === "number" && gone.has(e))) {
      const lines: string[] = [];
      if (o.op === "'") lines.push("T*");
      if (o.op === '"')
        lines.push(
          `${fmt(o.args[0] as number)} Tw ${fmt(o.args[1] as number)} Tc T*`,
        );
      let arr: string[] = [];
      let pending = 0;
      const flush = () => {
        if (pending) arr.push(fmt(pending));
        pending = 0;
        if (arr.length) lines.push("[" + arr.join(" ") + "] TJ");
        arr = [];
      };
      els.forEach((e, j) => {
        if (typeof e !== "number") {
          // Kerning inside a value that closes up goes with it.
          const prev = els
            .slice(0, j)
            .reverse()
            .find((x) => typeof x === "number");
          const after = els.slice(j + 1).find((x) => typeof x === "number");
          if (
            typeof prev === "number" &&
            typeof after === "number" &&
            (closed.has(prev) || !!starts.get(prev)?.text) &&
            closed.has(after)
          )
            return;
          pending += e.kern;
          return;
        }
        const g = glyphs[e];
        const r = starts.get(e);
        if (r && r.text) {
          // Write the new text here; what follows in this operator comes
          // right after it.
          flush();
          lines.push(insert(g, r, e));
          return;
        }
        if (gone.has(e)) {
          // Keep the place of what follows, unless the value was written
          // here: then the line closes up behind it.
          if (!closed.has(e))
            pending += (-g.tx * 1000) / (g.state.size * g.state.th || 1);
          return;
        }
        if (pending) arr.push(fmt(pending));
        pending = 0;
        arr.push(hexOf(g.raw));
      });
      if (arr.length) {
        if (pending) arr.push(fmt(pending));
        pending = 0;
        lines.push("[" + arr.join(" ") + "] TJ");
      } else if (pending) lines.push(`[${fmt(pending)}] TJ`);
      rewritten = lines.join("\n");
    }
    if (rewritten !== undefined) {
      parts.push(data.subarray(at, o.start));
      emit(rewritten);
      at = o.end;
    }
  });
  parts.push(data.subarray(at));

  function insert(g: Glyph, r: Range, index: number) {
    // The text state of the value: for a code we wrote, the one before it.
    // An embedded font may hold only the glyphs the document shows.
    const restoring = !!g.state.font?.ours;
    const base = restoring ? g.before : g.state;
    const font = base.font!;
    const chars = [...r.text.normalize("NFC")];
    const own =
      restoring &&
      !font.ours &&
      chars.every((ch) => {
        const c = font.encode(ch);
        return (
          c !== undefined &&
          font.width(c) > 0 &&
          (!font.embedded || font.used.has(c))
        );
      });
    let bytes: number[] = [],
      width = 0;
    let name: string, tc: number, tw: number;
    if (own) {
      for (const ch of chars) {
        const c = font.encode(ch)!;
        if (font.bytes === 2) bytes.push(c >> 8, c & 255);
        else bytes.push(c);
        width +=
          (font.width(c) / 1000) * base.size +
          base.tc +
          (font.bytes === 1 && c === 32 ? base.tw : 0);
      }
      name = base.fontName!;
      tc = base.tc;
      tw = base.tw;
    } else {
      bytes = chars.map(
        (ch) => toCp1252.get(ch) ?? no("character outside Windows-1252"),
      );
      width = measure(r.text, font.style, "sans") * base.size;
      name = ourName(font.style);
      tc = 0;
      tw = 0;
    }
    // Narrow the text, down to 55 %, when the line has no room for it. Then,
    // rather than write over the next text, make it smaller, down to half.
    let rest = 0;
    glyphs.forEach((o, k) => {
      if (k > index && o.chain === g.chain && !gone.has(k)) rest += o.tx;
    });
    const { room, bounded } = edgeOf(g);
    const fit = (room - rest) / (width * base.th) || 1;
    const scale = Math.min(1, Math.max(0.55, fit));
    const smaller = bounded ? Math.min(1, Math.max(0.5, fit / 0.55)) : 1;
    const cur = g.state;
    return [
      `${nameOut(name)} ${fmt(base.size * smaller)} Tf ${fmt(tc * smaller)} Tc ${fmt(tw * smaller)} Tw ${fmt(base.th * scale * 100)} Tz`,
      `${hexOf(bytes)} Tj`,
      stateOps(cur),
    ].join("\n");
  }

  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let k = 0;
  for (const p of parts) {
    out.set(p, k);
    k += p.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Output

const dropped = new Set([
  "Metadata",
  "PieceInfo",
  "LastModified",
  "StructParent",
  "StructParents",
  "AF",
  "OPI",
]);

/**
 * A new PDF holding the given pages, their resources and nothing else; forms
 * lose their marked-content properties too.
 */
export function editPdf(
  data: Uint8Array,
  items: string[][],
  edits: Edit[][],
  measure: Measure,
): Uint8Array {
  const doc = new Doc(data);
  const pages = pagesOf(doc);
  if (pages.length !== items.length) no("page count");
  const enc = new TextEncoder();
  const objects: (string | [string, Uint8Array])[] = [];
  const ids = new Map<number, number>();
  const alloc = () => {
    objects.push("");
    return objects.length;
  };
  const ser = (v: Value): string => {
    if (v === null) return "null";
    if (typeof v === "boolean") return String(v);
    if (typeof v === "number") return fmt(v);
    if (v instanceof PName) return nameOut(v.name);
    if (v instanceof PStr) return hexOf(v.bytes);
    // Negative references point to objects of the new file.
    if (v instanceof PRef) return (v.num < 0 ? -v.num : copy(v)) + " 0 R";
    if (Array.isArray(v)) return "[" + v.map(ser).join(" ") + "]";
    if (v instanceof PStream) return no("inline stream");
    return (
      "<<" +
      [...v]
        .filter(([k]) => !dropped.has(k))
        .map(([k, x]) => nameOut(k) + " " + ser(x))
        .join(" ") +
      ">>"
    );
  };
  const streamOut = (s: PStream): [string, Uint8Array] => {
    const sub = (s.dict.get("Subtype") as PName | undefined)?.name;
    let dict = new Map(s.dict);
    let body = s.data;
    if (sub === "Form") {
      const raw = doc.decode(s);
      body = zlibSync(scrub(raw, parseContent(raw)));
      dict.set("Filter", new PName("FlateDecode"));
      dict.delete("DecodeParms");
    }
    dict.set("Length", body.length);
    dict = new Map([...dict].filter(([k]) => !dropped.has(k)));
    return [ser(dict), body];
  };
  function copy(ref: PRef): number {
    const known = ids.get(ref.num);
    if (known) return known;
    const id = alloc();
    ids.set(ref.num, id);
    const v = doc.get(ref);
    objects[id - 1] = v instanceof PStream ? streamOut(v) : ser(v);
    return id;
  }

  const catalog = alloc(),
    tree = alloc();
  const ourFonts = codeFonts.map((base, style) => {
    const widths: string[] = [];
    for (let c = 32; c < 256; c++) {
      const u = cp1252.decode(Uint8Array.of(c));
      widths.push(fmt(u === "�" ? 0 : measure(u, style, "sans") * 1000));
    }
    const id = alloc();
    objects[id - 1] =
      `<< /Type /Font /Subtype /Type1 /BaseFont /${base} /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 255 /Widths [${widths.join(" ")}] /PlivoileCode true >>`;
    return id;
  });
  const kids: number[] = [];
  // Every page is read before any is written: the glyphs a font shows
  // anywhere in the document are known to exist in it.
  const fonts = new Map<string, Font>();
  const read = pages.map((p) => {
    const res = doc.dict(p.inherited.get("Resources"));
    const contents = doc.get(p.dict.get("Contents"));
    const streams = (
      Array.isArray(contents) ? contents : contents ? [contents] : []
    ).map((c) => {
      const s = doc.get(c);
      return s instanceof PStream ? doc.decode(s) : no("bad contents");
    });
    const joined = new Uint8Array(
      streams.reduce((k, s) => k + s.length + 1, 0),
    );
    let k = 0;
    for (const s of streams) {
      joined.set(s, k);
      joined[k + s.length] = 10;
      k += s.length + 1;
    }
    const ops = parseContent(joined);
    return { res, joined, ops, w: walk(doc, ops, res, measure, fonts) };
  });
  pages.forEach((p, n) => {
    const { res, joined, ops, w } = read[n];
    const ranges = locate(w.glyphs, items[n], edits[n]);
    const body = ranges.length
      ? rewrite(joined, ops, w, ranges, measure)
      : joined;
    const final = scrub(body, parseContent(body));

    const resources: Dict = new Map(res ?? []);
    resources.delete("Properties");
    const fontDict: Dict = new Map(doc.dict(res?.get("Font")) ?? []);
    ourFonts.forEach((id, style) => {
      // A copy we made already has them: they are written anew.
      const old = fontDict.get(ourName(style));
      if (old && doc.dict(old)?.get("PlivoileCode") !== true)
        no("font name taken");
      fontDict.set(ourName(style), new PRef(-id, 0));
    });
    resources.set("Font", fontDict);
    const content = alloc();
    const z = zlibSync(final);
    objects[content - 1] = [
      `<< /Length ${z.length} /Filter /FlateDecode >>`,
      z,
    ];
    const page = alloc();
    const box = (key: string) => {
      const v = doc.get(p.inherited.get(key));
      return Array.isArray(v) ? `/${key} ${ser(v.map((x) => doc.get(x)))}` : "";
    };
    const rotate = doc.get(p.inherited.get("Rotate"));
    const group = p.dict.get("Group");
    objects[page - 1] =
      `<< /Type /Page /Parent ${tree} 0 R ${box("MediaBox")} ${box("CropBox")}` +
      (typeof rotate === "number" ? ` /Rotate ${fmt(rotate)}` : "") +
      (group ? ` /Group ${ser(group)}` : "") +
      ` /Resources ${ser(resources)} /Contents ${content} 0 R >>`;
    kids.push(page);
  });
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R >>`;
  objects[tree - 1] =
    `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;

  const chunks: Uint8Array[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const b = typeof part === "string" ? enc.encode(part) : part;
    chunks.push(b);
    length += b.length;
  };
  push("%PDF-1.7\n");
  push(Uint8Array.of(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a));
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(length);
    push(`${i + 1} 0 obj\n`);
    if (typeof o === "string") push(o);
    else {
      push(o[0] + "\nstream\n");
      push(o[1]);
      push("\nendstream");
    }
    push("\nendobj\n");
  });
  const xref = length;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const off of offsets)
    push(String(off).padStart(10, "0") + " 00000 n \n");
  push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Marked content keeps its tags, never its properties (alternate texts). */
function scrub(data: Uint8Array, ops: Op[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  let at = 0;
  for (const o of ops) {
    if (o.op !== "BDC" && o.op !== "DP") continue;
    const tag = o.args[0];
    if (!(tag instanceof PName)) return no("bad marked content");
    if (tag.name === "OC") no("optional content");
    parts.push(data.subarray(at, o.start));
    parts.push(
      enc.encode(`${nameOut(tag.name)} ${o.op === "BDC" ? "BMC" : "MP"}`),
    );
    at = o.end;
  }
  parts.push(data.subarray(at));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let k = 0;
  for (const p of parts) {
    out.set(p, k);
    k += p.length;
  }
  return out;
}
