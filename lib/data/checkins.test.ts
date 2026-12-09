import { describe, expect, it } from "vitest";
import { each } from "../i18n";
import { briefing } from "./registers";
import { seed } from "./store";
import { flaggedCheckins, type Checkin } from "./checkins";

const TODAY = "2026-11-27";
const at = (d: string) => Date.parse(`${d}T09:00:00Z`);
const ci = (patientId: string, date: string, said: Checkin["said"]): Checkin => ({ id: `${patientId}-${date}`, patientId, date, at: at(date), said });

describe("the woman's check-in between visits", () => {
  it("flags a danger sign, call-now signs first", () => {
    const db = seed(TODAY);
    const flags = flaggedCheckins([ci("p2", "2026-11-26", ["headache"]), ci("p3", "2026-11-27", ["bleeding"]), ci("p4", "2026-11-27", [])], db.visits, TODAY);
    expect(flags.map((f) => [f.checkin.patientId, f.level])).toEqual([["p3", "call"], ["p2", "see"]]);
  });

  it("forgets old check-ins, all-well answers, and ones a visit has dealt with", () => {
    const db = seed(TODAY);
    const visit = { ...db.visits[0], patientId: "p2", createdAt: at("2026-11-27") + 1 };
    expect(flaggedCheckins([ci("p1", "2026-11-20", ["fever"])], db.visits, TODAY)).toEqual([]);
    expect(flaggedCheckins([ci("p2", "2026-11-26", ["fever"]), ci("p2", "2026-11-27", [])], db.visits, TODAY)).toEqual([]);
    expect(flaggedCheckins([ci("p2", "2026-11-27", ["fever"])], [visit], TODAY)).toEqual([]);
  });

  it("opens the morning briefing with her, in every language", () => {
    const db = seed(TODAY);
    const line = briefing({ today: TODAY, patients: db.patients, visits: db.visits, checkins: [ci("p1", "2026-11-26", ["headache"])] });
    expect(line.text.en.startsWith('Sunita Devi said "')).toBe(true);
    expect(line.text.en).toContain("See her first today.");
    expect(line.text.hi.startsWith("सुनीता देवी ने फ़ोन चेक-इन में")).toBe(true);
    const all = each(() => "");
    for (const l of Object.keys(all) as (keyof typeof all)[]) expect(line.text[l].length).toBeGreaterThan(20);
  });
});

import { cells, headers, shareText, sheetRows, unsentCount } from "./export";

describe("the register page for the ANM", () => {
  it("has a row per visit this month with the paper register's columns", () => {
    const db = seed(TODAY);
    const rows = sheetRows(db, TODAY.slice(0, 7));
    expect(rows.length).toBe(db.visits.filter((v) => v.date.startsWith("2026-11")).length);
    expect(headers("en")).toHaveLength(cells(rows[0], "en").length);
    const text = shareText(db, TODAY, "hi");
    expect(text.startsWith("*एएनसी रजिस्टर का पन्ना*")).toBe(true);
    expect(text).toContain("1. ");
  });

  it("counts visits recorded since the page was last sent", () => {
    const db = seed(TODAY);
    expect(unsentCount(db, undefined)).toBe(db.visits.length);
    expect(unsentCount(db, Math.max(...db.visits.map((v) => v.createdAt)))).toBe(0);
  });
});
