import { parseCsv, toCsv } from "./csv";

describe("parseCsv", () => {
  it("reads a simple file", () => {
    expect(parseCsv("name,unit\nCement,BAG\nSand,M3")).toEqual([
      ["name", "unit"],
      ["Cement", "BAG"],
      ["Sand", "M3"],
    ]);
  });

  it("handles quoted fields containing commas", () => {
    expect(parseCsv('name,description\nRebar,"12mm, high tensile"')).toEqual([
      ["name", "description"],
      ["Rebar", "12mm, high tensile"],
    ]);
  });

  it("handles escaped quotes", () => {
    expect(parseCsv('name\n"6"" pipe"')).toEqual([["name"], ['6" pipe']]);
  });

  it("handles newlines inside a quoted field", () => {
    expect(parseCsv('name,spec\nBlock,"line one\nline two"')).toEqual([
      ["name", "spec"],
      ["Block", "line one\nline two"],
    ]);
  });

  it("strips the BOM Excel writes", () => {
    expect(parseCsv("﻿name\nCement")[0]).toEqual(["name"]);
  });

  it("skips blank lines", () => {
    expect(parseCsv("name\n\nCement\n\n")).toEqual([["name"], ["Cement"]]);
  });

  it("tolerates CRLF line endings", () => {
    expect(parseCsv("name,unit\r\nCement,BAG\r\n")).toEqual([
      ["name", "unit"],
      ["Cement", "BAG"],
    ]);
  });
});

describe("toCsv", () => {
  it("quotes only the fields that need it", () => {
    const csv = toCsv(["name", "note"], [{ name: "Cement", note: "plain" }, { name: "Rebar", note: "12mm, high tensile" }]);
    expect(csv).toBe('name,note\nCement,plain\nRebar,"12mm, high tensile"');
  });

  it("escapes embedded quotes and renders nullish as empty", () => {
    expect(toCsv(["a"], [{ a: 'say "hi"' }, { a: null }, {}])).toBe('a\n"say ""hi"""\n\n');
  });

  it("round-trips through parseCsv", () => {
    const rows = [{ name: 'Odd, "value"', unit: "M3" }];
    const parsed = parseCsv(toCsv(["name", "unit"], rows));
    expect(parsed[1]).toEqual(['Odd, "value"', "M3"]);
  });
});
