import assert from "node:assert/strict";
import { test } from "node:test";
import { governmentsIn, monthOf } from "./data";

test("every month belongs to one president, the one who took over last", () => {
  const terms = governmentsIn(monthOf([2014, 1]), monthOf([2027, 2]));
  assert.deepEqual(terms.map((g) => [g.name, g.from, g.to]), [
    ["Dilma 1", monthOf([2014, 1]), monthOf([2014, 12])],
    ["Dilma 2", monthOf([2015, 1]), monthOf([2016, 4])],
    ["Temer", monthOf([2016, 5]), monthOf([2018, 12])],
    ["Bolsonaro", monthOf([2019, 1]), monthOf([2022, 12])],
    ["Lula 3", monthOf([2023, 1]), monthOf([2026, 12])],
    ["Lula 4", monthOf([2027, 1]), monthOf([2027, 2])],
  ]);
});
