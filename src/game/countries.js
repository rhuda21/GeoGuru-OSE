/**
 * Country list (Natural Earth GeoJSON) and deterministic daily-answer selection.
 */
import countryFeatures from "../data/countries.json";
import { TODAY } from "../utils/dates.js";
const allFeatures = countryFeatures;
export const NAME_FIXES = {
  "Antigua and Barb.": "Antigua and Barbuda",
  "Bosnia and Herz.": "Bosnia and Herzegovina",
  "Central African Rep.": "Central African Republic",
  Czechia: "Czech Republic",
  "Côte d'Ivoire": "Ivory Coast",
  "Dem. Rep. Congo": "Democratic Republic of the Congo",
  Congo: "Republic of the Congo",
  "Dominican Rep.": "Dominican Republic",
  "Eq. Guinea": "Equatorial Guinea",
  "Marshall Is.": "Marshall Islands",
  "S. Sudan": "South Sudan",
  "Solomon Is.": "Solomon Islands",
  "St. Kitts and Nevis": "Saint Kitts and Nevis",
  "St. Vin. and Gren.": "Saint Vincent and the Grenadines",
};
for (const feature of allFeatures) {
  const fixed = NAME_FIXES[feature.properties.NAME];
  if (fixed) {
    feature.properties.LEGACY_NAME = feature.properties.NAME;
    feature.properties.NAME = fixed;
  }
}
export const countries = [...allFeatures].sort((a, b) => {
  const flagA = a.properties.FLAG[1];
  const flagB = b.properties.FLAG[1];
  if (flagA < flagB) {
    return -1;
  }
  if (flagA > flagB) {
    return 1;
  }
  return 0;
});
const SHUFFLE_SUFFIX = TODAY < "2022-08-01" ? "5" : "6";
function pickIndex(list, day, fallbackKey) {
  const parts = day.split("-");
  const [year, month, date] = parts;
  const utc = Date.UTC(parseInt(year), parseInt(month) - 1, parseInt(date));
  const key = process.env.REACT_APP_SHUFFLE_KEY || fallbackKey;
  return Math.floor(utc / parseInt(key + SHUFFLE_SUFFIX)) % list.length;
}
export function getDailyCountry(key) {
  return countries[pickIndex(countries, TODAY, key)];
}
export function getCountryForDate(day, key) {
  return countries[pickIndex(countries, day, key)];
}
