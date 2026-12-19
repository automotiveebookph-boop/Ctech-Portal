import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { resolveEgrCleaning } from "../src/lib/egr-pricing.ts";

const jsSource = readFileSync(new URL("../assets/egr-pricing.js", import.meta.url), "utf8");
const sandbox = { console };
createContext(sandbox);
runInContext(jsSource, sandbox);
const resolveJs = sandbox.resolveEgrCleaning;

const cases = [
  [{ brand: "Ford", model: "Ranger (2.0 Bi-Turbo)", year: 2018 }, 10500],
  [{ brand: "Ford", model: "Everest (2.0 Bi-Turbo)", year: 2016 }, 10500],
  [{ brand: "Ford", model: "Ranger (2.2 Diesel)", year: 2014 }, 6500],
  [{ brand: "Ford", model: "Ranger (2.2 Diesel)", year: "2011 or earlier" }, 6500],
  [{ brand: "Ford", model: "Ranger (3.2 Diesel)", year: 2015 }, "contact"],
  [{ brand: "Ford", model: "Everest (3.2 Diesel)", year: 2015 }, "contact"],
  [{ brand: "Toyota", model: "Hilux (2.4/2.8 Diesel)", year: 2020, engine: "2.4L 2GD-FTV" }, 8500],
  [{ brand: "Toyota", model: "Fortuner (2.4/2.8 Diesel)", year: 2021, engine: "2.8L 1GD-FTV" }, 8500],
  [{ brand: "Toyota", model: "Hiace Commuter (2.8 Diesel)", year: 2019, engine: "1GD-FTV" }, 8500],
  [{ brand: "Toyota", model: "Innova (2.8 Diesel)", year: 2018 }, 8500],
  [{ brand: "Toyota", model: "Hilux", year: 2012, engine: "3.0L 1KD-FTV" }, 6500],
  [{ brand: "Toyota", model: "Innova", year: 2010, engine: "2.5L 2KD-FTV" }, 6500],
  [{ brand: "Toyota", model: "Hilux (2.4/2.8 Diesel)", year: 2020 }, "contact"],
  [{ brand: "Isuzu", model: "D-Max (3.0 Diesel)", year: 2019 }, 7500],
  [{ brand: "Isuzu", model: "mu-X (3.0 Diesel)", year: 2020 }, 7500],
  [{ brand: "Isuzu", model: "Crosswind (2.5 Diesel)", year: 2012 }, 5500],
  [{ brand: "Isuzu", model: "Sportivo (2.5 Diesel)", year: 2010 }, 5500],
  [{ brand: "Mitsubishi", model: "Montero Sport (2.4 Diesel)", year: 2014, engine: "4D56" }, 7500],
  [{ brand: "Mitsubishi", model: "Strada (2.4 Diesel)", year: 2018, engine: "4N14" }, 8500],
  [{ brand: "Mitsubishi", model: "Montero Sport (2.4 Diesel)", year: 2020, engine: "4N15" }, 8500],
  [{ brand: "Mitsubishi", model: "Strada (2.4 Diesel)", year: 2019 }, "contact"],
  [{ brand: "Nissan", model: "Frontier", year: 2018 }, 5500],
  [{ brand: "Nissan", model: "Calibre", year: 2016 }, 8500],
  [{ brand: "Nissan", model: "Terra (2.5 Diesel)", year: 2020 }, 8500],
  [{ brand: "Nissan", model: "NV350 Urvan (2.5 Diesel)", year: 2019 }, 8500],
  [{ brand: "Chevrolet", model: "Trailblazer (2.8 Diesel)", year: 2017 }, 10500],
  [{ brand: "Chevrolet", model: "Colorado (2.8 Diesel)", year: 2018 }, 10500],
  [{ brand: "Hyundai", model: "Accent (Diesel 1.6 CRDi)", year: 2016 }, 8500],
  [{ brand: "Hyundai", model: "Accent (Gas 1.4/1.6)", year: 2016 }, "contact"],
  [{ brand: "Honda", model: "Civic (FD/FB 1.8)", year: 2014 }, "contact"],
  [{ brand: "Toyota", model: "Vios", year: 2019 }, "contact"],
  [{ text: "Other / Not Listed" }, "contact"],
];

let failed = 0;
for (const [input, expected] of cases) {
  for (const [label, fn] of [
    ["ts", resolveEgrCleaning],
    ["js", resolveJs],
  ]) {
    const got = fn(input);
    const actual = got.status === "priced" ? got.price : "contact";
    if (actual !== expected) {
      failed++;
      console.error(`FAIL ${label}`, input, "expected", expected, "got", got);
    }
  }
}

if (failed) {
  console.error(`${failed} EGR pricing checks failed`);
  process.exit(1);
}
console.log(`All ${cases.length} EGR pricing cases passed in TS and JS resolvers`);
