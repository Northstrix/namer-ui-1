import test from "node:test";
import assert from "node:assert/strict";
import { parseComponentLicenses, parseMarkdownLinks, isSafeHref } from "./licenseUtils";

test("empty or Namer UI-only credit produces Namer UI MIT only and 'license' headingKey", () => {
  const emptyResult = parseComponentLicenses("");
  assert.equal(emptyResult.licenseCount, 1);
  assert.equal(emptyResult.attributionCount, 0);
  assert.equal(emptyResult.headingType, "singular");
  assert.equal(emptyResult.headingKey, "license");
  assert.match(emptyResult.licenseEntries[0].copyrightLine, /Maxim Bortnikov/);

  const explicitNamerRaw = `[Namer UI](https://github.com/Northstrix/namer-ui) by [Maxim Bortnikov](https://maxim-bortnikov.netlify.app/)

Copyright (c) 2026 Maxim Bortnikov (https://github.com/Northstrix/namer-ui)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

  const deduplicatedResult = parseComponentLicenses(explicitNamerRaw);
  assert.equal(deduplicatedResult.licenseCount, 1);
  assert.equal(deduplicatedResult.attributionCount, 0);
  assert.equal(deduplicatedResult.headingKey, "license");
});

test("attribution-only credits keep Namer UI MIT plus attributionEntries and return 'license_and_attribution'", () => {
  const result = parseComponentLicenses(
    `[Animated Testimonials](https://ui.aceternity.com/components/animated-testimonials) by [Aceternity UI](https://ui.aceternity.com/)
[Text Reveal Animation](https://codepen.io/swatiparge/pen/LYVMEag) by [Swati Parge](https://codepen.io/swatiparge)
Used photos:
- Photo by [Ilya Pavlov](https://unsplash.com/@ilyapavlov)`
  );
  assert.equal(result.licenseCount, 1);
  assert.equal(result.attributionCount, 4);
  assert.equal(result.headingType, "singular");
  assert.equal(result.headingKey, "license_and_attribution");
  assert.match(result.licenseEntries[0].headerLine, /Namer UI/);
  assert.match(result.attributionEntries[0], /Aceternity UI/);
});

test("third-party explicit licenses combine with Namer UI MIT and return 'licenses_and_attribution'", () => {
  const raw = `[Vertical Fan | Text Loop Timeline Animation](https://codepen.io/jpbelley/pen/JobwWaP) by [JP](https://codepen.io/jpbelley)

Copyright (c) 2026 by JP (https://codepen.io/jpbelley/pen/JobwWaP)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software.


[It depends](https://codepen.io/rachsmith/pen/YweZbG) by [Rachel Smith](https://codepen.io/rachsmith)

Copyright (c) 2026 by Rachel Smith (https://codepen.io/rachsmith/pen/YweZbG)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software.`;

  const result = parseComponentLicenses(raw);
  assert.equal(result.licenseCount, 3);
  assert.equal(result.headingType, "plural");
  assert.equal(result.headingKey, "licenses_and_attribution");
  assert.match(result.licenseEntries[0].headerLine, /Namer UI/);
  assert.match(result.licenseEntries[1].copyrightLine, /JP/);
  assert.match(result.licenseEntries[2].copyrightLine, /Rachel Smith/);
  assert.ok(result.formattedWithDoubleBlankLines.includes("\n\n\n"));
});

test("isSafeHref blocks javascript and protocol-relative URLs while allowing https", () => {
  assert.equal(isSafeHref("https://codepen.io/Haaguitos/pen/OJrVZdJ"), true);
  assert.equal(isSafeHref("/components/chronicle-button"), true);
  assert.equal(isSafeHref("javascript:alert(1)"), false);
  assert.equal(isSafeHref("//evil.example/foo"), false);
});

test("parseMarkdownLinks extracts safe links cleanly", () => {
  const segs = parseMarkdownLinks(
    "[Chronicle](https://codepen.io/Haaguitos/pen/OJrVZdJ) by [Haaguitos](https://codepen.io/Haaguitos)"
  );
  assert.equal(segs.length, 3);
  assert.equal(segs[0].type, "link");
  assert.equal(segs[0].href, "https://codepen.io/Haaguitos/pen/OJrVZdJ");
  assert.equal(segs[1].type, "text");
  assert.equal(segs[2].type, "link");
});
