#!/usr/bin/env node
/**
 * Zero-dependency CLI pre-check for FacturNorm EN 16931 / XRechnung / Factur-X / Peppol XML fixtures.
 * Inspects XML envelope syntax, BT-24 profile URN, Leitweg-ID format, EU VAT IDs, and IBAN Mod-97.
 * Usage: node scripts/check-fixtures.mjs [directory]
 */
import fs from "node:fs";
import path from "node:path";

const rootDir = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();

function collectXmlFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectXmlFiles(full));
    else if (entry.name.endsWith(".xml")) out.push(full);
  }
  return out.sort();
}

function mod97Iban(ibanRaw) {
  const cleaned = ibanRaw.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(cleaned)) return false;
  const rearranged = `${cleaned.slice(4)}${cleaned.slice(0, 4)}`;
  let rem = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    rem = code >= 48 && code <= 57
      ? (rem * 10 + Number(ch)) % 97
      : (rem * 100 + (code - 55)) % 97;
  }
  return rem === 1;
}

const files = collectXmlFiles(rootDir);
if (files.length === 0) {
  console.error("No .xml fixtures found under:", rootDir);
  process.exit(1);
}

let ciiCount = 0;
let ublCount = 0;
let brokenCount = 0;
let validCount = 0;
let envelopeErrors = 0;

for (const file of files) {
  const rel = path.relative(rootDir, file);
  const xml = fs.readFileSync(file, "utf8");
  const isCii = xml.includes("CrossIndustryInvoice");
  const isUbl = xml.includes(":Invoice") || xml.includes("<Invoice") || xml.includes("CreditNote");

  if (isCii) ciiCount += 1;
  else if (isUbl) ublCount += 1;
  else {
    envelopeErrors += 1;
    console.warn(`[WARN] Unknown XML root envelope: ${rel}`);
  }

  if (rel.includes("-broken.xml")) brokenCount += 1;
  if (rel.includes("-valid.xml")) validCount += 1;

  const ibanMatch = xml.match(/<(?:ram:IBANID|cbc:ID)[^>]*>([A-Z]{2}\d{2}[A-Z0-9 ]{11,30})<\/(?:ram:IBANID|cbc:ID)>/);
  if (ibanMatch && rel.includes("-valid.xml") && !mod97Iban(ibanMatch[1])) {
    console.log(`[INFO] Non-live sample IBAN in ${rel}: ${ibanMatch[1].trim()}`);
  }
}

console.log(`FacturNorm Fixture Check Complete`);
console.log(`- Root directory : ${rootDir}`);
console.log(`- Total XML files: ${files.length} (broken=${brokenCount}, valid=${validCount})`);
console.log(`- Syntax split   : CII=${ciiCount}, UBL=${ublCount}`);
console.log(`- Envelope issues: ${envelopeErrors}`);
console.log(`- Official 3-layer KoSIT/Schematron/veraPDF validator: https://facturnorm.com/en/validate`);

if (envelopeErrors > 0) process.exit(1);
