import { describe, expect, it } from "vitest";
import { defaultLocalBase } from "../../src/base/local-base.ts";
import { importName } from "../../src/rules/import-name.ts";

const base = defaultLocalBase();
const check = (name: string, ecosystem: "npm" | "pypi" = "pypi") =>
  importName({ ecosystem, name, base });

describe("IMPORT_NAME", () => {
  it.each([
    ["cv2", "opencv-python"],
    ["sklearn", "scikit-learn"],
    ["PIL", "pillow"],
    ["yaml", "pyyaml"],
    ["bs4", "beautifulsoup4"],
    ["Speech_Recognition", "SpeechRecognition"],
  ])("%s → %s", (name, target) => {
    const [finding] = check(name);
    expect(finding?.code).toBe("IMPORT_NAME");
    expect(finding?.evidence.target).toBe(target);
  });

  it("não marca o pacote certo nem alternativas legítimas", () => {
    expect(check("opencv-python")).toEqual([]);
    expect(check("scikit-learn")).toEqual([]);
    expect(check("jwt")).toEqual([]);
    expect(check("psycopg2")).toEqual([]);
  });

  it("não se aplica ao npm", () => {
    expect(check("cv2", "npm")).toEqual([]);
  });
});
