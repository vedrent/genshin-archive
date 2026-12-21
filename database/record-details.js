import { readFileSync } from "node:fs";

const profiles = JSON.parse(readFileSync(new URL("./record-details.json", import.meta.url), "utf8"));

export function getRecordDetails(category, slug) {
  return profiles[`${category}/${slug}`] ?? null;
}

export function detailText(category, slug) {
  const profile = getRecordDetails(category, slug);
  if (!profile) return "";
  if (category === "characters") return [
    ...profile.abilities.flatMap(ability => [ability.name, ability.description, ...ability.rows.map(([label]) => label)]),
    ...profile.passives.flatMap(item => [item.name, ...item.tags]),
    ...profile.constellations.flatMap(item => [item.name, ...item.tags])
  ].join(" ");
  if (category === "weapons") return [
    profile.statName, profile.effect?.name, profile.effect?.description, ...(profile.effect?.tags ?? [])
  ].filter(Boolean).join(" ");
  return [...profile.bonuses.map(([, description]) => description), ...profile.pieces.map(([, name]) => name)].join(" ");
}
